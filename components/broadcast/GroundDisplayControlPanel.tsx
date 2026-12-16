"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import clsx from "clsx";
import { toast } from "sonner";
import { Copy, ExternalLink, Monitor, Sparkles } from "lucide-react";
import type { BroadcastSettings, GroundDisplayMode } from "@/types";

interface GroundDisplayControlPanelProps {
  groundWidth: number;
  groundHeight: number;
  groundMode: GroundDisplayMode;
  saving: boolean;
  onPersist: (patch: Partial<BroadcastSettings>, silent?: boolean) => Promise<void>;
}

const RATIO_PRESETS = [
  { w: 800, h: 600, label: "800×600 (4:3 Default)" },
  { w: 1024, h: 768, label: "1024×768 (4:3)" },
  { w: 1280, h: 720, label: "1280×720 (16:9)" },
  { w: 1920, h: 1080, label: "1920×1080 (16:9)" },
  { w: 1080, h: 1080, label: "1080×1080 (Square)" },
];

const GROUND_MODES: { id: GroundDisplayMode; label: string }[] = [
  { id: "stadium_scorecard", label: "Live Stadium Scorecard" },
  { id: "full_batting", label: "Batting Card" },
  { id: "full_bowling", label: "Bowling Figures" },
  { id: "points_table", label: "Points Table & NRR" },
  { id: "match_summary", label: "Match Summary" },
];

export default function GroundDisplayControlPanel({
  groundWidth,
  groundHeight,
  groundMode,
  saving,
  onPersist,
}: GroundDisplayControlPanelProps) {
  const [customW, setCustomW] = useState(String(groundWidth || 800));
  const [customH, setCustomH] = useState(String(groundHeight || 600));

  useEffect(() => {
    setCustomW(String(groundWidth || 800));
    setCustomH(String(groundHeight || 600));
  }, [groundWidth, groundHeight]);

  const applyCustomSize = async () => {
    const w = Math.max(320, Math.min(3840, Math.round(Number(customW) || 800)));
    const h = Math.max(240, Math.min(2160, Math.round(Number(customH) || 600)));
    await onPersist({ ground_width: w, ground_height: h }, true);
    toast.success(`Ground Display ratio set to ${w}×${h} px`);
  };

  const handleOpenGroundWindow = () => {
    const w = groundWidth || 800;
    const h = groundHeight || 600;
    window.open(
      `/ground`,
      "tcl_ground_led",
      `width=${w},height=${h},noopener,noreferrer`
    );
  };

  const handleCopyUrl = async () => {
    const url = `${window.location.origin}/ground`;
    await navigator.clipboard.writeText(url);
    toast.success("Copied Live Ground Scorecard URL (/ground)");
  };

  return (
    <section className="bg-surface-card border border-amber-400/55 border-t-4 border-t-amber-400 rounded-2xl p-5 space-y-4 shadow-[0_6px_24px_rgba(245,158,11,0.08)]">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <h2 className="font-display text-xl tracking-wider text-gold flex items-center gap-2">
          <Monitor size={18} className="text-amber-500" /> LIVE GROUND SCORECARD &amp; RATIO
        </h2>
        <span className="px-2.5 py-0.5 rounded-full bg-amber-400/20 border border-amber-500/50 text-[11px] font-mono font-extrabold text-amber-700">
          {groundWidth}×{groundHeight} PX
        </span>
      </div>

      {/* Screen View Selector */}
      <div>
        <p className="text-[11px] font-bold uppercase tracking-wider text-txt-secondary mb-2">
          Ground LED Content
        </p>
        <div className="flex flex-wrap gap-1.5">
          {GROUND_MODES.map((gm) => {
            const active = groundMode === gm.id;
            return (
              <button
                key={gm.id}
                type="button"
                disabled={saving}
                onClick={() => onPersist({ ground_mode: gm.id })}
                className={clsx(
                  "px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors",
                  active
                    ? "border-accent-green bg-accent-green/20 text-accent-green font-semibold"
                    : "border-border bg-surface-secondary/60 text-txt-secondary hover:text-txt-primary"
                )}
              >
                {gm.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Ratio Presets */}
      <div>
        <p className="text-[11px] font-bold uppercase tracking-wider text-txt-secondary mb-2">
          Resolution / Aspect Ratio Presets
        </p>
        <div className="flex flex-wrap gap-1.5">
          {RATIO_PRESETS.map((preset) => {
            const active = groundWidth === preset.w && groundHeight === preset.h;
            return (
              <button
                key={preset.label}
                type="button"
                disabled={saving}
                onClick={() =>
                  onPersist({ ground_width: preset.w, ground_height: preset.h })
                }
                className={clsx(
                  "px-2.5 py-1.5 rounded-lg border text-[11px] font-mono transition-colors",
                  active
                    ? "border-gold bg-gold/20 text-gold font-bold"
                    : "border-border bg-surface-secondary/60 text-txt-secondary hover:text-txt-primary"
                )}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Custom W x H */}
      <div className="flex items-end gap-2">
        <div className="flex-1">
          <label className="block text-[10px] font-bold uppercase tracking-wider text-txt-secondary mb-1">
            Width (px)
          </label>
          <input
            type="number"
            min={320}
            max={3840}
            value={customW}
            onChange={(e) => setCustomW(e.target.value)}
            className="w-full px-3 py-1.5 rounded-lg bg-surface-secondary border border-border font-mono text-sm text-txt-primary"
          />
        </div>
        <span className="pb-2 font-mono text-txt-secondary">×</span>
        <div className="flex-1">
          <label className="block text-[10px] font-bold uppercase tracking-wider text-txt-secondary mb-1">
            Height (px)
          </label>
          <input
            type="number"
            min={240}
            max={2160}
            value={customH}
            onChange={(e) => setCustomH(e.target.value)}
            className="w-full px-3 py-1.5 rounded-lg bg-surface-secondary border border-border font-mono text-sm text-txt-primary"
          />
        </div>
        <button
          type="button"
          disabled={saving}
          onClick={applyCustomSize}
          className="px-4 py-1.5 rounded-lg bg-gradient-to-r from-amber-500 to-amber-400 hover:from-amber-400 hover:to-amber-300 text-slate-950 font-display text-sm font-bold tracking-wider transition-colors shadow-sm disabled:opacity-50"
        >
          APPLY
        </button>
      </div>

      {/* Actions */}
      <div className="flex flex-wrap gap-2 pt-1">
        <Link
          href="/ground-studio"
          className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-display text-sm tracking-wider transition-colors shadow-sm"
        >
          <Sparkles size={15} /> GROUND DISPLAY STUDIO
        </Link>
        <button
          type="button"
          onClick={handleOpenGroundWindow}
          className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-accent-green hover:bg-[#00775b] text-white font-display text-sm tracking-wider transition-colors"
        >
          <ExternalLink size={15} /> OPEN GROUND SCORECARD ({groundWidth}×{groundHeight})
        </button>
        <button
          type="button"
          onClick={handleCopyUrl}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-border hover:border-gold text-xs text-txt-secondary hover:text-gold transition-colors"
        >
          <Copy size={13} /> Copy /ground URL
        </button>
      </div>
    </section>
  );
}
