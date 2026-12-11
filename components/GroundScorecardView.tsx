"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import clsx from "clsx";
import { Radio, Trophy } from "lucide-react";
import { TeamLogo } from "@/components/AvatarMedia";
import { normalizeImageUrl } from "@/lib/imageUrl";
import {
  computeBattingCard,
  computeBowlingCard,
  computePointsTable,
  computeRequiredRate,
  computeRunRate,
  formatBallBadge,
  formatOvers,
  getThisOverBalls,
} from "@/lib/cricketScoring";
import type {
  BallEvent,
  CricketMatch,
  GroundDisplayMode,
  MatchInnings,
  Player,
  Team,
} from "@/types";

interface GroundScorecardViewProps {
  width?: number;
  height?: number;
  groundMode?: GroundDisplayMode;
  matches: CricketMatch[];
  innings: MatchInnings[];
  balls: BallEvent[];
  teams: Team[];
  allPlayers: Player[];
  featuredMatch: CricketMatch | null;
  showSponsor?: boolean;
  sponsorName?: string | null;
  sponsorTagline?: string | null;
  sponsorLogoUrl?: string | null;
  tickerText?: string | null;
}

function getGroundBallBadgeClass(ball: BallEvent): string {
  if (ball.is_wicket) return "bg-rose-600 text-white border border-rose-300 shadow-sm";
  if (ball.is_six) return "bg-violet-600 text-white border border-violet-300 shadow-sm";
  if (ball.is_four) return "bg-sky-500 text-slate-950 border border-sky-200 shadow-sm";
  if (ball.extra_type) return "bg-amber-400 text-slate-950 border border-amber-200 shadow-sm";
  return "bg-slate-800 text-slate-100 border border-slate-600";
}

export default function GroundScorecardView({
  width = 800,
  height = 600,
  groundMode = "stadium_scorecard",
  matches,
  innings,
  balls,
  teams,
  allPlayers,
  featuredMatch,
  showSponsor = false,
  sponsorName,
  sponsorTagline,
  sponsorLogoUrl,
  tickerText,
}: GroundScorecardViewProps) {
  const safeW = Math.max(320, Math.min(3840, Math.round(width || 800)));
  const safeH = Math.max(240, Math.min(2160, Math.round(height || 600)));

  const containerRef = useRef<HTMLDivElement | null>(null);
  const [viewport, setViewport] = useState({ scale: 1, left: 0, top: 0 });

  useEffect(() => {
    const updateScale = () => {
      const el = containerRef.current;
      if (!el) return;
      const cw = el.clientWidth;
      const ch = el.clientHeight;
      if (!cw || !ch) return;
      const scale = Math.min(cw / safeW, ch / safeH);
      const left = (cw - safeW * scale) / 2;
      const top = (ch - safeH * scale) / 2;
      setViewport({ scale, left, top });
    };

    updateScale();
    const observer = new ResizeObserver(updateScale);
    if (containerRef.current) observer.observe(containerRef.current);
    window.addEventListener("resize", updateScale);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", updateScale);
    };
  }, [safeW, safeH]);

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

  const lastBallIdRef = useRef<string | null>(null);
  const [celebration, setCelebration] = useState<{
    kind: "SIX" | "FOUR" | "WICKET";
    detail: string;
  } | null>(null);

  const latestBall = innBalls.length > 0 ? innBalls[innBalls.length - 1] : null;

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
        ?.name ?? "Batter";

    if (latestBall.is_wicket) {
      setCelebration({ kind: "WICKET", detail: `${batterName} OUT!` });
    } else if (latestBall.is_six) {
      setCelebration({ kind: "SIX", detail: `${batterName} • 6 RUNS!` });
    } else if (latestBall.is_four) {
      setCelebration({ kind: "FOUR", detail: `${batterName} • 4 RUNS!` });
    } else {
      return;
    }
    const timer = setTimeout(() => setCelebration(null), 4000);
    return () => clearTimeout(timer);
  }, [latestBall, allPlayers]);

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

  const striker = battingCard.find((b) => b.playerId === activeInnings?.striker_player_id);
  const nonStriker = battingCard.find(
    (b) => b.playerId === activeInnings?.non_striker_player_id
  );
  const bowler = bowlingCard.find((bw) => bw.playerId === activeInnings?.current_bowler_id);
  const thisOver = activeInnings
    ? getThisOverBalls(innBalls, activeInnings.legal_balls)
    : { overNumber: 0, balls: [] };

  const batTeam = activeInnings ? teamMap.get(activeInnings.batting_team_id) : undefined;
  const bowlTeam = activeInnings ? teamMap.get(activeInnings.bowling_team_id) : undefined;
  const teamA = featuredMatch ? teamMap.get(featuredMatch.team_a_id) : undefined;
  const teamB = featuredMatch ? teamMap.get(featuredMatch.team_b_id) : undefined;
  const sponsorLogo = normalizeImageUrl(sponsorLogoUrl);
  const pointsRows = useMemo(
    () => (groundMode === "points_table" ? computePointsTable(matches, innings, teams, allPlayers) : []),
    [groundMode, matches, innings, teams, allPlayers]
  );

  const isCompactH = safeH < 520;
  const chaseEq =
    activeInnings?.target_runs && featuredMatch
      ? computeRequiredRate(
          activeInnings.target_runs,
          activeInnings.total_runs,
          activeInnings.legal_balls,
          featuredMatch.overs_limit
        )
      : null;

  return (
    <div
      ref={containerRef}
      className="relative w-full h-full overflow-hidden bg-[#040915] select-none text-white"
    >
      <div
        className="absolute flex flex-col justify-between bg-gradient-to-br from-[#071126] via-[#0B1936] to-[#050C1D] border-2 border-amber-400/35 shadow-2xl overflow-hidden"
        style={{
          width: safeW,
          height: safeH,
          left: viewport.left,
          top: viewport.top,
          transform: `scale(${viewport.scale})`,
          transformOrigin: "top left",
          padding: isCompactH ? "12px 16px" : "16px 22px",
        }}
      >
        {/* Top Stadium Header */}
        <header className="flex items-center justify-between gap-3 border-b border-sky-300/20 pb-2.5 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-rose-600 text-white text-xs font-extrabold tracking-wider shrink-0 shadow-[0_0_12px_rgba(225,29,72,0.5)]">
              <Radio size={12} className="animate-pulse" /> LIVE
            </span>
            <span className="font-display text-2xl tracking-wider text-amber-300 truncate">
              TCL ALIRAJPUR
            </span>
            {featuredMatch && (
              <span className="text-xs font-mono font-bold text-cyan-200 bg-sky-950/90 border border-sky-400/35 px-2.5 py-1 rounded-md shrink-0">
                MATCH #{featuredMatch.match_number} • {featuredMatch.stage}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {showSponsor && (sponsorName || sponsorLogo) && (
              <div className="flex items-center gap-2 px-2.5 py-1 rounded-lg bg-white/10 border border-white/20">
                {sponsorLogo && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={sponsorLogo}
                    alt={sponsorName ?? "Sponsor"}
                    className="h-6 w-auto object-contain rounded bg-white/90 p-0.5"
                  />
                )}
                <div className="text-right leading-tight">
                  {sponsorName && (
                    <p className="font-display text-sm text-white tracking-wider">
                      {sponsorName}
                    </p>
                  )}
                  {sponsorTagline && (
                    <p className="text-[9px] text-amber-200 font-semibold">{sponsorTagline}</p>
                  )}
                </div>
              </div>
            )}
          </div>
        </header>

        {/* Non-blocking Bottom Celebration Banner (keeps big runs/overs & target visible) */}
        {celebration && (
          <div className="absolute inset-x-4 bottom-2 z-30 flex justify-center pointer-events-none">
            <div
              className={clsx(
                "w-full px-5 py-2.5 rounded-xl border-2 shadow-2xl flex items-center justify-center gap-3.5 text-white",
                celebration.kind === "WICKET"
                  ? "bg-rose-700 border-rose-300"
                  : celebration.kind === "SIX"
                    ? "bg-violet-700 border-amber-300"
                    : "bg-sky-600 border-cyan-200"
              )}
            >
              <span
                className={clsx(
                  "px-3.5 py-0.5 rounded-lg font-display text-2xl tracking-wider shrink-0",
                  celebration.kind === "WICKET"
                    ? "bg-rose-950 text-white"
                    : celebration.kind === "SIX"
                      ? "bg-amber-400 text-slate-950"
                      : "bg-white text-sky-900"
                )}
              >
                {celebration.kind}
              </span>
              <span className="font-display text-2xl tracking-wider uppercase text-white truncate">
                {celebration.detail}
              </span>
            </div>
          </div>
        )}

        {/* Main Screen Content */}
        <div className="flex-1 min-h-0 py-2.5 flex flex-col justify-between gap-2.5">
          {groundMode === "points_table" ? (
            <div className="flex-1 rounded-2xl border border-sky-400/25 bg-[#0D1E3F]/95 p-4 flex flex-col justify-between overflow-hidden shadow-lg">
              <div className="flex items-center justify-between border-b border-sky-300/20 pb-2 mb-2">
                <h2 className="font-display text-2xl tracking-wider text-amber-300 flex items-center gap-2">
                  <Trophy size={20} className="text-amber-400" /> TOURNAMENT POINTS TABLE &amp; NRR
                </h2>
                <span className="px-2.5 py-0.5 rounded bg-amber-400 text-slate-950 font-mono text-[11px] font-extrabold">
                  WIN = 2 PTS
                </span>
              </div>
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-sky-300/20 text-[11px] uppercase font-extrabold text-cyan-200">
                    <th className="py-1.5 text-left">#</th>
                    <th className="py-1.5 text-left">Team</th>
                    <th className="py-1.5 text-right">P</th>
                    <th className="py-1.5 text-right">W</th>
                    <th className="py-1.5 text-right">L</th>
                    <th className="py-1.5 text-right">NRR</th>
                    <th className="py-1.5 text-right">PTS</th>
                  </tr>
                </thead>
                <tbody>
                  {pointsRows.slice(0, 8).map((r, i) => (
                    <tr key={r.team.id} className="border-b border-sky-300/10 last:border-b-0">
                      <td className="py-1.5 font-mono font-bold text-slate-300">{i + 1}</td>
                      <td className="py-1.5 font-extrabold text-white">{r.team.name}</td>
                      <td className="py-1.5 text-right font-mono font-semibold text-slate-200">{r.played}</td>
                      <td className="py-1.5 text-right font-mono font-bold text-emerald-400">{r.won}</td>
                      <td className="py-1.5 text-right font-mono font-bold text-rose-400">{r.lost}</td>
                      <td
                        className={clsx(
                          "py-1.5 text-right font-mono font-bold",
                          r.nrr >= 0 ? "text-emerald-400" : "text-rose-400"
                        )}
                      >
                        {r.nrr >= 0 ? "+" : ""}
                        {r.nrr.toFixed(3)}
                      </td>
                      <td className="py-1.5 text-right font-mono font-extrabold text-slate-950">
                        <span className="px-2 py-0.5 rounded bg-amber-400">{r.points}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : groundMode === "full_batting" && activeInnings ? (
            <div className="flex-1 rounded-2xl border border-sky-400/25 bg-[#0D1E3F]/95 p-4 flex flex-col justify-between overflow-hidden shadow-lg">
              <div className="flex items-center justify-between border-b border-sky-300/20 pb-2 gap-2">
                <div>
                  <span className="px-2 py-0.5 rounded bg-amber-400 text-slate-950 text-[10px] font-mono font-extrabold uppercase">
                    {batTeam?.name ?? "BATTING"} • BATTING SCORECARD
                  </span>
                  <p className="font-mono text-2xl font-extrabold text-white mt-1">
                    {activeInnings.total_runs}/{activeInnings.wickets}{" "}
                    <span className="text-sm font-bold text-cyan-200">
                      ({formatOvers(activeInnings.legal_balls)}/{featuredMatch?.overs_limit ?? 6} ov)
                    </span>
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {activeInnings.target_runs && chaseEq && (
                    <span className="px-3 py-1 rounded bg-amber-400 text-slate-950 font-mono text-xs font-extrabold">
                      TARGET {activeInnings.target_runs} • NEED {chaseEq.runsNeeded} ({chaseEq.ballsRemaining}b)
                    </span>
                  )}
                  <span className="px-2.5 py-1 rounded bg-emerald-600 text-white font-mono text-xs font-bold">
                    CRR {computeRunRate(activeInnings.total_runs, activeInnings.legal_balls)}
                  </span>
                </div>
              </div>
              <table className="w-full text-sm my-auto">
                <thead>
                  <tr className="border-b border-sky-300/20 text-[11px] uppercase font-extrabold text-cyan-200">
                    <th className="py-1.5 text-left">Batter</th>
                    <th className="py-1.5 text-left">Status</th>
                    <th className="py-1.5 text-right">R</th>
                    <th className="py-1.5 text-right">B</th>
                    <th className="py-1.5 text-right">4s</th>
                    <th className="py-1.5 text-right">6s</th>
                    <th className="py-1.5 text-right">SR</th>
                  </tr>
                </thead>
                <tbody>
                  {battingCard.slice(0, 8).map((b) => (
                    <tr key={b.playerId} className="border-b border-sky-300/10 last:border-b-0">
                      <td className="py-1.5 font-extrabold text-white">
                        {b.name}
                        {activeInnings.striker_player_id === b.playerId && (
                          <span className="text-amber-300 ml-1">*</span>
                        )}
                      </td>
                      <td className="py-1.5 text-xs font-medium text-slate-300">{b.dismissalText}</td>
                      <td className="py-1.5 text-right font-mono font-extrabold text-slate-950">
                        <span className="px-1.5 py-0.5 rounded bg-amber-300">{b.runs}</span>
                      </td>
                      <td className="py-1.5 text-right font-mono font-semibold text-slate-200">{b.balls}</td>
                      <td className="py-1.5 text-right font-mono text-slate-300">{b.fours}</td>
                      <td className="py-1.5 text-right font-mono text-slate-300">{b.sixes}</td>
                      <td className="py-1.5 text-right font-mono font-semibold text-cyan-200">{b.strikeRate}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : groundMode === "full_bowling" && activeInnings ? (
            <div className="flex-1 rounded-2xl border border-sky-400/25 bg-[#0D1E3F]/95 p-4 flex flex-col justify-between overflow-hidden shadow-lg">
              <div className="flex items-center justify-between border-b border-sky-300/20 pb-2 gap-2">
                <div>
                  <span className="px-2 py-0.5 rounded bg-emerald-500 text-slate-950 text-[10px] font-mono font-extrabold uppercase">
                    {bowlTeam?.name ?? "BOWLING"} • BOWLING FIGURES
                  </span>
                  <p className="font-mono text-2xl font-extrabold text-white mt-1">
                    {activeInnings.wickets} WICKETS • {formatOvers(activeInnings.legal_balls)} OV
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {activeInnings.target_runs && chaseEq && (
                    <span className="px-3 py-1 rounded bg-amber-400 text-slate-950 font-mono text-xs font-extrabold">
                      TARGET {activeInnings.target_runs} • NEED {chaseEq.runsNeeded} ({chaseEq.ballsRemaining}b)
                    </span>
                  )}
                  <span className="px-2.5 py-1 rounded bg-sky-900 border border-sky-400/30 text-white font-mono text-xs font-bold">
                    vs {batTeam?.name ?? "Batting"} ({activeInnings.total_runs} runs)
                  </span>
                </div>
              </div>
              <table className="w-full text-sm my-auto">
                <thead>
                  <tr className="border-b border-sky-300/20 text-[11px] uppercase font-extrabold text-cyan-200">
                    <th className="py-1.5 text-left">Bowler</th>
                    <th className="py-1.5 text-right">O</th>
                    <th className="py-1.5 text-right">M</th>
                    <th className="py-1.5 text-right">R</th>
                    <th className="py-1.5 text-right">W</th>
                    <th className="py-1.5 text-right">ECON</th>
                  </tr>
                </thead>
                <tbody>
                  {bowlingCard.slice(0, 7).map((bw) => (
                    <tr key={bw.playerId} className="border-b border-sky-300/10 last:border-b-0">
                      <td className="py-2 font-extrabold text-white">{bw.name}</td>
                      <td className="py-2 text-right font-mono font-semibold text-slate-200">{bw.oversDisplay}</td>
                      <td className="py-2 text-right font-mono text-slate-300">{bw.maidens}</td>
                      <td className="py-2 text-right font-mono font-semibold text-slate-200">{bw.runsConceded}</td>
                      <td className="py-2 text-right font-mono font-extrabold text-slate-950">
                        <span className="px-1.5 py-0.5 rounded bg-emerald-400">{bw.wickets}</span>
                      </td>
                      <td className="py-2 text-right font-mono font-bold text-amber-300">{bw.economy}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : groundMode === "match_summary" && featuredMatch ? (
            <div className="flex-1 grid grid-cols-2 gap-3">
              {[inn1, inn2].map((inn, idx) => {
                const t = inn
                  ? teamMap.get(inn.batting_team_id)
                  : idx === 0
                    ? teamA
                    : teamB;
                const bCard = inn
                  ? computeBattingCard(
                      balls.filter((b) => b.innings_id === inn.id).sort((a, b) => a.sequence_number - b.sequence_number),
                      allPlayers
                    )
                      .sort((a, b) => b.runs - a.runs)
                      .slice(0, 3)
                  : [];
                const bwCard = inn
                  ? computeBowlingCard(
                      balls.filter((b) => b.innings_id === inn.id).sort((a, b) => a.sequence_number - b.sequence_number),
                      allPlayers
                    )
                      .sort((a, b) => b.wickets - a.wickets || a.runsConceded - b.runsConceded)
                      .slice(0, 3)
                  : [];

                return (
                  <div
                    key={idx}
                    className="rounded-2xl border border-sky-400/25 bg-[#0D1E3F]/95 p-4 flex flex-col justify-between shadow-lg"
                  >
                    <div className="flex items-center justify-between border-b border-sky-300/20 pb-2.5">
                      <div className="flex items-center gap-2.5 min-w-0">
                        {t && (
                          <TeamLogo
                            src={t.logo_url}
                            name={t.name}
                            color={t.primary_color}
                            size="md"
                          />
                        )}
                        <div className="min-w-0">
                          <p className="text-[10px] font-mono font-bold uppercase text-cyan-200">
                            {idx === 0 ? "1st Innings" : "2nd Innings"}
                          </p>
                          <p className="font-display text-2xl text-white tracking-wider truncate">
                            {t?.name ?? "Team"}
                          </p>
                        </div>
                      </div>
                      {inn ? (
                        <div className="text-right">
                          <p className="px-2.5 py-0.5 rounded-lg bg-amber-400 font-mono text-2xl font-extrabold text-slate-950 leading-none">
                            {inn.total_runs}/{inn.wickets}
                          </p>
                          <p className="font-mono text-[11px] font-bold text-slate-300 mt-1">
                            ({formatOvers(inn.legal_balls)}/{featuredMatch.overs_limit} ov)
                          </p>
                        </div>
                      ) : (
                        <span className="text-xs font-mono font-bold text-slate-400">Yet to bat</span>
                      )}
                    </div>

                    {inn && (
                      <div className="space-y-3 my-auto pt-2 text-xs">
                        <div className="space-y-1">
                          <p className="text-[10px] font-extrabold uppercase text-amber-300">Top Batters</p>
                          {bCard.map((b) => (
                            <div key={b.playerId} className="flex justify-between font-semibold text-white">
                              <span className="truncate">{b.name}</span>
                              <span className="font-mono font-extrabold text-slate-950 bg-amber-300 px-1.5 rounded">
                                {b.runs}({b.balls})
                              </span>
                            </div>
                          ))}
                        </div>
                        <div className="space-y-1 border-t border-sky-300/15 pt-2">
                          <p className="text-[10px] font-extrabold uppercase text-emerald-300">
                            Top Bowlers
                          </p>
                          {bwCard.map((bw) => (
                            <div key={bw.playerId} className="flex justify-between font-semibold text-white">
                              <span className="truncate">{bw.name}</span>
                              <span className="font-mono font-extrabold text-slate-950 bg-emerald-400 px-1.5 rounded">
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
          ) : featuredMatch && activeInnings ? (
            /* Default: 'stadium_scorecard' — Midnight Royal Stadium + High-Contrast Gold & Target HUD */
            <>
              {/* Both Teams Header Cards */}
              <div className="grid grid-cols-11 gap-2.5 items-stretch shrink-0">
                <div className="col-span-5 rounded-xl border-2 border-amber-400/80 bg-gradient-to-r from-[#13264D] to-[#1A3160] px-3.5 py-2 flex items-center justify-between gap-2.5 shadow-lg">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {batTeam && (
                      <TeamLogo
                        src={batTeam.logo_url}
                        name={batTeam.name}
                        color={batTeam.primary_color}
                        size="md"
                      />
                    )}
                    <div className="min-w-0">
                      <span className="inline-block px-2 py-0.5 rounded bg-amber-400 text-slate-950 text-[10px] font-mono font-extrabold uppercase tracking-wider">
                        BATTING • {activeInnings.innings_number === 2 ? "2ND INN" : "1ST INN"}
                      </span>
                      <p className="font-display text-2xl tracking-wider text-white truncate leading-tight mt-0.5">
                        {batTeam?.name ?? "BATTING TEAM"}
                      </p>
                    </div>
                  </div>
                  <span className="px-2.5 py-1 rounded-lg bg-[#060E20] border border-amber-400/50 text-amber-300 font-mono text-xl font-extrabold shrink-0">
                    {activeInnings.total_runs}/{activeInnings.wickets}
                  </span>
                </div>

                <div className="col-span-1 flex items-center justify-center">
                  <span className="font-display text-xl tracking-widest text-amber-300/80">VS</span>
                </div>

                <div className="col-span-5 rounded-xl border border-sky-400/35 bg-gradient-to-r from-[#0E1E3F] to-[#11264E] px-3.5 py-2 flex items-center justify-between gap-2.5 shadow-md">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {bowlTeam && (
                      <TeamLogo
                        src={bowlTeam.logo_url}
                        name={bowlTeam.name}
                        color={bowlTeam.primary_color}
                        size="md"
                      />
                    )}
                    <div className="min-w-0">
                      <span className="inline-block px-2 py-0.5 rounded bg-emerald-500 text-slate-950 text-[10px] font-mono font-extrabold uppercase tracking-wider">
                        BOWLING
                      </span>
                      <p className="font-display text-2xl tracking-wider text-white truncate leading-tight mt-0.5">
                        {bowlTeam?.name ?? "BOWLING TEAM"}
                      </p>
                    </div>
                  </div>
                  {activeInnings.innings_number === 2 && inn1 ? (
                    <div className="text-right shrink-0">
                      <p className="px-2 py-0.5 rounded bg-[#060E20] border border-sky-400/35 font-mono text-lg font-extrabold text-cyan-200 leading-none">
                        {inn1.total_runs}/{inn1.wickets}
                      </p>
                      <p className="font-mono text-[10px] font-bold text-slate-300 mt-1">
                        ({formatOvers(inn1.legal_balls)} ov)
                      </p>
                    </div>
                  ) : (
                    <span className="px-2 py-0.5 rounded bg-sky-950 border border-sky-400/30 text-cyan-200 text-[10px] font-mono font-bold uppercase shrink-0">
                      Yet to bat
                    </span>
                  )}
                </div>
              </div>

              {/* Giant Centerpiece Score & Overs Display */}
              <div className="flex-1 min-h-0 rounded-2xl border-2 border-sky-400/30 bg-gradient-to-b from-[#0E1F42] via-[#0B1733] to-[#081229] px-5 py-3.5 flex flex-col justify-between gap-2.5 shadow-xl">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="inline-block px-3 py-1 rounded-md bg-amber-400 text-slate-950 text-xs font-mono font-extrabold uppercase tracking-[0.18em]">
                        {batTeam?.name ?? "SCORE"} • LIVE SCORE
                      </span>
                      {activeInnings.is_free_hit && (
                        <span className="inline-block px-3 py-1 rounded-md bg-rose-600 border border-white/60 text-white text-xs font-mono font-extrabold uppercase tracking-wider animate-pulse">
                          ★ FREE HIT
                        </span>
                      )}
                    </div>
                    <div className="mt-2 flex items-baseline gap-2.5">
                      <span
                        className="px-4 py-0.5 rounded-2xl bg-gradient-to-b from-amber-300 to-amber-500 border-2 border-amber-200 font-mono font-extrabold text-slate-950 leading-none tracking-tight shadow-[0_0_24px_rgba(251,191,36,0.35)]"
                        style={{ fontSize: isCompactH ? "58px" : "80px" }}
                      >
                        {activeInnings.total_runs}
                      </span>
                      <span
                        className="font-mono font-extrabold text-rose-400 leading-none drop-shadow"
                        style={{ fontSize: isCompactH ? "52px" : "70px" }}
                      >
                        /{activeInnings.wickets}
                      </span>
                    </div>
                  </div>

                  <div className="text-right space-y-2 shrink-0">
                    <div className="rounded-xl bg-[#050C1C] border border-cyan-400/40 px-4 py-2 text-white shadow-md">
                      <p className="text-[10px] font-mono font-bold uppercase tracking-wider text-cyan-300">
                        OVERS
                      </p>
                      <p className="font-mono text-3xl font-extrabold text-white leading-none mt-0.5">
                        {formatOvers(activeInnings.legal_balls)}
                        <span className="text-lg text-slate-400 font-semibold">
                          /{featuredMatch.overs_limit}
                        </span>
                      </p>
                    </div>
                    <div className="flex items-center justify-end gap-2">
                      <div className="rounded-lg bg-emerald-600 border border-emerald-300/40 px-3 py-1.5 text-white shadow-sm">
                        <span className="text-[10px] font-mono font-bold text-emerald-100 mr-1.5">
                          CRR
                        </span>
                        <span className="font-mono text-lg font-extrabold text-white">
                          {computeRunRate(activeInnings.total_runs, activeInnings.legal_balls)}
                        </span>
                      </div>
                      <div className="rounded-lg bg-[#050C1C] border border-sky-400/35 px-3 py-1.5 text-white">
                        <span className="text-[10px] font-mono font-bold text-cyan-200 mr-1.5">
                          EXT
                        </span>
                        <span className="font-mono text-lg font-extrabold text-amber-300">
                          {activeInnings.extras_wides +
                            activeInnings.extras_noballs +
                            activeInnings.extras_byes +
                            activeInnings.extras_legbyes +
                            activeInnings.extras_penalty}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* High-Visibility Target / Result Command Strip */}
                {featuredMatch.result_summary ? (
                  <div className="rounded-xl bg-gradient-to-r from-emerald-600 via-emerald-500 to-emerald-600 border-2 border-emerald-200 px-4 py-2.5 flex items-center justify-center gap-2 text-white font-display text-2xl tracking-wider shadow-lg">
                    <Trophy size={22} className="text-amber-300 shrink-0" /> {featuredMatch.result_summary}
                  </div>
                ) : activeInnings.target_runs && chaseEq ? (
                  <div className="rounded-xl bg-gradient-to-r from-amber-400 via-yellow-300 to-amber-400 border-2 border-white/80 px-4 py-2.5 flex items-center justify-between gap-3 text-slate-950 shadow-[0_0_26px_rgba(251,191,36,0.4)]">
                    <div className="flex items-center gap-2.5 shrink-0">
                      <span className="px-2.5 py-1 rounded-lg bg-slate-950 text-amber-300 font-mono text-xs font-extrabold uppercase tracking-wider">
                        TARGET
                      </span>
                      <span className="font-mono font-extrabold text-3xl text-slate-950 leading-none">
                        {activeInnings.target_runs}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 min-w-0 justify-center">
                      <span className="font-display text-2xl md:text-3xl tracking-wider text-slate-950 uppercase truncate">
                        NEED{" "}
                        <span className="px-2 py-0.5 rounded-lg bg-rose-600 text-white font-mono">
                          {chaseEq.runsNeeded}
                        </span>{" "}
                        RUNS IN{" "}
                        <span className="px-2 py-0.5 rounded-lg bg-slate-950 text-cyan-300 font-mono">
                          {chaseEq.ballsRemaining}
                        </span>{" "}
                        BALLS
                      </span>
                    </div>

                    <span
                      className={clsx(
                        "px-3 py-1 rounded-lg font-mono text-sm font-extrabold shrink-0 border",
                        Number(chaseEq.requiredRate) > 12
                          ? "bg-rose-700 text-white border-rose-950"
                          : "bg-slate-950 text-emerald-300 border-slate-800"
                      )}
                    >
                      RRR {chaseEq.requiredRate}
                    </span>
                  </div>
                ) : null}

                {/* This Over Bar */}
                <div className="rounded-xl bg-[#050C1C] border border-sky-400/25 px-4 py-2 flex items-center justify-between text-xs font-mono">
                  <div className="flex items-center gap-2 overflow-hidden">
                    <span className="text-amber-300 font-extrabold shrink-0">
                      THIS OVER (OV {thisOver.overNumber + 1}):
                    </span>
                    <div className="flex items-center gap-1.5">
                      {thisOver.balls.length === 0 ? (
                        <span className="text-slate-400 font-semibold">Waiting for ball...</span>
                      ) : (
                        thisOver.balls.map((b) => (
                          <span
                            key={b.id}
                            className={clsx(
                              "min-w-[28px] h-6 px-1.5 inline-flex items-center justify-center rounded font-mono text-xs font-extrabold",
                              getGroundBallBadgeClass(b)
                            )}
                          >
                            {formatBallBadge(b)}
                          </span>
                        ))
                      )}
                    </div>
                  </div>
                  <span className="px-2.5 py-0.5 rounded bg-sky-900/90 border border-sky-400/35 text-cyan-200 font-bold shrink-0">
                    {featuredMatch.overs_limit} OVERS MATCH
                  </span>
                </div>
              </div>

              {/* Compact Secondary Players & Last Ball Strip */}
              <div className="rounded-xl border border-sky-400/25 bg-[#0D1E3F] px-3.5 py-2 flex items-center justify-between gap-2 text-xs shrink-0">
                <div className="flex items-center gap-2 min-w-0 font-mono truncate">
                  <span className="px-2 py-0.5 rounded bg-amber-400 text-slate-950 font-extrabold truncate">
                    {striker?.name ?? "—"} {striker ? `${striker.runs}(${striker.balls})*` : ""}
                  </span>
                  {nonStriker && (
                    <span className="text-slate-100 font-bold truncate">
                      {nonStriker.name} {nonStriker.runs}({nonStriker.balls})
                    </span>
                  )}
                  <span className="text-sky-400/50 font-bold">|</span>
                  <span className="px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 font-extrabold truncate">
                    {bowler?.name ?? "—"}{" "}
                    {bowler ? `${bowler.oversDisplay}-${bowler.runsConceded}-${bowler.wickets}` : ""}
                  </span>
                </div>
                {latestBall?.shot_zone && (
                  <span className="px-2.5 py-0.5 rounded-full bg-cyan-500 text-slate-950 font-mono text-[10px] font-extrabold shrink-0">
                    {latestBall.over_number}.{latestBall.ball_in_over} {formatBallBadge(latestBall)} ·{" "}
                    {latestBall.shot_zone}
                  </span>
                )}
              </div>
            </>
          ) : (
            <div className="flex-1 rounded-2xl border border-sky-400/25 bg-[#0D1E3F]/95 flex flex-col items-center justify-center text-center p-6">
              <h2 className="font-display text-4xl tracking-wider text-amber-300">
                TCL ALIRAJPUR GROUND DISPLAY
              </h2>
              <p className="text-cyan-100 font-semibold text-sm mt-2">
                {featuredMatch
                  ? `${teamA?.name ?? "Team A"} vs ${teamB?.name ?? "Team B"} • Match starting soon`
                  : "Start or select a featured match in Scoring Admin."}
              </p>
            </div>
          )}
        </div>

        {/* Bottom Ticker */}
        <footer className="border-t border-sky-300/20 pt-2 flex items-center justify-between text-[11px] font-mono shrink-0">
          <span className="px-2.5 py-0.5 rounded bg-amber-400 text-slate-950 font-extrabold truncate">
            {tickerText?.trim() || "TCL ALIRAJPUR • LIVE GROUND SCOREBOARD"}
          </span>
          <span className="text-cyan-200/80 font-bold shrink-0 ml-3">
            {safeW}×{safeH}
          </span>
        </footer>
      </div>
    </div>
  );
}
