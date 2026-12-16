"use client";

import clsx from "clsx";
import { Sparkles, UserCheck } from "lucide-react";
import { PlayerPhoto, TeamLogo } from "@/components/AvatarMedia";
import {
  computeBattingCard,
  computeBowlingCard,
  computeHistoricalPlayerStats,
  type HistoricalPlayerRecord,
} from "@/lib/cricketScoring";
import { INNER_TILE_BG, PANEL_BG } from "@/components/broadcast/broadcastConstants";
import type {
  BallEvent,
  CricketMatch,
  MatchInnings,
  Player,
  Team,
} from "@/types";

export interface IncomingPlayerEvent {
  playerId: string;
  role: "striker" | "non_striker" | "bowler" | "batter" | "spotlight";
  eventKey: string;
}

function getRoleMeta(role: IncomingPlayerEvent["role"], playerRole?: Player["role"]) {
  if (role === "bowler") {
    return {
      badge: "NEW BOWLER ON",
      headline: "NEW BOWLER INTO THE ATTACK",
      accentClass: "text-accent-green",
      borderClass: "border-accent-green/60",
      pillBgClass: "bg-accent-green/20 text-accent-green border-accent-green/50",
    };
  }
  if (role === "spotlight") {
    return {
      badge: "PLAYER SPOTLIGHT",
      headline: `TCL ${playerRole?.toUpperCase() ?? "PLAYER"} PROFILE`,
      accentClass: "text-gold",
      borderClass: "border-gold/65",
      pillBgClass: "bg-gold/20 text-gold border-gold/55",
    };
  }
  return {
    badge: "NEW BATTER IN",
    headline: role === "non_striker" ? "NEW BATTER AT NON-STRIKER END" : "NEW BATTER AT THE CREASE",
    accentClass: "text-gold",
    borderClass: "border-gold/65",
    pillBgClass: "bg-gold/20 text-gold border-gold/55",
  };
}

function buildPlayerCardData(
  playerId: string | null | undefined,
  role: IncomingPlayerEvent["role"],
  featuredMatch: CricketMatch | null,
  activeInnings: MatchInnings | undefined,
  innBalls: BallEvent[],
  teams: Team[],
  allPlayers: Player[]
) {
  const historical = computeHistoricalPlayerStats(allPlayers, teams);
  const resolvedId =
    (playerId && allPlayers.some((p) => p.id === playerId) ? playerId : null) ??
    activeInnings?.striker_player_id ??
    activeInnings?.current_bowler_id ??
    activeInnings?.non_striker_player_id ??
    allPlayers[0]?.id ??
    null;

  if (!resolvedId) return null;

  const player = allPlayers.find((p) => p.id === resolvedId);
  if (!player) return null;

  const hist: HistoricalPlayerRecord | undefined = historical.byPlayerId.get(resolvedId);
  const battingCard = activeInnings
    ? computeBattingCard(
        innBalls,
        allPlayers,
        activeInnings.striker_player_id,
        activeInnings.non_striker_player_id
      )
    : [];
  const bowlingCard = activeInnings
    ? computeBowlingCard(innBalls, allPlayers, activeInnings.current_bowler_id)
    : [];

  const liveBat = battingCard.find((b) => b.playerId === resolvedId);
  const liveBowl = bowlingCard.find((bw) => bw.playerId === resolvedId);

  const inferredTeamId =
    player.sold_to ??
    (role === "bowler"
      ? activeInnings?.bowling_team_id
      : activeInnings?.batting_team_id) ??
    featuredMatch?.team_a_id ??
    null;
  const team = inferredTeamId ? teams.find((t) => t.id === inferredTeamId) : undefined;

  return {
    player,
    hist,
    team,
    liveBat,
    liveBowl,
    roleMeta: getRoleMeta(role, player.role),
  };
}

/**
 * Full-screen Broadcast Player Card scene (`broadcast_mode = 'player_card'`).
 * Shows either the latest incoming / spotlighted player or current striker.
 */
export function PlayerCardBroadcastScene({
  featuredPlayerId,
  featuredPlayerRole,
  featuredMatch,
  activeInnings,
  innBalls,
  teams,
  allPlayers,
  hasTicker,
}: {
  featuredPlayerId?: string | null;
  featuredPlayerRole?: string | null;
  featuredMatch: CricketMatch | null;
  activeInnings: MatchInnings | undefined;
  innBalls: BallEvent[];
  teams: Team[];
  allPlayers: Player[];
  hasTicker: boolean;
}) {
  const bottomPx = hasTicker ? 84 : 32;
  const safeRole = (
    featuredPlayerRole === "bowler" ||
    featuredPlayerRole === "striker" ||
    featuredPlayerRole === "non_striker" ||
    featuredPlayerRole === "batter" ||
    featuredPlayerRole === "spotlight"
      ? featuredPlayerRole
      : "spotlight"
  ) as IncomingPlayerEvent["role"];

  const card = buildPlayerCardData(
    featuredPlayerId,
    safeRole,
    featuredMatch,
    activeInnings,
    innBalls,
    teams,
    allPlayers
  );

  if (!card) {
    return (
      <div
        className="absolute inset-x-12 top-28 flex items-center justify-center"
        style={{ bottom: bottomPx }}
      >
        <div
          className="w-[960px] rounded-3xl border border-gold/50 p-10 text-center shadow-2xl"
          style={{ backgroundColor: PANEL_BG }}
        >
          <p className="font-display text-4xl tracking-wider text-gold">
            NO PLAYER AVAILABLE FOR SPOTLIGHT
          </p>
          <p className="text-sm text-slate-300 mt-2">
            Select a Striker or Bowler in Scoring Admin or pick a player in Broadcast Control.
          </p>
        </div>
      </div>
    );
  }

  const { player, hist, team, liveBat, liveBowl, roleMeta } = card;
  const isBowlerFocus =
    safeRole === "bowler" ||
    (player.role === "Bowler" && !liveBat) ||
    Boolean(liveBowl && !liveBat);

  const statCells: [string, string][] = isBowlerFocus
    ? [
        ["MATCHES", String(hist?.matches ?? 0)],
        ["WICKETS", String(hist?.wickets ?? 0)],
        ["ECONOMY", hist?.economy ? hist.economy.toFixed(2) : "—"],
        ["BEST BOWL", hist?.bestBowling || "—"],
        ["RUNS", String(hist?.runs ?? 0)],
        ["CATCHES", String(hist?.catches ?? 0)],
      ]
    : [
        ["MATCHES", String(hist?.matches ?? 0)],
        ["RUNS", String(hist?.runs ?? 0)],
        ["HIGH SCORE", String(hist?.highestScore ?? 0)],
        ["AVERAGE", hist?.battingAverage ? hist.battingAverage.toFixed(1) : "—"],
        ["STRIKE RATE", hist?.strikeRate ? hist.strikeRate.toFixed(1) : "—"],
        ["WICKETS", String(hist?.wickets ?? 0)],
      ];

  return (
    <div
      className="absolute inset-x-12 top-28 flex items-center justify-center"
      style={{ bottom: bottomPx }}
    >
      <div
        className={clsx(
          "relative w-[1180px] rounded-3xl border-2 p-7 shadow-[0_14px_48px_rgba(251,191,36,0.2)] space-y-6 overflow-hidden",
          roleMeta.borderClass
        )}
        style={{ backgroundColor: PANEL_BG }}
      >
        <div
          className="absolute top-0 inset-x-0 h-1 animate-knockout-shimmer"
          style={{
            backgroundImage: "linear-gradient(90deg, #b45309, #fbbf24, #fef08a, #f59e0b, #b45309)",
          }}
        />
        {/* Header Bar */}
        <div className="flex items-center justify-between gap-4 border-b border-border/70 pb-4">
          <div className="flex items-center gap-3">
            <span
              className={clsx(
                "inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border text-xs font-mono font-bold uppercase tracking-wider",
                roleMeta.pillBgClass
              )}
            >
              <Sparkles size={13} /> {roleMeta.headline}
            </span>
            {featuredMatch && (
              <span className="text-xs font-mono uppercase text-slate-300">
                MATCH #{featuredMatch.match_number} • {featuredMatch.stage}
              </span>
            )}
          </div>
          {team && (
            <div className="flex items-center gap-2.5 px-3.5 py-1.5 rounded-xl bg-slate-950/75 border border-border">
              <TeamLogo
                src={team.logo_url}
                name={team.name}
                color={team.primary_color}
                size="sm"
              />
              <span className="font-display text-xl tracking-wider text-white">
                {team.name}
              </span>
            </div>
          )}
        </div>

        {/* Main Identity + Stats */}
        <div className="grid grid-cols-12 gap-6 items-center">
          <div className="col-span-4 flex flex-col items-center">
            <PlayerPhoto
              src={player.photo_url}
              alt={player.name}
              className="w-64 h-64 rounded-2xl border-2 border-gold/60 shadow-2xl"
              iconSize={64}
            />
          </div>

          <div className="col-span-8 space-y-5">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.22em] text-slate-300">
                {player.role}
                {player.batting_style ? ` • ${player.batting_style}` : ""}
                {player.bowling_style ? ` • ${player.bowling_style}` : ""}
              </p>
              <h2 className="font-display text-6xl tracking-wider text-white leading-none mt-1.5">
                {player.name}
              </h2>
            </div>

            {(liveBat || liveBowl) && (
              <div
                className="rounded-2xl border border-gold/45 px-5 py-3.5 flex items-center justify-between gap-4"
                style={{ backgroundColor: INNER_TILE_BG }}
              >
                <span className="text-xs font-bold uppercase tracking-widest text-gold flex items-center gap-1.5">
                  <UserCheck size={15} /> LIVE MATCH FIGURES
                </span>
                <div className="font-mono text-2xl font-extrabold text-white flex items-center gap-5">
                  {liveBat && (
                    <span>
                      {liveBat.runs}
                      <span className="text-base text-slate-300 font-semibold ml-1">
                        ({liveBat.balls}b) • {liveBat.fours}×4 {liveBat.sixes}×6 • SR{" "}
                        {liveBat.strikeRate}
                      </span>
                    </span>
                  )}
                  {liveBowl && (
                    <span className="text-accent-green">
                      {liveBowl.wickets}/{liveBowl.runsConceded}
                      <span className="text-base text-slate-300 font-semibold ml-1.5">
                        ({liveBowl.oversDisplay} ov • ECON {liveBowl.economy})
                      </span>
                    </span>
                  )}
                </div>
              </div>
            )}

            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-slate-400 mb-2.5">
                CAREER &amp; TOURNAMENT STATS
              </p>
              <div className="grid grid-cols-3 gap-3">
                {statCells.map(([label, val]) => (
                  <div
                    key={label}
                    className="rounded-xl border border-border/75 px-4 py-3"
                    style={{ backgroundColor: INNER_TILE_BG }}
                  >
                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      {label}
                    </p>
                    <p className="font-mono text-3xl font-extrabold text-white mt-0.5 leading-none">
                      {val}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Compact lower-third animated arrival card shown during live_scoring
 * whenever a new batter or bowler enters the match.
 */
export function IncomingPlayerPopupCard({
  event,
  featuredMatch,
  activeInnings,
  innBalls,
  teams,
  allPlayers,
  bottomPx,
}: {
  event: IncomingPlayerEvent;
  featuredMatch: CricketMatch | null;
  activeInnings: MatchInnings | undefined;
  innBalls: BallEvent[];
  teams: Team[];
  allPlayers: Player[];
  bottomPx: number;
}) {
  const card = buildPlayerCardData(
    event.playerId,
    event.role,
    featuredMatch,
    activeInnings,
    innBalls,
    teams,
    allPlayers
  );

  if (!card) return null;

  const { player, hist, team, roleMeta } = card;
  const isBowler = event.role === "bowler";
  const compactStats: [string, string][] = isBowler
    ? [
        ["MAT", String(hist?.matches ?? 0)],
        ["WKTS", String(hist?.wickets ?? 0)],
        ["ECON", hist?.economy ? hist.economy.toFixed(2) : "—"],
        ["BEST", hist?.bestBowling || "—"],
      ]
    : [
        ["MAT", String(hist?.matches ?? 0)],
        ["RUNS", String(hist?.runs ?? 0)],
        ["AVG", hist?.battingAverage ? hist.battingAverage.toFixed(1) : "—"],
        ["SR", hist?.strikeRate ? hist.strikeRate.toFixed(1) : "—"],
        ["HS", String(hist?.highestScore ?? 0)],
      ];

  return (
    <div
      className="absolute left-9 z-30 animate-slide-up pointer-events-none"
      style={{ bottom: bottomPx }}
    >
      <div
        className={clsx(
          "relative rounded-2xl border-2 shadow-[0_12px_40px_rgba(251,191,36,0.22)] overflow-hidden w-[860px]",
          roleMeta.borderClass
        )}
        style={{ backgroundColor: PANEL_BG }}
      >
        <div
          className="h-[3px] w-full animate-knockout-shimmer"
          style={{
            backgroundImage: "linear-gradient(90deg, #b45309, #fbbf24, #fef08a, #f59e0b, #b45309)",
          }}
        />
        <div
          className="px-4 py-1.5 flex items-center justify-between border-b border-border/70"
          style={{ backgroundColor: INNER_TILE_BG }}
        >
          <span
            className={clsx(
              "text-[11px] font-mono font-extrabold uppercase tracking-[0.2em] flex items-center gap-1.5",
              roleMeta.accentClass
            )}
          >
            <Sparkles size={12} /> {roleMeta.headline}
          </span>
          {team && (
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-200 flex items-center gap-1.5">
              <TeamLogo
                src={team.logo_url}
                name={team.name}
                color={team.primary_color}
                size="sm"
              />
              {team.name}
            </span>
          )}
        </div>

        <div className="p-3.5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <PlayerPhoto
              src={player.photo_url}
              alt={player.name}
              className="w-20 h-20 rounded-xl border border-gold/50 shrink-0"
              iconSize={32}
            />
            <div className="min-w-0">
              <p className="font-display text-3xl tracking-wider text-white leading-none truncate">
                {player.name}
              </p>
              <p className="text-xs text-slate-300 mt-1 truncate">
                {player.role}
                {player.batting_style ? ` • ${player.batting_style}` : ""}
                {player.bowling_style ? ` • ${player.bowling_style}` : ""}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {compactStats.map(([label, val]) => (
              <div
                key={label}
                className="rounded-xl border border-border/70 px-3 py-2 text-center min-w-[68px]"
                style={{ backgroundColor: INNER_TILE_BG }}
              >
                <p className="text-[9px] font-bold uppercase text-slate-400">{label}</p>
                <p className="font-mono text-lg font-extrabold text-white leading-tight mt-0.5">
                  {val}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
