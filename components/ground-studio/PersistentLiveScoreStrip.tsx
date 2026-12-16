"use client";

import clsx from "clsx";
import { Radio, Trophy } from "lucide-react";
import { TeamLogo } from "@/components/AvatarMedia";
import { computeRunRate, formatOvers } from "@/lib/cricketScoring";
import { getKnockoutStageMeta } from "@/lib/knockoutStage";
import type { LiveScoreStripConfig } from "@/lib/groundStudio";
import type { CricketMatch, MatchInnings, Team } from "@/types";

interface PersistentLiveScoreStripProps {
  match: CricketMatch | null;
  innings: MatchInnings | undefined;
  teams: Team[];
  config: LiveScoreStripConfig;
}

export default function PersistentLiveScoreStrip({
  match,
  innings,
  teams,
  config,
}: PersistentLiveScoreStripProps) {
  const teamMap = new Map(teams.map((t) => [t.id, t]));
  const batTeam = innings ? teamMap.get(innings.batting_team_id) : match ? teamMap.get(match.team_a_id) : undefined;
  const bowlTeam = innings ? teamMap.get(innings.bowling_team_id) : match ? teamMap.get(match.team_b_id) : undefined;

  const runs = innings?.total_runs ?? 0;
  const wickets = innings?.wickets ?? 0;
  const oversStr = innings ? formatOvers(innings.legal_balls) : "0.0";
  const oversLimit = match?.overs_limit ?? 6;
  const crr = innings ? computeRunRate(runs, innings.legal_balls) : "0.00";

  const isLight = config.theme === "clean_white";
  const isEmerald = config.theme === "cricbuzz_emerald";
  const isCompact = config.size === "compact";
  const isLarge = config.size === "large";
  const knockout = getKnockoutStageMeta(match);

  return (
    <div
      className={clsx(
        "relative w-full shrink-0 border-2 flex items-center justify-between gap-3 shadow-xl transition-colors duration-300 overflow-hidden",
        isCompact ? "px-3.5 py-1.5 rounded-xl" : isLarge ? "px-5 py-3 rounded-2xl" : "px-4 py-2 rounded-xl",
        isLight
          ? "bg-white border-amber-500 text-slate-950"
          : isEmerald
            ? "bg-[#007a5e] border-amber-300 text-white"
            : "bg-[#050C1C]/95 border-amber-400 text-white shadow-[0_0_24px_rgba(251,191,36,0.25)]"
      )}
    >
      <div
        className="absolute top-0 inset-x-0 h-[2px] pointer-events-none"
        style={{
          backgroundImage: "linear-gradient(90deg, #b45309, #fbbf24, #fef08a, #fbbf24, #b45309)",
        }}
      />
      {/* Left: Live Badge + Match Teams */}
      <div className="flex items-center gap-2.5 min-w-0">
        <span
          className={clsx(
            "inline-flex items-center gap-1 px-2 py-0.5 rounded font-mono font-extrabold tracking-wider shrink-0",
            isCompact ? "text-[10px]" : "text-xs",
            "bg-red-600 text-white"
          )}
        >
          <Radio size={11} className="animate-pulse" /> LIVE
        </span>
        {batTeam && (
          <TeamLogo
            src={batTeam.logo_url}
            name={batTeam.name}
            color={batTeam.primary_color}
            size="sm"
          />
        )}
        <div className="min-w-0 leading-tight">
          <p
            className={clsx(
              "font-display tracking-wider truncate",
              isCompact ? "text-lg" : isLarge ? "text-2xl" : "text-xl"
            )}
          >
            {batTeam?.name ?? "TCL BATTING"}
            {bowlTeam ? (
              <span
                className={clsx(
                  "text-xs font-mono font-bold ml-2",
                  isLight ? "text-slate-600" : isEmerald ? "text-emerald-100" : "text-slate-300"
                )}
              >
                vs {bowlTeam.name}
              </span>
            ) : null}
          </p>
          <p
            className={clsx(
              "text-[10px] font-mono uppercase tracking-wider truncate flex items-center gap-1.5",
              isLight ? "text-slate-600" : isEmerald ? "text-emerald-100" : "text-slate-400"
            )}
          >
            {knockout.isKnockout && (
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-400 text-slate-950 font-extrabold text-[9px] shrink-0">
                <Trophy size={9} /> {knockout.shortLabel}
              </span>
            )}
            <span>
              {innings ? (innings.innings_number === 2 ? "2ND INNINGS" : "1ST INNINGS") : "MATCH"} • CRR {crr}
            </span>
          </p>
        </div>
      </div>

      {/* Center / Right: Guaranteed Always-Visible RUNS | WICKETS | OVERS */}
      <div className="flex items-center gap-2 shrink-0">
        <div
          className={clsx(
            "flex items-stretch rounded-xl border overflow-hidden divide-x",
            isLight
              ? "bg-slate-950 border-slate-800 divide-slate-700 text-white"
              : isEmerald
                ? "bg-[#004d3b] border-emerald-300/60 divide-emerald-300/30 text-white"
                : "bg-[#0c1a36] border-amber-400/50 divide-sky-300/20 text-white"
          )}
        >
          {/* 1. RUNS */}
          <div className={clsx("text-center bg-gradient-to-b from-amber-400/20 to-transparent", isCompact ? "px-3 py-1" : isLarge ? "px-5 py-1.5" : "px-4 py-1")}>
            <p className="text-[9px] font-mono font-bold uppercase tracking-widest text-amber-300 leading-none">
              RUNS
            </p>
            <p
              className={clsx(
                "font-mono font-extrabold text-amber-300 leading-none mt-0.5",
                isCompact ? "text-xl" : isLarge ? "text-3xl" : "text-2xl"
              )}
            >
              {runs}
            </p>
          </div>

          {/* 2. WICKETS */}
          <div className={clsx("text-center", isCompact ? "px-3 py-1" : isLarge ? "px-5 py-1.5" : "px-4 py-1")}>
            <p className="text-[9px] font-mono font-bold uppercase tracking-widest text-rose-300 leading-none">
              WICKETS
            </p>
            <p
              className={clsx(
                "font-mono font-extrabold text-white leading-none mt-0.5",
                isCompact ? "text-xl" : isLarge ? "text-3xl" : "text-2xl"
              )}
            >
              {wickets}
            </p>
          </div>

          {/* 3. OVERS */}
          <div className={clsx("text-center", isCompact ? "px-3 py-1" : isLarge ? "px-5 py-1.5" : "px-4 py-1")}>
            <p className="text-[9px] font-mono font-bold uppercase tracking-widest text-cyan-300 leading-none">
              OVERS
            </p>
            <p
              className={clsx(
                "font-mono font-extrabold text-cyan-200 leading-none mt-0.5",
                isCompact ? "text-xl" : isLarge ? "text-3xl" : "text-2xl"
              )}
            >
              {oversStr}
              <span className="text-xs text-slate-400 font-semibold">/{oversLimit}</span>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
