"use client";

import clsx from "clsx";
import { Sparkles } from "lucide-react";
import { PlayerPhoto } from "@/components/AvatarMedia";
import { buildAiBroadcastSpecFromPlan } from "@/lib/cricketAiEngine";
import {
  ManhattanGraphScene,
  WagonWheelBroadcastScene,
  WormGraphScene,
} from "@/components/broadcast/CricketGraphsScenes";
import { INNER_TILE_BG, PANEL_BG } from "@/components/broadcast/broadcastConstants";
import type {
  AiBroadcastSpec,
  AiWindowAccent,
  BallEvent,
  CricketMatch,
  MatchInnings,
  Player,
  Team,
} from "@/types";

interface AiCustomWindowSceneProps {
  spec: AiBroadcastSpec | null | undefined;
  matches: CricketMatch[];
  innings: MatchInnings[];
  balls: BallEvent[];
  teams: Team[];
  allPlayers: Player[];
  featuredMatch: CricketMatch | null;
  hasTicker: boolean;
}

const ACCENT_MAP: Record<
  AiWindowAccent,
  { border: string; text: string; pillBg: string; rankBg: string; highlightRow: string }
> = {
  gold: {
    border: "border-gold/60",
    text: "text-gold",
    pillBg: "bg-gold/20 border-gold/50 text-gold",
    rankBg: "bg-gold text-slate-950",
    highlightRow: "border-gold/75 bg-gold/10",
  },
  green: {
    border: "border-accent-green/60",
    text: "text-accent-green",
    pillBg: "bg-accent-green/20 border-accent-green/50 text-accent-green",
    rankBg: "bg-accent-green text-slate-950",
    highlightRow: "border-accent-green/75 bg-accent-green/10",
  },
  sky: {
    border: "border-sky-400/60",
    text: "text-sky-300",
    pillBg: "bg-sky-400/20 border-sky-400/50 text-sky-300",
    rankBg: "bg-sky-400 text-slate-950",
    highlightRow: "border-sky-400/75 bg-sky-400/10",
  },
  purple: {
    border: "border-purple-400/60",
    text: "text-purple-300",
    pillBg: "bg-purple-500/20 border-purple-400/50 text-purple-300",
    rankBg: "bg-purple-500 text-white",
    highlightRow: "border-purple-400/75 bg-purple-500/10",
  },
  red: {
    border: "border-red-400/60",
    text: "text-red-300",
    pillBg: "bg-red-500/20 border-red-400/50 text-red-300",
    rankBg: "bg-red-500 text-white",
    highlightRow: "border-red-400/75 bg-red-500/10",
  },
};

export default function AiCustomWindowScene({
  spec,
  matches,
  innings,
  balls,
  teams,
  allPlayers,
  featuredMatch,
  hasTicker,
}: AiCustomWindowSceneProps) {
  const bottomPx = hasTicker ? 84 : 32;

  if (!spec) {
    return (
      <div
        className="absolute inset-x-12 top-28 flex items-center justify-center"
        style={{ bottom: bottomPx }}
      >
        <div
          className="rounded-3xl border border-gold/50 px-10 py-8 text-center shadow-2xl space-y-2"
          style={{ backgroundColor: PANEL_BG }}
        >
          <Sparkles size={32} className="mx-auto text-gold" />
          <p className="font-display text-3xl tracking-wider text-white">
            ASK AI IN BROADCAST CONTROL ROOM TO CREATE A LIVE WINDOW
          </p>
          <p className="text-sm text-slate-300">
            Example: &ldquo;Show most catches&rdquo;, &ldquo;Top 5 six hitters&rdquo;, or &ldquo;Best economy bowlers&rdquo;
          </p>
        </div>
      </div>
    );
  }

  if (spec.queryPlan?.metric === "wagon_wheel") {
    return (
      <WagonWheelBroadcastScene
        match={featuredMatch}
        innings={innings}
        balls={balls}
        teams={teams}
        hasTicker={hasTicker}
      />
    );
  }

  if (spec.queryPlan?.metric === "manhattan_graph") {
    return (
      <ManhattanGraphScene
        match={featuredMatch}
        innings={innings}
        balls={balls}
        teams={teams}
        hasTicker={hasTicker}
      />
    );
  }

  if (spec.queryPlan?.metric === "worm_graph") {
    return (
      <WormGraphScene
        match={featuredMatch}
        innings={innings}
        balls={balls}
        teams={teams}
        hasTicker={hasTicker}
      />
    );
  }

  // Recompute live data in real time when queryPlan is present
  const liveSpec = spec.queryPlan
    ? buildAiBroadcastSpecFromPlan(
        spec.queryPlan,
        { matches, innings, balls, players: allPlayers, teams, featuredMatch },
        spec.prompt,
        spec.generatedBy,
        spec.id
      )
    : spec;

  const theme = ACCENT_MAP[liveSpec.accentColor ?? "gold"] ?? ACCENT_MAP.gold;

  return (
    <div
      className="absolute inset-x-12 top-28 flex items-center justify-center"
      style={{ bottom: bottomPx }}
    >
      <div
        className={clsx(
          "max-h-full rounded-3xl border p-6 shadow-2xl space-y-4 overflow-hidden",
          theme.border,
          liveSpec.layout === "comparison"
            ? "w-[1240px]"
            : liveSpec.layout === "table" || liveSpec.layout === "metric_cards"
              ? "w-[1080px]"
              : "w-[960px]"
        )}
        style={{ backgroundColor: PANEL_BG }}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-4 border-b border-border/70 pb-3.5">
          <div className="flex items-center gap-3 min-w-0">
            <Sparkles size={24} className={clsx("shrink-0", theme.text)} />
            <div className="min-w-0">
              {liveSpec.subtitle && (
                <p className={clsx("text-xs font-bold uppercase tracking-[0.22em] truncate", theme.text)}>
                  {liveSpec.subtitle}
                </p>
              )}
              <h2 className="font-display text-4xl tracking-wider text-white truncate">
                {liveSpec.title}
              </h2>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {liveSpec.badge && (
              <span
                className={clsx(
                  "px-3.5 py-1 rounded-full border font-mono text-xs font-bold uppercase",
                  theme.pillBg
                )}
              >
                {liveSpec.badge}
              </span>
            )}
          </div>
        </div>

        {/* Body */}
        {liveSpec.rows.length === 0 ? (
          <div
            className="rounded-2xl border border-border/60 py-10 px-6 text-center text-slate-300"
            style={{ backgroundColor: INNER_TILE_BG }}
          >
            {liveSpec.summaryNote || "No matching records yet. Updates automatically as the match progresses."}
          </div>
        ) : liveSpec.layout === "comparison" ? (
          <div
            className={clsx(
              "grid gap-4",
              liveSpec.rows.length === 2 ? "grid-cols-2" : "grid-cols-3"
            )}
          >
            {liveSpec.rows.map((row) => (
              <div
                key={row.id}
                className="rounded-2xl border border-border/75 p-5 space-y-4"
                style={{ backgroundColor: INNER_TILE_BG }}
              >
                <div className="flex items-center gap-3.5">
                  <PlayerPhoto
                    src={row.photoUrl}
                    alt={row.name}
                    className="w-16 h-16 rounded-xl border border-border shrink-0"
                    iconSize={26}
                  />
                  <div className="min-w-0">
                    <h3 className="font-display text-2xl text-white tracking-wider truncate">
                      {row.name}
                    </h3>
                    {row.subtitle && (
                      <p className="text-xs text-slate-300 truncate">{row.subtitle}</p>
                    )}
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-2 text-center">
                  {liveSpec.columns.map((col) => (
                    <div
                      key={col.key}
                      className="rounded-xl bg-slate-950/65 border border-border/50 py-2 px-1"
                    >
                      <p className="text-[10px] font-bold uppercase text-slate-400">
                        {col.label}
                      </p>
                      <p
                        className={clsx(
                          "font-mono text-lg font-extrabold",
                          col.highlight ? theme.text : "text-white"
                        )}
                      >
                        {String(row.cells[col.key] ?? "—")}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        ) : liveSpec.layout === "metric_cards" ? (
          <div className="grid grid-cols-3 gap-3.5">
            {liveSpec.rows.map((row, idx) => (
              <div
                key={row.id}
                className={clsx(
                  "rounded-2xl border p-4 space-y-2",
                  idx === 0 ? theme.highlightRow : "border-border/65"
                )}
                style={idx === 0 ? undefined : { backgroundColor: INNER_TILE_BG }}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="font-display text-2xl text-white tracking-wider truncate">
                      {row.name}
                    </h3>
                    {row.subtitle && (
                      <p className="text-xs text-slate-300 truncate">{row.subtitle}</p>
                    )}
                  </div>
                  <span className={clsx("font-mono text-2xl font-extrabold shrink-0", theme.text)}>
                    {row.primaryValue}
                  </span>
                </div>
                <div className="flex flex-wrap gap-2 pt-1 text-xs font-mono text-slate-300">
                  {liveSpec.columns.map((col) => (
                    <span
                      key={col.key}
                      className="px-2 py-0.5 rounded bg-slate-950/65 border border-border/50"
                    >
                      {col.label}: <strong className="text-white">{String(row.cells[col.key] ?? "—")}</strong>
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        ) : liveSpec.layout === "table" ? (
          <div
            className="rounded-2xl border border-border/80 overflow-hidden"
            style={{ backgroundColor: INNER_TILE_BG }}
          >
            <table className="w-full text-base">
              <thead>
                <tr className="border-b border-border text-xs font-bold uppercase tracking-wider text-slate-300 bg-slate-950/60">
                  <th className="py-3 px-4 text-left">#</th>
                  <th className="py-3 px-4 text-left">Player / Team</th>
                  {liveSpec.columns.map((col) => (
                    <th
                      key={col.key}
                      className={clsx(
                        "py-3 px-4",
                        col.align === "right"
                          ? "text-right"
                          : col.align === "center"
                            ? "text-center"
                            : "text-left"
                      )}
                    >
                      {col.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {liveSpec.rows.map((row, idx) => (
                  <tr key={row.id} className="border-b border-border/30 last:border-b-0">
                    <td className="py-2.5 px-4 font-mono text-sm text-slate-400">{idx + 1}</td>
                    <td className="py-2.5 px-4">
                      <div className="flex items-center gap-3">
                        {row.photoUrl !== undefined && (
                          <PlayerPhoto
                            src={row.photoUrl}
                            alt={row.name}
                            className="w-9 h-9 rounded-lg border border-border shrink-0"
                            iconSize={16}
                          />
                        )}
                        <div>
                          <p className="font-bold text-white">{row.name}</p>
                          {row.subtitle && (
                            <p className="text-[11px] text-slate-400">{row.subtitle}</p>
                          )}
                        </div>
                      </div>
                    </td>
                    {liveSpec.columns.map((col) => (
                      <td
                        key={col.key}
                        className={clsx(
                          "py-2.5 px-4 font-mono",
                          col.align === "right"
                            ? "text-right"
                            : col.align === "center"
                              ? "text-center"
                              : "text-left",
                          col.highlight ? clsx("font-extrabold text-xl", theme.text) : "text-slate-200"
                        )}
                      >
                        {String(row.cells[col.key] ?? "—")}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          /* Default: leaderboard */
          <div className="space-y-2.5">
            {liveSpec.rows.map((row, idx) => (
              <div
                key={row.id}
                className={clsx(
                  "rounded-2xl border px-4 py-2.5 flex items-center justify-between gap-4",
                  idx === 0 ? theme.highlightRow : "border-border/60"
                )}
                style={idx === 0 ? undefined : { backgroundColor: INNER_TILE_BG }}
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <span
                    className={clsx(
                      "w-8 h-8 rounded-lg flex items-center justify-center font-mono text-sm font-extrabold shrink-0",
                      idx === 0 ? theme.rankBg : "bg-slate-800 text-slate-300"
                    )}
                  >
                    {idx + 1}
                  </span>
                  <PlayerPhoto
                    src={row.photoUrl}
                    alt={row.name}
                    className="w-12 h-12 rounded-xl border border-border shrink-0"
                    iconSize={20}
                  />
                  <div className="min-w-0">
                    <p className="font-bold text-white text-lg truncate">{row.name}</p>
                    {row.subtitle && (
                      <p className="text-xs text-slate-300 truncate">{row.subtitle}</p>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-5 shrink-0">
                  {liveSpec.columns
                    .filter((c) => !c.highlight)
                    .slice(0, 3)
                    .map((col) => (
                      <div key={col.key} className="text-right">
                        <p className="text-[10px] font-bold uppercase text-slate-400">
                          {col.label}
                        </p>
                        <p className="font-mono text-sm font-bold text-slate-200">
                          {String(row.cells[col.key] ?? "—")}
                        </p>
                      </div>
                    ))}
                  <div className="text-right min-w-[74px]">
                    <p className={clsx("font-mono text-3xl font-extrabold leading-none", theme.text)}>
                      {row.primaryValue}
                    </p>
                    {row.primaryLabel && (
                      <p className="font-mono text-[10px] text-slate-400 mt-1">
                        {row.primaryLabel}
                      </p>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {liveSpec.summaryNote && liveSpec.rows.length > 0 && (
          <p className="text-xs font-mono text-slate-400 text-right">{liveSpec.summaryNote}</p>
        )}
      </div>
    </div>
  );
}
