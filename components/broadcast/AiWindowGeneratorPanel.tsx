"use client";

import { useState } from "react";
import clsx from "clsx";
import { toast } from "sonner";
import { ExternalLink, Loader2, Sparkles, Trash2 } from "lucide-react";
import type { AiBroadcastSpec, BroadcastMode, BroadcastSettings } from "@/types";

interface AiWindowGeneratorPanelProps {
  sessionToken: string;
  activeMode: BroadcastMode;
  activeAiSpec?: AiBroadcastSpec | null;
  savedWindows: AiBroadcastSpec[];
  saving: boolean;
  onPersist: (patch: Partial<BroadcastSettings>, silent?: boolean) => Promise<void>;
}

const QUICK_PROMPTS = [
  "Show most catches",
  "Top 5 six hitters",
  "Best economy bowlers",
  "Fastest strike rates",
  "Wagon wheel",
  "Manhattan graph",
  "Worm graph",
];

export default function AiWindowGeneratorPanel({
  sessionToken,
  activeMode,
  activeAiSpec,
  savedWindows,
  saving,
  onPersist,
}: AiWindowGeneratorPanelProps) {
  const [prompt, setPrompt] = useState("");
  const [generating, setGenerating] = useState(false);

  const runGenerate = async (promptText: string, goLive: boolean) => {
    const clean = promptText.trim();
    if (!clean || generating || saving) return;
    setGenerating(true);
    try {
      const res = await fetch("/api/broadcast-ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: clean, sessionToken }),
      });
      const json = (await res.json()) as {
        spec?: AiBroadcastSpec;
        error?: string;
      };
      if (!res.ok || !json.spec) {
        toast.error(json.error || "Failed to generate AI broadcast window");
        return;
      }

      const spec = json.spec;
      const nextSaved = [
        spec,
        ...savedWindows.filter((w) => w.id !== spec.id),
      ].slice(0, 8);

      const patch: Partial<BroadcastSettings> = {
        ai_saved_windows: nextSaved,
        ...(goLive ? { broadcast_mode: "ai_custom", ai_window_spec: spec } : {}),
      };

      await onPersist(patch, true);
      toast.success(
        goLive
          ? `AI Window Live: ${spec.title}`
          : `Saved AI Window: ${spec.title} (click ↗ to open)`
      );
      setPrompt("");
    } catch {
      toast.error("Network error while generating AI broadcast window");
    } finally {
      setGenerating(false);
    }
  };

  const handleRemoveSaved = async (id: string) => {
    const nextSaved = savedWindows.filter((w) => w.id !== id);
    await onPersist({ ai_saved_windows: nextSaved }, true);
  };

  return (
    <section className="bg-surface-card border border-sky-500/40 rounded-2xl p-5 space-y-3.5 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-display text-xl tracking-wider text-accent-blue flex items-center gap-2">
          <Sparkles size={18} /> AI REAL-TIME WINDOW BUILDER
        </h2>
        <span className="px-2.5 py-0.5 rounded-full bg-accent-blue/10 border border-accent-blue/30 text-[10px] font-mono font-bold text-accent-blue uppercase">
          Live Data
        </span>
      </div>

      <p className="text-xs text-txt-secondary">
        Ask for any stat window while the match is live (e.g. &ldquo;show most catches&rdquo;, &ldquo;top 5 sixes&rdquo;, &ldquo;compare Abbas Pala vs Murtaza S Merchant&rdquo;). Each window stays live automatically.
      </p>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          runGenerate(prompt, true);
        }}
        className="space-y-2.5"
      >
        <input
          type="text"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder='Ask AI: e.g. "Show most catches" or "Top 5 six hitters"...'
          className="w-full px-3.5 py-2.5 rounded-xl bg-surface-secondary border border-border focus:border-sky-400 outline-none text-sm text-txt-primary"
        />

        <div className="flex flex-wrap gap-2">
          <button
            type="submit"
            disabled={!prompt.trim() || generating || saving}
            className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-accent-blue hover:bg-sky-700 text-white font-display text-sm tracking-wider transition-colors disabled:opacity-50"
          >
            {generating ? (
              <Loader2 size={15} className="animate-spin" />
            ) : (
              <Sparkles size={15} />
            )}
            {generating ? "BUILDING..." : "GENERATE & GO LIVE"}
          </button>

          <button
            type="button"
            disabled={!prompt.trim() || generating || saving}
            onClick={() => runGenerate(prompt, false)}
            className="px-3.5 py-2 rounded-xl border border-accent-blue/50 text-accent-blue hover:bg-accent-blue/10 text-xs font-semibold transition-colors disabled:opacity-50"
          >
            Save Only
          </button>
        </div>
      </form>

      {/* Quick Prompts */}
      <div className="flex flex-wrap gap-1.5">
        {QUICK_PROMPTS.map((qp) => (
          <button
            key={qp}
            type="button"
            disabled={generating || saving}
            onClick={() => runGenerate(qp, true)}
            className="px-2.5 py-1 rounded-full bg-surface-secondary border border-border hover:border-accent-blue hover:text-accent-blue text-[11px] text-txt-secondary transition-colors disabled:opacity-50"
          >
            + {qp}
          </button>
        ))}
      </div>

      {/* Saved / Active AI Windows */}
      {savedWindows.length > 0 && (
        <div className="pt-2 border-t border-border/60 space-y-2">
          <p className="text-[11px] font-bold uppercase tracking-wider text-txt-secondary">
            AI Generated Windows ({savedWindows.length})
          </p>
          <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
            {savedWindows.map((w) => {
              const isLive = activeMode === "ai_custom" && activeAiSpec?.id === w.id;
              return (
                <div
                  key={w.id}
                  className={clsx(
                    "rounded-xl border flex items-center justify-between gap-2 px-3 py-2 text-xs transition-colors",
                    isLive
                      ? "border-accent-blue bg-accent-blue/10"
                      : "border-border bg-surface-secondary/60"
                  )}
                >
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() =>
                      onPersist({ broadcast_mode: "ai_custom", ai_window_spec: w })
                    }
                    className="flex-1 text-left min-w-0"
                  >
                    <p
                      className={clsx(
                        "font-display text-sm tracking-wider truncate",
                        isLive ? "text-accent-blue" : "text-txt-primary"
                      )}
                    >
                      {w.title}
                    </p>
                    <p className="text-[10px] text-txt-secondary truncate">
                      &ldquo;{w.prompt}&rdquo;
                    </p>
                  </button>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      title={`Open "${w.title}" in separate window`}
                      onClick={() =>
                        window.open(
                          `/broadcast/window?scene=ai_custom&aiId=${encodeURIComponent(w.id)}`,
                          `tcl_ai_${w.id}`,
                          "width=1280,height=720,noopener,noreferrer"
                        )
                      }
                      className="p-1.5 rounded-lg border border-border/70 text-txt-secondary hover:text-accent-blue hover:border-accent-blue transition-colors"
                    >
                      <ExternalLink size={13} />
                    </button>
                    <button
                      type="button"
                      title="Remove saved AI window"
                      onClick={() => handleRemoveSaved(w.id)}
                      className="p-1.5 rounded-lg border border-border/70 text-txt-secondary hover:text-accent-red hover:border-accent-red/50 transition-colors"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
