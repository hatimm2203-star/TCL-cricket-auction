"use client";

import { useState } from "react";
import clsx from "clsx";
import { ChevronDown, ChevronUp, Info } from "lucide-react";
import { getActiveRoundInfo, getRoundMetas } from "@/lib/auctionRules";
import type { AuctionSettings, AuctionState } from "@/types";

interface RoundRoadmapBannerProps {
  auctionState: AuctionState | null;
  settings?: AuctionSettings | null;
  showGuideToggle?: boolean;
  extraRight?: React.ReactNode;
}

export default function RoundRoadmapBanner({
  auctionState,
  settings,
  showGuideToggle = true,
  extraRight,
}: RoundRoadmapBannerProps) {
  const [showAllRules, setShowAllRules] = useState(false);
  const rounds = getRoundMetas(settings);
  const info = getActiveRoundInfo(auctionState, settings);

  return (
    <div className="bg-surface-card border border-border rounded-xl p-4 space-y-3">
      {/* 5-Round Stepper */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
        {rounds.map((step) => {
          const isActive = step.round === info.displayRound;
          const isCompleted = step.round < info.displayRound;

          return (
            <div
              key={step.round}
              className={clsx(
                "rounded-lg px-3 py-2 border text-left transition-all",
                isActive
                  ? "border-gold bg-gold/15"
                  : isCompleted
                    ? "border-accent-green/40 bg-accent-green/10 opacity-80"
                    : "border-border bg-surface-secondary/50 opacity-70"
              )}
            >
              <div className="flex items-center justify-between gap-1">
                <span
                  className={clsx(
                    "font-display text-xs tracking-wider truncate",
                    isActive
                      ? "text-gold"
                      : isCompleted
                        ? "text-accent-green"
                        : "text-txt-secondary"
                  )}
                >
                  {step.shortTitle}
                </span>
                <span className="text-[10px] font-mono text-txt-secondary shrink-0">
                  {isCompleted ? "DONE" : isActive ? "NOW" : step.countLabel.split(" ")[0]}
                </span>
              </div>
              <p className="text-[10px] text-txt-secondary truncate mt-0.5">
                {step.countLabel}
              </p>
            </div>
          );
        })}
      </div>

      {/* Active Round Explanation */}
      <div className="flex items-center justify-between gap-3 flex-wrap pt-1 border-t border-border/60">
        <div className="flex items-start gap-2 min-w-0">
          <Info size={15} className="text-gold shrink-0 mt-0.5" />
          <div className="text-xs">
            <span className="font-semibold text-gold">{info.title}: </span>
            <span className="text-txt-secondary">{info.rule}</span>
          </div>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {extraRight}
          {showGuideToggle && (
            <button
              type="button"
              onClick={() => setShowAllRules(!showAllRules)}
              className="inline-flex items-center gap-1 text-xs text-txt-secondary hover:text-gold transition-colors"
            >
              All Round Rules {showAllRules ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            </button>
          )}
        </div>
      </div>

      {/* Full Rules Guide */}
      {showAllRules && (
        <div className="pt-2 border-t border-border/60 grid gap-2 sm:grid-cols-2 lg:grid-cols-5 text-xs">
          {rounds.map((step) => (
            <div
              key={step.round}
              className="rounded-lg bg-surface-secondary/70 border border-border p-3 space-y-1"
            >
              <p className="font-display text-sm text-gold tracking-wider">
                {step.title}
              </p>
              <p className="text-[11px] font-mono text-txt-primary">{step.countLabel}</p>
              <p className="text-[11px] text-txt-secondary leading-relaxed">{step.rule}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
