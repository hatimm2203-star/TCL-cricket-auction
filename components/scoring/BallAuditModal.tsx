"use client";

import { useCallback, useEffect, useState } from "react";
import clsx from "clsx";
import { toast } from "sonner";
import { History, Pencil, Save, X } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { formatBallBadge } from "@/lib/cricketScoring";
import {
  TCL_NO_BALL_REASONS,
  TCL_WICKET_TYPES,
  formatTclSpecialRuleLabel,
} from "@/lib/tclRules";
import type {
  BallAuditLog,
  BallEvent,
  ExtraType,
  Player,
  TclNoBallReason,
  TclSpecialRule,
  WicketType,
} from "@/types";

interface BallAuditModalProps {
  token: string;
  inningsId: string;
  balls: BallEvent[];
  players: Player[];
  onClose: () => void;
  onRefresh: () => Promise<void>;
}

export default function BallAuditModal({
  token,
  inningsId,
  balls,
  players,
  onClose,
  onRefresh,
}: BallAuditModalProps) {
  const [view, setView] = useState<"deliveries" | "audit">("deliveries");
  const [auditLogs, setAuditLogs] = useState<BallAuditLog[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(false);

  const [editingBall, setEditingBall] = useState<BallEvent | null>(null);
  const [runsBat, setRunsBat] = useState(0);
  const [runsExtras, setRunsExtras] = useState(0);
  const [extraType, setExtraType] = useState<ExtraType | "">("");
  const [specialRule, setSpecialRule] = useState<TclSpecialRule | "">("");
  const [noBallReason, setNoBallReason] = useState<TclNoBallReason | "">("");
  const [isWicket, setIsWicket] = useState(false);
  const [wicketType, setWicketType] = useState<WicketType>("bowled");
  const [dismissedId, setDismissedId] = useState("");
  const [fielderId, setFielderId] = useState("");
  const [strikerId, setStrikerId] = useState("");
  const [nonStrikerId, setNonStrikerId] = useState("");
  const [bowlerId, setBowlerId] = useState("");
  const [commentary, setCommentary] = useState("");
  const [editNote, setEditNote] = useState("");
  const [saving, setSaving] = useState(false);

  const playerMap = new Map(players.map((p) => [p.id, p.name]));

  const loadAuditLogs = useCallback(async () => {
    setLoadingLogs(true);
    try {
      const { data } = await supabase.rpc("scoring_get_audit_logs", {
        p_token: token,
        p_innings_id: inningsId,
      });
      if (data?.success && Array.isArray(data.logs)) {
        setAuditLogs(data.logs as BallAuditLog[]);
      }
    } finally {
      setLoadingLogs(false);
    }
  }, [token, inningsId]);

  useEffect(() => {
    loadAuditLogs();
  }, [loadAuditLogs]);

  const startEdit = (ball: BallEvent) => {
    setEditingBall(ball);
    setRunsBat(ball.runs_bat);
    setRunsExtras(ball.runs_extras);
    setExtraType((ball.extra_type as ExtraType) ?? "");
    setSpecialRule((ball.special_rule as TclSpecialRule) ?? "");
    setNoBallReason((ball.no_ball_reason as TclNoBallReason) ?? "");
    setIsWicket(ball.is_wicket);
    setWicketType((ball.wicket_type as WicketType) ?? "bowled");
    setDismissedId(ball.dismissed_player_id ?? ball.striker_id ?? "");
    setFielderId(ball.fielder_id ?? "");
    setStrikerId(ball.striker_id ?? "");
    setNonStrikerId(ball.non_striker_id ?? "");
    setBowlerId(ball.bowler_id ?? "");
    setCommentary(ball.commentary ?? "");
    setEditNote("");
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingBall || saving) return;
    setSaving(true);
    try {
      const { data, error } = await supabase.rpc("scoring_edit_ball", {
        p_token: token,
        p_ball_id: editingBall.id,
        p_payload: {
          runs_bat: runsBat,
          runs_extras: runsExtras,
          extra_type: extraType || null,
          special_rule: specialRule || null,
          no_ball_reason: noBallReason || null,
          is_wicket: isWicket,
          wicket_type: isWicket ? wicketType : null,
          dismissed_player_id: isWicket ? dismissedId || null : null,
          fielder_id: isWicket ? fielderId || null : null,
          striker_id: strikerId || null,
          non_striker_id: nonStrikerId || null,
          bowler_id: bowlerId || null,
          commentary: commentary.trim() || null,
        },
        p_note: editNote.trim() || "Scorer correction",
      });
      if (error || data?.error) {
        toast.error(data?.error || error?.message || "Failed to update delivery");
        return;
      }
      toast.success("Delivery corrected and all innings stats recalculated!");
      setEditingBall(null);
      await onRefresh();
      await loadAuditLogs();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
      <div className="w-full max-w-4xl max-h-[90vh] bg-surface-card border border-border rounded-2xl flex flex-col overflow-hidden shadow-2xl">
        <div className="px-6 py-4 border-b border-border flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <History size={20} className="text-gold" />
            <div>
              <h3 className="font-display text-2xl tracking-wider text-gold leading-none">
                DELIVERY CORRECTION &amp; AUDIT LOG
              </h3>
              <p className="text-xs text-txt-secondary mt-0.5">
                Inspect, edit, or trace every ball with automatic innings recalculation.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-txt-secondary hover:text-txt-primary"
          >
            <X size={20} />
          </button>
        </div>

        <div className="px-6 py-3 bg-surface-secondary/50 border-b border-border flex items-center gap-2">
          <button
            type="button"
            onClick={() => setView("deliveries")}
            className={clsx(
              "px-3.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors",
              view === "deliveries"
                ? "border-gold bg-gold text-surface-primary"
                : "border-border text-txt-secondary hover:text-txt-primary"
            )}
          >
            Recorded Deliveries ({balls.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setView("audit");
              loadAuditLogs();
            }}
            className={clsx(
              "px-3.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors",
              view === "audit"
                ? "border-gold bg-gold text-surface-primary"
                : "border-border text-txt-secondary hover:text-txt-primary"
            )}
          >
            Audit History ({auditLogs.length})
          </button>
        </div>

        <div className="p-6 overflow-y-auto flex-1 space-y-4">
          {editingBall ? (
            <form
              onSubmit={handleSaveEdit}
              className="rounded-xl border border-gold/50 bg-surface-secondary/70 p-5 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h4 className="font-display text-xl tracking-wider text-gold">
                  EDIT BALL #{editingBall.sequence_number} ({editingBall.over_number}.
                  {editingBall.ball_in_over})
                </h4>
                <button
                  type="button"
                  onClick={() => setEditingBall(null)}
                  className="text-xs text-txt-secondary hover:text-txt-primary"
                >
                  Back to list
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div>
                  <label className="block text-txt-secondary mb-1">Batter Runs</label>
                  <input
                    type="number"
                    min={0}
                    max={7}
                    value={runsBat}
                    onChange={(e) => setRunsBat(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-lg bg-surface-card border border-border font-mono"
                  />
                </div>
                <div>
                  <label className="block text-txt-secondary mb-1">Extras Type</label>
                  <select
                    value={extraType}
                    onChange={(e) => setExtraType((e.target.value as ExtraType) || "")}
                    className="w-full px-3 py-2 rounded-lg bg-surface-card border border-border"
                  >
                    <option value="">None (Normal / Curtain Bat)</option>
                    <option value="wide">Wide</option>
                    <option value="noball">No-Ball</option>
                    <option value="bye">Bye</option>
                    <option value="legbye">Leg Bye</option>
                    <option value="penalty">Penalty Runs</option>
                  </select>
                </div>
                <div>
                  <label className="block text-txt-secondary mb-1">Extras Runs</label>
                  <input
                    type="number"
                    min={0}
                    max={10}
                    value={runsExtras}
                    onChange={(e) => setRunsExtras(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-lg bg-surface-card border border-border font-mono"
                  />
                </div>

                <div>
                  <label className="block text-txt-secondary mb-1">Special TCL Rule</label>
                  <select
                    value={specialRule}
                    onChange={(e) =>
                      setSpecialRule((e.target.value as TclSpecialRule) || "")
                    }
                    className="w-full px-3 py-2 rounded-lg bg-surface-card border border-border"
                  >
                    <option value="">Standard</option>
                    <option value="behind_curtain_bat">Behind Curtain – Bat (1r, no swap)</option>
                    <option value="behind_curtain_bye">Behind Curtain – Bye</option>
                    <option value="no_ball_running_line">No-Ball – Running Line Violation</option>
                    <option value="no_ball_third_bounce">No-Ball – Third Bounce</option>
                    <option value="no_ball_outside_pitch">No-Ball – Outside Pitch Area</option>
                    <option value="dead_ball">Dead Ball (0r, Not Counted)</option>
                    <option value="penalty_runs">Penalty Runs</option>
                  </select>
                </div>

                <div>
                  <label className="block text-txt-secondary mb-1">No-Ball Reason</label>
                  <select
                    value={noBallReason}
                    onChange={(e) =>
                      setNoBallReason((e.target.value as TclNoBallReason) || "")
                    }
                    className="w-full px-3 py-2 rounded-lg bg-surface-card border border-border"
                  >
                    <option value="">N/A</option>
                    {TCL_NO_BALL_REASONS.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-txt-secondary mb-1">Bowler</label>
                  <select
                    value={bowlerId}
                    onChange={(e) => setBowlerId(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-surface-card border border-border"
                  >
                    {players.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-txt-secondary mb-1">Striker</label>
                  <select
                    value={strikerId}
                    onChange={(e) => setStrikerId(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-surface-card border border-border"
                  >
                    {players.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-txt-secondary mb-1">Non-Striker</label>
                  <select
                    value={nonStrikerId}
                    onChange={(e) => setNonStrikerId(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-surface-card border border-border"
                  >
                    {players.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-end">
                  <label className="flex items-center gap-2 px-3 py-2 rounded-lg bg-surface-card border border-border w-full cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isWicket}
                      onChange={(e) => setIsWicket(e.target.checked)}
                    />
                    <span className="font-semibold text-accent-red">Wicket Fell</span>
                  </label>
                </div>

                {isWicket && (
                  <>
                    <div>
                      <label className="block text-txt-secondary mb-1">Dismissal (No LBW)</label>
                      <select
                        value={wicketType}
                        onChange={(e) => setWicketType(e.target.value as WicketType)}
                        className="w-full px-3 py-2 rounded-lg bg-surface-card border border-border"
                      >
                        {TCL_WICKET_TYPES.map((w) => (
                          <option key={w.id} value={w.id}>
                            {w.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-txt-secondary mb-1">Dismissed Batter</label>
                      <select
                        value={dismissedId}
                        onChange={(e) => setDismissedId(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg bg-surface-card border border-border"
                      >
                        {players.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-txt-secondary mb-1">Fielder</label>
                      <select
                        value={fielderId}
                        onChange={(e) => setFielderId(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg bg-surface-card border border-border"
                      >
                        <option value="">None</option>
                        {players.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block text-txt-secondary mb-1">Commentary</label>
                  <input
                    value={commentary}
                    onChange={(e) => setCommentary(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-surface-card border border-border"
                  />
                </div>
                <div>
                  <label className="block text-txt-secondary mb-1">Audit Note (Reason for edit)</label>
                  <input
                    value={editNote}
                    onChange={(e) => setEditNote(e.target.value)}
                    placeholder="e.g. Umpire signalled behind curtain bat"
                    className="w-full px-3 py-2 rounded-lg bg-surface-card border border-border"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingBall(null)}
                  className="px-4 py-2 rounded-lg border border-border text-xs text-txt-secondary"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-accent-green text-white font-display tracking-wider text-sm"
                >
                  <Save size={14} /> {saving ? "SAVING..." : "SAVE CORRECTION"}
                </button>
              </div>
            </form>
          ) : view === "deliveries" ? (
            balls.length === 0 ? (
              <p className="text-sm text-txt-secondary text-center py-8">
                No deliveries recorded yet in this innings.
              </p>
            ) : (
              <div className="space-y-2">
                {[...balls].reverse().map((b) => {
                  const ruleBadge = formatTclSpecialRuleLabel(
                    b.special_rule,
                    b.no_ball_reason
                  );
                  return (
                    <div
                      key={b.id}
                      className="rounded-xl border border-border bg-surface-secondary/40 px-4 py-3 flex items-center justify-between gap-3 flex-wrap text-xs"
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <span className="font-mono font-bold text-gold shrink-0">
                          {b.over_number}.{b.ball_in_over}
                        </span>
                        <span className="px-2.5 py-1 rounded bg-surface-card border border-border font-mono font-bold text-txt-primary shrink-0">
                          {formatBallBadge(b)}
                        </span>
                        <div className="min-w-0">
                          <p className="text-txt-primary font-medium truncate">
                            {playerMap.get(b.striker_id ?? "") ?? "Batter"} vs{" "}
                            {playerMap.get(b.bowler_id ?? "") ?? "Bowler"}
                          </p>
                          <div className="flex items-center gap-2 flex-wrap mt-0.5 text-[11px] text-txt-secondary">
                            {ruleBadge && (
                              <span className="text-gold font-mono">{ruleBadge}</span>
                            )}
                            {b.is_free_hit && (
                              <span className="text-amber-300 font-mono">FREE HIT</span>
                            )}
                            {b.strike_rotated && (
                              <span className="text-accent-green">Strike Rotated</span>
                            )}
                            {!b.is_legal_delivery && (
                              <span className="text-yellow-300">Illegal Ball</span>
                            )}
                            {b.commentary && <span className="truncate">{b.commentary}</span>}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => startEdit(b)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-border hover:border-gold text-txt-secondary hover:text-gold transition-colors shrink-0"
                      >
                        <Pencil size={12} /> Edit
                      </button>
                    </div>
                  );
                })}
              </div>
            )
          ) : loadingLogs ? (
            <p className="text-xs font-mono text-txt-secondary text-center py-8">
              Loading audit trail...
            </p>
          ) : auditLogs.length === 0 ? (
            <p className="text-sm text-txt-secondary text-center py-8">
              No audit log entries recorded yet.
            </p>
          ) : (
            <div className="space-y-2">
              {auditLogs.map((log) => (
                <div
                  key={log.id}
                  className="rounded-xl border border-border bg-surface-secondary/40 px-4 py-3 text-xs space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-bold uppercase text-gold">
                      {log.action.replace("_", " ")} • {log.actor ?? "scorer"}
                    </span>
                    <span className="font-mono text-[11px] text-txt-secondary">
                      {new Date(log.created_at).toLocaleTimeString()}
                    </span>
                  </div>
                  {log.note && <p className="text-txt-primary">{log.note}</p>}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
