"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import clsx from "clsx";
import { CalendarDays, Trophy } from "lucide-react";
import { useLiveMatches } from "@/lib/useLiveMatchData";
import {
  computeBattingCard,
  computeBowlingCard,
  computeRequiredRate,
  computeRunRate,
  formatBallBadge,
  formatOvers,
  getThisOverBalls,
} from "@/lib/cricketScoring";
import { TeamLogo } from "@/components/AvatarMedia";
import type { BallEvent, Player, Team } from "@/types";

const PANEL_BG = "rgba(11, 18, 34, 0.94)";
const INNER_TILE_BG = "rgba(20, 29, 49, 0.96)";

interface CricketScoringBroadcastLayerProps {
  mode: "live_scoring" | "match_summary";
  teams: Team[];
  allPlayers: Player[];
  hasTicker: boolean;
  showScorebug?: boolean;
  showCommentary?: boolean;
  showStageBadge?: boolean;
}

export default function CricketScoringBroadcastLayer({
  mode,
  teams,
  allPlayers,
  hasTicker,
  showScorebug = true,
  showCommentary = true,
  showStageBadge = true,
}: CricketScoringBroadcastLayerProps) {
  const { matches, innings, balls, featuredMatch } = useLiveMatches(1500);
  const teamMap = useMemo(() => new Map(teams.map((t) => [t.id, t])), [teams]);

  const inn1 = featuredMatch
    ? innings.find((i) => i.match_id === featuredMatch.id && i.innings_number === 1)
    : undefined;
  const inn2 = featuredMatch
    ? innings.find((i) => i.match_id === featuredMatch.id && i.innings_number === 2)
    : undefined;
  const activeInnings = featuredMatch
    ? featuredMatch.current_innings === 2
      ? inn2 ?? inn1
      : inn1
    : undefined;

  const innBalls = useMemo(
    () =>
      activeInnings
        ? balls
            .filter((b) => b.innings_id === activeInnings.id)
            .sort((a, b) => a.sequence_number - b.sequence_number)
        : [],
    [balls, activeInnings]
  );

  const latestBall: BallEvent | null =
    innBalls.length > 0 ? innBalls[innBalls.length - 1] : null;

  // Celebration banner for latest 4 / 6 / WICKET event
  const lastBallIdRef = useRef<string | null>(null);
  const [celebration, setCelebration] = useState<{
    kind: "SIX" | "FOUR" | "WICKET";
    detail: string;
  } | null>(null);

  useEffect(() => {
    if (!latestBall) return;
    if (lastBallIdRef.current === null) {
      lastBallIdRef.current = latestBall.id;
      return;
    }
    if (lastBallIdRef.current === latestBall.id) return;
    lastBallIdRef.current = latestBall.id;

    const batterName =
      allPlayers.find((p) => p.id === (latestBall.dismissed_player_id || latestBall.striker_id))
        ?.name ?? "Player";
    const zoneTag = latestBall.shot_zone ? ` (${latestBall.shot_zone.toUpperCase()})` : "";

    if (latestBall.is_wicket) {
      setCelebration({
        kind: "WICKET",
        detail: `${batterName} OUT!`,
      });
    } else if (latestBall.is_six) {
      setCelebration({
        kind: "SIX",
        detail: `${batterName} SMASHES 6${zoneTag}!`,
      });
    } else if (latestBall.is_four) {
      setCelebration({
        kind: "FOUR",
        detail: `${batterName} HITS 4${zoneTag}!`,
      });
    } else {
      return;
    }

    const timer = setTimeout(() => setCelebration(null), 4500);
    return () => clearTimeout(timer);
  }, [latestBall, allPlayers]);

  const battingCard = useMemo(
    () =>
      activeInnings
        ? computeBattingCard(
            innBalls,
            allPlayers,
            activeInnings.striker_player_id,
            activeInnings.non_striker_player_id
          )
        : [],
    [activeInnings, innBalls, allPlayers]
  );

  const bowlingCard = useMemo(
    () =>
      activeInnings
        ? computeBowlingCard(innBalls, allPlayers, activeInnings.current_bowler_id)
        : [],
    [activeInnings, innBalls, allPlayers]
  );

  const striker = battingCard.find(
    (b) => b.playerId === activeInnings?.striker_player_id
  );
  const nonStriker = battingCard.find(
    (b) => b.playerId === activeInnings?.non_striker_player_id
  );
  const bowler = bowlingCard.find(
    (bw) => bw.playerId === activeInnings?.current_bowler_id
  );
  const thisOver = activeInnings
    ? getThisOverBalls(innBalls, activeInnings.legal_balls)
    : { overNumber: 0, balls: [] };

  const batTeam = activeInnings ? teamMap.get(activeInnings.batting_team_id) : undefined;
  const bowlTeam = activeInnings ? teamMap.get(activeInnings.bowling_team_id) : undefined;
  const bottomPx = hasTicker ? 82 : 28;

  if (mode === "match_summary") {
    const teamA = featuredMatch ? teamMap.get(featuredMatch.team_a_id) : undefined;
    const teamB = featuredMatch ? teamMap.get(featuredMatch.team_b_id) : undefined;
    const upcoming = matches.filter((m) => m.status === "scheduled").slice(0, 4);

    return (
      <div className="absolute inset-0 pointer-events-none">
        {featuredMatch ? (
          <div
            className="absolute left-1/2 -translate-x-1/2 top-36 w-[1140px] rounded-3xl border border-gold/55 p-8 shadow-2xl space-y-6"
            style={{ backgroundColor: PANEL_BG }}
          >
            <div className="flex items-center justify-between border-b border-border/70 pb-4">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.25em] text-gold">
                  TCL ALIRAJPUR • MATCH #{featuredMatch.match_number} • {featuredMatch.stage}
                </p>
                <h2 className="font-display text-5xl tracking-wider text-white mt-1">
                  {teamA?.name ?? "Team A"} VS {teamB?.name ?? "Team B"}
                </h2>
              </div>
              <span className="px-4 py-1.5 rounded-full bg-gold/15 border border-gold/45 text-gold font-display text-xl tracking-wider uppercase">
                {featuredMatch.status === "innings_break"
                  ? "INNINGS BREAK"
                  : featuredMatch.status}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-6">
              {[inn1, inn2].map((inn, idx) => {
                const t = inn
                  ? teamMap.get(inn.batting_team_id)
                  : idx === 0
                    ? teamA
                    : teamB;
                const innB = inn
                  ? balls
                      .filter((b) => b.innings_id === inn.id)
                      .sort((a, b) => a.sequence_number - b.sequence_number)
                  : [];
                const topBat = inn
                  ? computeBattingCard(innB, allPlayers)
                      .sort((a, b) => b.runs - a.runs)
                      .slice(0, 2)
                  : [];
                const topBowl = inn
                  ? computeBowlingCard(innB, allPlayers)
                      .sort((a, b) => b.wickets - a.wickets || a.runsConceded - b.runsConceded)
                      .slice(0, 2)
                  : [];

                return (
                  <div
                    key={idx}
                    className="rounded-2xl border border-border p-5 space-y-4"
                    style={{ backgroundColor: INNER_TILE_BG }}
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        {t && (
                          <TeamLogo
                            src={t.logo_url}
                            name={t.name}
                            color={t.primary_color}
                            size="lg"
                          />
                        )}
                        <div>
                          <p className="text-xs uppercase tracking-wider text-slate-300">
                            {idx === 0 ? "1st Innings" : "2nd Innings"}
                          </p>
                          <p className="font-display text-3xl text-white tracking-wider">
                            {t?.name ?? "Team"}
                          </p>
                        </div>
                      </div>
                      {inn ? (
                        <div className="text-right">
                          <p className="font-mono text-4xl font-extrabold text-gold">
                            {inn.total_runs}/{inn.wickets}
                          </p>
                          <p className="font-mono text-xs text-slate-300">
                            ({formatOvers(inn.legal_balls)} / {featuredMatch.overs_limit} ov)
                          </p>
                        </div>
                      ) : (
                        <span className="text-sm text-slate-400 font-mono">Yet to bat</span>
                      )}
                    </div>

                    {inn && (
                      <div className="grid grid-cols-2 gap-3 pt-2 border-t border-border/60 text-sm">
                        <div className="space-y-1">
                          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                            Top Batters
                          </p>
                          {topBat.map((b) => (
                            <div key={b.playerId} className="flex justify-between gap-2">
                              <span className="truncate text-slate-100">{b.name}</span>
                              <span className="font-mono font-bold text-gold shrink-0">
                                {b.runs}({b.balls})
                              </span>
                            </div>
                          ))}
                        </div>
                        <div className="space-y-1">
                          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                            Top Bowlers
                          </p>
                          {topBowl.map((bw) => (
                            <div key={bw.playerId} className="flex justify-between gap-2">
                              <span className="truncate text-slate-100">{bw.name}</span>
                              <span className="font-mono font-bold text-accent-green shrink-0">
                                {bw.wickets}/{bw.runsConceded}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {featuredMatch.result_summary ? (
              <div className="px-5 py-3 rounded-xl bg-accent-green/15 border border-accent-green/45 flex items-center gap-3 text-accent-green font-display text-2xl tracking-wider">
                <Trophy size={22} /> {featuredMatch.result_summary}
              </div>
            ) : inn2 && !inn2.is_completed && inn2.target_runs ? (
              (() => {
                const eq = computeRequiredRate(
                  inn2.target_runs,
                  inn2.total_runs,
                  inn2.legal_balls,
                  featuredMatch.overs_limit
                );
                return (
                  <div className="px-5 py-3 rounded-xl bg-gold/15 border border-gold/45 text-gold font-display text-2xl tracking-wider text-center">
                    TARGET {inn2.target_runs} • NEED {eq.runsNeeded} RUNS OFF {eq.ballsRemaining} BALLS (RRR {eq.requiredRate})
                  </div>
                );
              })()
            ) : null}
          </div>
        ) : (
          <div
            className="absolute left-1/2 -translate-x-1/2 top-44 w-[900px] rounded-3xl border border-gold/50 p-8 text-center shadow-2xl"
            style={{ backgroundColor: PANEL_BG }}
          >
            <CalendarDays size={36} className="mx-auto text-gold mb-3" />
            <h2 className="font-display text-4xl tracking-wider text-white">
              TCL ALIRAJPUR MATCH CENTER
            </h2>
            {upcoming.length > 0 ? (
              <div className="grid grid-cols-2 gap-3 mt-5 text-left">
                {upcoming.map((m) => (
                  <div
                    key={m.id}
                    className="p-3 rounded-xl border border-border"
                    style={{ backgroundColor: INNER_TILE_BG }}
                  >
                    <p className="text-xs font-mono text-gold">
                      MATCH #{m.match_number} • {m.stage}
                    </p>
                    <p className="font-semibold text-white mt-0.5">
                      {teamMap.get(m.team_a_id)?.name ?? "Team A"} vs{" "}
                      {teamMap.get(m.team_b_id)?.name ?? "Team B"}
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-slate-300 mt-2">Select a match in Scoring Admin to display.</p>
            )}
          </div>
        )}
      </div>
    );
  }

  // Default: 'live_scoring' Scorebug Lower-Third
  const teamA = featuredMatch ? teamMap.get(featuredMatch.team_a_id) : undefined;
  const teamB = featuredMatch ? teamMap.get(featuredMatch.team_b_id) : undefined;

  return (
    <div className="absolute inset-0 pointer-events-none">
      {/* Top-Left Match Info Chip beside Brand */}
      {featuredMatch && showStageBadge && (
        <div
          className="absolute top-7 left-[410px] z-20 px-4 py-2.5 rounded-2xl border border-gold/45 shadow-xl flex items-center gap-3"
          style={{ backgroundColor: PANEL_BG }}
        >
          <span className="font-mono text-xs font-bold uppercase tracking-wider text-gold">
            MATCH #{featuredMatch.match_number}
          </span>
          <span className="text-slate-300 text-xs font-semibold uppercase">
            {featuredMatch.stage} • {featuredMatch.overs_limit} OV
          </span>
        </div>
      )}

      {/* Animated 4 / 6 / Wicket Stinger */}
      {celebration && (
        <div
          className="absolute left-1/2 -translate-x-1/2 z-30 animate-slide-up"
          style={{ bottom: bottomPx + 132 }}
        >
          <div
            className={clsx(
              "px-9 py-4 rounded-2xl border-2 shadow-2xl flex items-center gap-4",
              celebration.kind === "WICKET"
                ? "bg-red-950/95 border-red-400 text-white"
                : celebration.kind === "SIX"
                  ? "bg-purple-950/95 border-purple-400 text-white"
                  : "bg-blue-950/95 border-sky-400 text-white"
            )}
          >
            <span
              className={clsx(
                "px-4 py-1 rounded-xl font-display text-4xl tracking-wider",
                celebration.kind === "WICKET"
                  ? "bg-red-600 text-white"
                  : celebration.kind === "SIX"
                    ? "bg-purple-600 text-white"
                    : "bg-sky-500 text-slate-950"
              )}
            >
              {celebration.kind}
            </span>
            <span className="font-display text-4xl tracking-wider uppercase">
              {celebration.detail}
            </span>
          </div>
        </div>
      )}

      {/* Live Ball Commentary Pill above Scorebug */}
      {showCommentary && featuredMatch && activeInnings && latestBall?.commentary && !celebration && (
        <div
          className="absolute left-9 z-20 px-4 py-1.5 rounded-xl border border-gold/40 shadow-xl max-w-[1100px] flex items-center gap-2.5"
          style={{ bottom: bottomPx + 96, backgroundColor: PANEL_BG }}
        >
          <span className="px-2 py-0.5 rounded bg-gold/20 text-gold font-mono text-[11px] font-bold shrink-0">
            {latestBall.over_number}.{latestBall.ball_in_over} • {formatBallBadge(latestBall)}
          </span>
          <span className="text-xs font-medium text-slate-100 truncate">
            {latestBall.commentary}
          </span>
          {latestBall.shot_zone && (
            <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 font-mono text-[10px] font-bold shrink-0">
              {latestBall.shot_zone}
            </span>
          )}
        </div>
      )}

      {/* TV Lower-Third Live Scorebug */}
      {!showScorebug ? null : featuredMatch && activeInnings ? (
        <div
          className="absolute left-9 right-9 z-20 rounded-2xl border border-gold/55 shadow-2xl overflow-hidden grid grid-cols-12"
          style={{ bottom: bottomPx, backgroundColor: PANEL_BG }}
        >
          {/* Left: Batting Team Score */}
          <div
            className="col-span-4 px-5 py-3 flex items-center justify-between gap-3 border-r border-border/70"
            style={{ backgroundColor: INNER_TILE_BG }}
          >
            <div className="flex items-center gap-3 min-w-0">
              {batTeam && (
                <TeamLogo
                  src={batTeam.logo_url}
                  name={batTeam.name}
                  color={batTeam.primary_color}
                  size="lg"
                />
              )}
              <div className="min-w-0">
                <p className="text-[11px] font-bold uppercase tracking-widest text-gold truncate">
                  {activeInnings.innings_number === 2 ? "2ND INN" : "1ST INN"} • VS{" "}
                  {bowlTeam?.name ?? "BOWL"}
                </p>
                <p className="font-display text-3xl tracking-wider text-white leading-none truncate mt-0.5">
                  {batTeam?.name ?? "BATTING"}
                </p>
              </div>
            </div>

            <div className="text-right shrink-0">
              <p className="font-mono text-4xl font-extrabold text-gold leading-none">
                {activeInnings.total_runs}/{activeInnings.wickets}
              </p>
              <p className="font-mono text-xs font-bold text-slate-200 mt-1">
                {formatOvers(activeInnings.legal_balls)}/{featuredMatch.overs_limit} OV • CRR{" "}
                {computeRunRate(activeInnings.total_runs, activeInnings.legal_balls)}
              </p>
            </div>
          </div>

          {/* Center-Left: Active Batters */}
          <div className="col-span-3 px-4 py-2.5 flex flex-col justify-center gap-1 border-r border-border/70 text-sm">
            {[
              { stat: striker, isStriker: true },
              { stat: nonStriker, isStriker: false },
            ].map((item, i) => (
              <div key={i} className="flex items-center justify-between gap-2">
                <span
                  className={clsx(
                    "truncate font-semibold",
                    item.isStriker ? "text-gold" : "text-slate-200"
                  )}
                >
                  {item.isStriker ? "▸ " : "  "}
                  {item.stat?.name ?? "—"}
                </span>
                <span className="font-mono font-bold text-white shrink-0">
                  {item.stat ? `${item.stat.runs}` : "0"}
                  <span className="text-slate-400 text-xs font-normal ml-1">
                    ({item.stat?.balls ?? 0})
                  </span>
                </span>
              </div>
            ))}
          </div>

          {/* Center-Right: Bowler + This Over */}
          <div className="col-span-3 px-4 py-2.5 flex flex-col justify-center gap-1.5 border-r border-border/70">
            <div className="flex items-center justify-between gap-2 text-sm">
              <span className="truncate font-semibold text-accent-green">
                {bowler?.name ?? "Select Bowler"}
              </span>
              <span className="font-mono text-xs font-bold text-white shrink-0">
                {bowler
                  ? `${bowler.oversDisplay}-${bowler.maidens}-${bowler.runsConceded}-${bowler.wickets}`
                  : "0.0-0-0-0"}
              </span>
            </div>
            <div className="flex items-center gap-1.5 overflow-hidden">
              <span className="text-[10px] font-mono uppercase text-slate-400 shrink-0">
                OV {thisOver.overNumber + 1}:
              </span>
              {thisOver.balls.map((b) => (
                <span
                  key={b.id}
                  className={clsx(
                    "min-w-[24px] h-5 px-1.5 inline-flex items-center justify-center rounded font-mono text-[11px] font-bold shrink-0",
                    b.is_wicket
                      ? "bg-red-600 text-white"
                      : b.is_six
                        ? "bg-purple-600 text-white"
                        : b.is_four
                          ? "bg-sky-500 text-slate-950"
                          : b.extra_type
                            ? "bg-yellow-500/30 text-yellow-200"
                            : "bg-slate-800 text-slate-100 border border-slate-600"
                  )}
                >
                  {formatBallBadge(b)}
                </span>
              ))}
            </div>
          </div>

          {/* Right: Target / Match Situation */}
          <div
            className="col-span-2 px-4 py-2.5 flex flex-col justify-center items-end text-right"
            style={{ backgroundColor: INNER_TILE_BG }}
          >
            {featuredMatch.result_summary ? (
              <>
                <span className="text-[10px] font-bold uppercase tracking-wider text-accent-green">
                  MATCH RESULT
                </span>
                <span className="text-xs font-bold text-white leading-snug mt-0.5 line-clamp-2">
                  {featuredMatch.result_summary}
                </span>
              </>
            ) : activeInnings.target_runs ? (
              (() => {
                const eq = computeRequiredRate(
                  activeInnings.target_runs,
                  activeInnings.total_runs,
                  activeInnings.legal_balls,
                  featuredMatch.overs_limit
                );
                return (
                  <>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-gold">
                      TARGET {activeInnings.target_runs}
                    </span>
                    <span className="font-display text-2xl tracking-wider text-white leading-none mt-0.5">
                      NEED {eq.runsNeeded} OFF {eq.ballsRemaining}B
                    </span>
                    <span className="font-mono text-[10px] text-slate-300 mt-0.5">
                      RRR {eq.requiredRate}
                    </span>
                  </>
                );
              })()
            ) : (
              <>
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  {featuredMatch.stage}
                </span>
                <span className="font-display text-2xl tracking-wider text-gold leading-none mt-0.5">
                  1ST INNINGS
                </span>
                <span className="font-mono text-[10px] text-slate-300 mt-0.5">
                  {featuredMatch.overs_limit} OVERS MATCH
                </span>
              </>
            )}
          </div>
        </div>
      ) : (
        <div
          className="absolute left-1/2 -translate-x-1/2 px-8 py-3.5 rounded-2xl border border-gold/50 shadow-2xl flex items-center gap-3"
          style={{ bottom: bottomPx, backgroundColor: PANEL_BG }}
        >
          <span className="font-display text-3xl tracking-wider text-gold">
            {featuredMatch
              ? `${teamA?.name ?? "Team A"} VS ${teamB?.name ?? "Team B"} • STARTING SOON`
              : "TCL ALIRAJPUR • SELECT MATCH IN SCORING ADMIN"}
          </span>
        </div>
      )}
    </div>
  );
}
