"use client";

import { useMemo, useState } from "react";
import clsx from "clsx";
import { toast } from "sonner";
import { CheckCircle2, Globe, Loader2, Sparkles, Upload, X } from "lucide-react";
import { supabase } from "@/lib/supabase";
import {
  matchExistingPlayerByName,
  parseCricHeroesInput,
  type ParsedCricHeroesPlayer,
} from "@/lib/cricheroesParser";
import type { Player } from "@/types";

interface CricHeroesImportModalProps {
  existingPlayers: Player[];
  targetPlayer?: Player | null;
  defaultBasePrice?: number;
  onClose: () => void;
  onImported: () => Promise<void> | void;
  /** Optional callback when used inside PlayerFormDrawer instead of saving directly to DB */
  onFillSingleForm?: (parsed: ParsedCricHeroesPlayer) => void;
}

interface PreviewRow {
  parsed: ParsedCricHeroesPlayer;
  targetPlayerId: string; // "" means create new player
  include: boolean;
}

export default function CricHeroesImportModal({
  existingPlayers,
  targetPlayer = null,
  defaultBasePrice = 100,
  onClose,
  onImported,
  onFillSingleForm,
}: CricHeroesImportModalProps) {
  const [urlInput, setUrlInput] = useState("");
  const [rawText, setRawText] = useState("");
  const [fetchingUrl, setFetchingUrl] = useState(false);
  const [saving, setSaving] = useState(false);
  const [fetchWarning, setFetchWarning] = useState<string | null>(null);
  const [mergeStats, setMergeStats] = useState(true);
  const [importProfileDetails, setImportProfileDetails] = useState(true);
  const [previewRows, setPreviewRows] = useState<PreviewRow[]>([]);

  const sortedExisting = useMemo(
    () => [...existingPlayers].sort((a, b) => a.name.localeCompare(b.name)),
    [existingPlayers]
  );

  const loadParsedPlayers = (list: ParsedCricHeroesPlayer[]) => {
    const rows: PreviewRow[] = list.map((p) => {
      const matched = targetPlayer ?? matchExistingPlayerByName(p.name, existingPlayers);
      return {
        parsed: p,
        targetPlayerId: matched?.id ?? "",
        include: true,
      };
    });
    setPreviewRows(rows);
  };

  const handleFetchUrl = async () => {
    if (!urlInput.trim() || fetchingUrl) return;
    setFetchingUrl(true);
    setFetchWarning(null);
    try {
      const res = await fetch("/api/import-cricheroes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url: urlInput.trim(),
          preferredName: targetPlayer?.name,
        }),
      });
      const json = (await res.json()) as {
        players?: ParsedCricHeroesPlayer[];
        error?: string;
        blocked?: boolean;
      };
      if (!res.ok || !json.players?.length) {
        setFetchWarning(
          json.error || "Could not extract stats from this URL. Try pasting the copied stats text below."
        );
        return;
      }
      loadParsedPlayers(json.players);
      toast.success(`Extracted ${json.players.length} player record from CricHeroes`);
    } catch {
      setFetchWarning("Network error reaching CricHeroes importer.");
    } finally {
      setFetchingUrl(false);
    }
  };

  const handleParseText = () => {
    setFetchWarning(null);
    const list = parseCricHeroesInput(rawText, targetPlayer?.name);
    if (list.length === 0) {
      toast.error(
        "No CricHeroes stats recognized. Paste profile text (Matches, Runs, Wickets, SR...) or a CSV/table with columns."
      );
      return;
    }
    loadParsedPlayers(list);
    toast.success(`Parsed ${list.length} player${list.length === 1 ? "" : "s"} from pasted data`);
  };

  const handleFileUpload = async (file: File) => {
    const content = await file.text();
    setRawText(content);
    const list = parseCricHeroesInput(content, targetPlayer?.name);
    if (list.length > 0) {
      loadParsedPlayers(list);
      toast.success(`Loaded ${list.length} player${list.length === 1 ? "" : "s"} from ${file.name}`);
    } else {
      toast.error(`No stats columns found in ${file.name}`);
    }
  };

  const handleApply = async () => {
    const selected = previewRows.filter((r) => r.include);
    if (selected.length === 0) {
      toast.error("Select at least one player to import.");
      return;
    }

    if (onFillSingleForm && selected[0]) {
      onFillSingleForm(selected[0].parsed);
      toast.success("Filled CricHeroes stats into player form");
      onClose();
      return;
    }

    setSaving(true);
    try {
      let updatedCount = 0;
      let createdCount = 0;

      const { data: maxRow } = await supabase
        .from("players")
        .select("queue_order")
        .order("queue_order", { ascending: false, nullsFirst: false })
        .limit(1)
        .maybeSingle();
      let nextOrder = (maxRow?.queue_order ?? 0) + 1;

      for (const row of selected) {
        const cleanNewStats = Object.fromEntries(
          Object.entries(row.parsed.stats).filter(([, v]) => v !== undefined && String(v).trim() !== "")
        );

        if (row.targetPlayerId) {
          const existing = existingPlayers.find((p) => p.id === row.targetPlayerId);
          const mergedStats = mergeStats
            ? { ...(existing?.stats ?? {}), ...cleanNewStats }
            : cleanNewStats;

          const updatePayload: Record<string, unknown> = {
            stats: mergedStats,
          };
          if (importProfileDetails) {
            if (row.parsed.photo_url && !existing?.photo_url) {
              updatePayload.photo_url = row.parsed.photo_url;
            }
            if (row.parsed.batting_style) {
              updatePayload.batting_style = row.parsed.batting_style;
            }
            if (row.parsed.bowling_style) {
              updatePayload.bowling_style = row.parsed.bowling_style;
            }
          }

          const { error } = await supabase
            .from("players")
            .update(updatePayload)
            .eq("id", row.targetPlayerId);

          if (!error) updatedCount++;
        } else {
          const { error } = await supabase.from("players").insert({
            name: row.parsed.name,
            role: row.parsed.role ?? "Batsman",
            base_price: defaultBasePrice,
            photo_url: importProfileDetails ? row.parsed.photo_url || null : null,
            batting_style: importProfileDetails ? row.parsed.batting_style || null : null,
            bowling_style: importProfileDetails ? row.parsed.bowling_style || null : null,
            stats: cleanNewStats,
            queue_order: nextOrder++,
          });
          if (!error) createdCount++;
        }
      }

      toast.success(
        `CricHeroes import complete: ${updatedCount} updated${createdCount > 0 ? `, ${createdCount} added` : ""}`
      );
      await onImported();
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl bg-surface-card border border-gold/40 rounded-2xl p-6 my-8 max-h-[90vh] overflow-y-auto space-y-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b border-border pb-3.5">
          <div>
            <h2 className="font-display text-2xl tracking-wider text-gold flex items-center gap-2">
              <Sparkles size={20} /> IMPORT STATS FROM CRICHEROES
            </h2>
            <p className="text-xs text-txt-secondary mt-0.5">
              {targetPlayer
                ? `Fetching or pasting CricHeroes stats for ${targetPlayer.name}`
                : "Import career batting, bowling & fielding stats by CricHeroes URL, copied profile text, CSV, or JSON."}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg border border-border text-txt-secondary hover:text-txt-primary"
          >
            <X size={16} />
          </button>
        </div>

        {/* Option 1: Direct URL */}
        <div className="rounded-xl border border-border bg-surface-secondary/40 p-4 space-y-2.5">
          <label className="block text-xs font-bold uppercase tracking-wider text-gold flex items-center gap-1.5">
            <Globe size={14} /> Method 1: CricHeroes Player Profile URL
          </label>
          <div className="flex gap-2">
            <input
              type="url"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="https://cricheroes.com/player-profile/..."
              className="flex-1 px-3 py-2 rounded-lg bg-surface-primary border border-border focus:border-gold outline-none text-sm text-txt-primary"
            />
            <button
              type="button"
              disabled={!urlInput.trim() || fetchingUrl}
              onClick={handleFetchUrl}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-gold hover:bg-gold-dim text-surface-primary font-display tracking-wider text-sm disabled:opacity-50"
            >
              {fetchingUrl && <Loader2 size={14} className="animate-spin" />}
              {fetchingUrl ? "FETCHING..." : "FETCH STATS"}
            </button>
          </div>
          {fetchWarning && (
            <p className="text-xs text-yellow-300 bg-yellow-500/10 border border-yellow-500/30 rounded-lg px-3 py-2">
              {fetchWarning}
            </p>
          )}
        </div>

        {/* Option 2: Paste Profile / CSV / JSON */}
        <div className="rounded-xl border border-border bg-surface-secondary/40 p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <label className="text-xs font-bold uppercase tracking-wider text-accent-green">
              Method 2: Paste CricHeroes Profile Text, Leaderboard CSV, or JSON (Works 100% Anytime)
            </label>
            <label className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border border-border hover:border-gold text-xs text-txt-secondary hover:text-gold cursor-pointer transition-colors">
              <Upload size={12} /> Upload CSV / JSON File
              <input
                type="file"
                accept=".csv,.tsv,.txt,.json"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleFileUpload(file);
                }}
              />
            </label>
          </div>

          <textarea
            rows={5}
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            placeholder={
              targetPlayer
                ? "Open player on CricHeroes -> copy stats (Matches, Runs, HS, Avg, SR, 50s, Wickets, Econ, Best, Catches) and paste here..."
                : "Paste single CricHeroes profile OR bulk leaderboard table / CSV:\nName, Mat, Runs, HS, Avg, SR, 50s, Wkts, Econ, Best, Catches\nAbbas Pala, 18, 343, 69, 28.5, 202.96, 2, 0, , , 2"
            }
            className="w-full px-3 py-2 rounded-lg bg-surface-primary border border-border focus:border-gold outline-none text-xs font-mono text-txt-primary"
          />

          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-4 text-xs text-txt-secondary">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={mergeStats}
                  onChange={(e) => setMergeStats(e.target.checked)}
                />
                Merge with existing stats
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={importProfileDetails}
                  onChange={(e) => setImportProfileDetails(e.target.checked)}
                />
                Include batting/bowling style &amp; photo
              </label>
            </div>

            <button
              type="button"
              disabled={!rawText.trim()}
              onClick={handleParseText}
              className="px-4 py-1.5 rounded-lg border border-accent-green/60 text-accent-green hover:bg-accent-green/10 text-xs font-semibold transition-colors disabled:opacity-50"
            >
              Parse Pasted Stats
            </button>
          </div>
        </div>

        {/* Preview Extracted Stats */}
        {previewRows.length > 0 && (
          <div className="rounded-xl border border-gold/40 bg-surface-secondary/30 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold uppercase tracking-wider text-gold flex items-center gap-1.5">
                <CheckCircle2 size={14} /> Preview Extracted Stats ({previewRows.filter((r) => r.include).length} selected)
              </p>
            </div>

            <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
              {previewRows.map((row, idx) => (
                <div
                  key={`${row.parsed.name}-${idx}`}
                  className={clsx(
                    "rounded-xl border p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs",
                    row.include
                      ? "border-gold/50 bg-surface-card"
                      : "border-border/50 bg-surface-primary/40 opacity-60"
                  )}
                >
                  <div className="flex items-start gap-2.5 min-w-0 flex-1">
                    <input
                      type="checkbox"
                      checked={row.include}
                      onChange={(e) =>
                        setPreviewRows((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, include: e.target.checked } : item
                          )
                        )
                      }
                      className="mt-1"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="font-bold text-sm text-txt-primary truncate">
                        {row.parsed.name}
                      </p>
                      <div className="flex flex-wrap gap-1.5 mt-1">
                        {Object.entries(row.parsed.stats).map(([k, v]) => (
                          <span
                            key={k}
                            className="px-2 py-0.5 rounded bg-surface-secondary border border-border font-mono text-[10px] text-gold"
                          >
                            {k}: <strong className="text-txt-primary">{v}</strong>
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>

                  {!onFillSingleForm && (
                    <div className="shrink-0 sm:w-56">
                      <select
                        value={row.targetPlayerId}
                        onChange={(e) =>
                          setPreviewRows((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, targetPlayerId: e.target.value } : item
                            )
                          )
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg bg-surface-secondary border border-border text-xs text-txt-primary"
                      >
                        <option value="">+ Create as New Player</option>
                        {sortedExisting.map((ep) => (
                          <option key={ep.id} value={ep.id}>
                            Update: {ep.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
              ))}
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-lg border border-border text-xs text-txt-secondary hover:text-txt-primary"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleApply}
                className="px-5 py-2 rounded-lg bg-gold hover:bg-gold-dim text-surface-primary font-display tracking-wider text-sm transition-colors disabled:opacity-50"
              >
                {saving
                  ? "SAVING..."
                  : onFillSingleForm
                    ? "FILL INTO PLAYER FORM"
                    : "IMPORT & SAVE TO DATABASE"}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
