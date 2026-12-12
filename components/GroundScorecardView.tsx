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
  if (ball.is_wicket) return "bg-red-600 text-white border border-red-800";
  if (ball.is_six) return "bg-purple-700 text-white border border-purple-900";
  if (ball.is_four) return "bg-sky-600 text-white border border-sky-800";
  if (ball.extra_type) return "bg-amber-400 text-slate-950 border border-amber-600";
  return "bg-slate-900 text-white border border-slate-950";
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

  // Normalize internal layout coordinates by aspect ratio so UI & text fill 100% of any resolution
  // (800x600, 1024x768, 1280x720, 1920x1080, 4K, etc.) at full stadium proportions.
  const aspect = safeW / safeH;
  const virtualW = aspect >= 1.15 ? Math.round(600 * aspect) : 760;
  const virtualH = aspect >= 1.15 ? 600 : Math.round(760 / aspect);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const [viewport, setViewport] = useState({ scale: 1, left: 0, top: 0 });

  useEffect(() => {
    const updateScale = () => {
      const el = containerRef.current;
      if (!el) return;
      const cw = el.clientWidth;
      const ch = el.clientHeight;
      if (!cw || !ch) return;
      const scale = Math.min(cw / virtualW, ch / virtualH);
      const left = (cw - virtualW * scale) / 2;
      const top = (ch - virtualH * scale) / 2;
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
  }, [virtualW, virtualH]);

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
    id: string;
    kind: "SIX" | "FOUR" | "WICKET";
    headline: string;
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
      setCelebration({ id: latestBall.id, kind: "WICKET", headline: "WICKET!", detail: `${batterName} OUT!` });
    } else if (latestBall.is_six) {
      setCelebration({ id: latestBall.id, kind: "SIX", headline: "MAXIMUM!", detail: `${batterName} • 6 RUNS!` });
    } else if (latestBall.is_four) {
      setCelebration({ id: latestBall.id, kind: "FOUR", headline: "WHAT A BOUNDARY!", detail: `${batterName} • 4 RUNS!` });
    } else {
      return;
    }
    const timer = setTimeout(() => setCelebration(null), 2000);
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

  const chaseEq =
    activeInnings?.target_runs && featuredMatch
      ? computeRequiredRate(
          activeInnings.target_runs,
          activeInnings.total_runs,
          activeInnings.legal_balls,
          featuredMatch.overs_limit
        )
      : null;
  const hasChaseOrResultBanner = Boolean(
    featuredMatch?.result_summary || (activeInnings?.target_runs && chaseEq)
  );

  return (
    <div
      ref={containerRef}
      className="relative w-full h-full overflow-hidden bg-white select-none text-slate-950"
    >
      <div
        className="absolute flex flex-col justify-between bg-white border-2 border-slate-300 overflow-hidden"
        style={{
          width: virtualW,
          height: virtualH,
          left: viewport.left,
          top: viewport.top,
          transform: `scale(${viewport.scale})`,
          transformOrigin: "top left",
          padding: "12px 16px",
        }}
      >
        {/* Top Stadium Header */}
        <header className="flex items-center justify-between gap-3 border-b-2 border-slate-200 pb-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-red-600 text-white text-sm font-extrabold tracking-wider shrink-0 shadow-sm">
              <Radio size={14} className="animate-pulse" /> LIVE
            </span>
            <span className="font-display text-3xl tracking-wider text-slate-950 truncate leading-none">
              TCL ALIRAJPUR
            </span>
            {featuredMatch && (
              <span className="text-sm font-mono font-extrabold text-amber-300 bg-slate-900 px-3 py-1 rounded-md shrink-0">
                MATCH #{featuredMatch.match_number} • {featuredMatch.stage}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {showSponsor && (sponsorName || sponsorLogo) && (
              <div className="flex items-center gap-2 px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-300">
                {sponsorLogo && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={sponsorLogo}
                    alt={sponsorName ?? "Sponsor"}
                    className="h-6 w-auto object-contain rounded"
                  />
                )}
                <div className="text-right leading-tight">
                  {sponsorName && (
                    <p className="font-display text-sm text-slate-950 tracking-wider">
                      {sponsorName}
                    </p>
                  )}
                  {sponsorTagline && (
                    <p className="text-[9px] text-slate-600 font-semibold">{sponsorTagline}</p>
                  )}
                </div>
              </div>
            )}
          </div>
        </header>

        {/* Non-blocking 2-Second Animated Bottom Celebration Banner */}
        {celebration && (
          <div
            key={celebration.id}
            className="absolute inset-x-4 bottom-2 z-30 flex justify-center pointer-events-none animate-stinger-2s"
          >
            <div
              className={clsx(
                "w-full px-5 py-2.5 rounded-xl border-2 shadow-2xl flex items-center justify-center gap-3.5 text-white",
                celebration.kind === "WICKET"
                  ? "bg-gradient-to-r from-red-800 via-red-700 to-rose-800 border-red-950"
                  : celebration.kind === "SIX"
                    ? "bg-gradient-to-r from-purple-900 via-fuchsia-800 to-amber-700 border-purple-950"
                    : "bg-gradient-to-r from-sky-800 via-sky-700 to-cyan-700 border-sky-950"
              )}
            >
              <span
                className={clsx(
                  "px-3.5 py-0.5 rounded-lg font-display text-2xl tracking-wider shrink-0",
                  celebration.kind === "WICKET"
                    ? "bg-red-950 text-white"
                    : celebration.kind === "SIX"
                      ? "bg-amber-400 text-slate-950"
                      : "bg-white text-sky-900"
                )}
              >
                {celebration.headline}
              </span>
              <span className="font-display text-2xl tracking-wider uppercase text-white truncate">
                {celebration.detail}
              </span>
            </div>
          </div>
        )}

        {/* Main Screen Content */}
        <div className="flex-1 min-h-0 py-3 flex flex-col justify-between gap-3">
          {groundMode === "points_table" ? (
            <div className="flex-1 rounded-2xl border-2 border-slate-300 bg-slate-50 p-4 flex flex-col justify-between overflow-hidden">
              <div className="flex items-center justify-between border-b-2 border-slate-200 pb-2 mb-2">
                <h2 className="font-display text-2xl tracking-wider text-slate-950 flex items-center gap-2">
                  <Trophy size={20} className="text-amber-600" /> TOURNAMENT POINTS TABLE &amp; NRR
                </h2>
                <span className="px-2.5 py-0.5 rounded bg-amber-300 text-slate-950 font-mono text-[11px] font-extrabold">
                  WIN = 2 PTS
                </span>
              </div>
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b-2 border-slate-300 text-[11px] uppercase font-extrabold text-slate-600">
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
                    <tr key={r.team.id} className="border-b border-slate-200 last:border-b-0">
                      <td className="py-1.5 font-mono font-bold text-slate-700">{i + 1}</td>
                      <td className="py-1.5 font-extrabold text-slate-950">{r.team.name}</td>
                      <td className="py-1.5 text-right font-mono font-semibold text-slate-800">{r.played}</td>
                      <td className="py-1.5 text-right font-mono font-bold text-emerald-700">{r.won}</td>
                      <td className="py-1.5 text-right font-mono font-bold text-red-600">{r.lost}</td>
                      <td
                        className={clsx(
                          "py-1.5 text-right font-mono font-bold",
                          r.nrr >= 0 ? "text-emerald-700" : "text-red-600"
                        )}
                      >
                        {r.nrr >= 0 ? "+" : ""}
                        {r.nrr.toFixed(3)}
                      </td>
                      <td className="py-1.5 text-right font-mono font-extrabold text-slate-950">
                        <span className="px-2 py-0.5 rounded bg-amber-300">{r.points}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : groundMode === "full_batting" && activeInnings ? (
            <div className="flex-1 rounded-2xl border-2 border-slate-300 bg-slate-50 p-4 flex flex-col justify-between overflow-hidden">
              <div className="flex items-center justify-between border-b-2 border-slate-200 pb-2 gap-2">
                <div>
                  <span className="px-2 py-0.5 rounded bg-amber-300 text-slate-950 text-[10px] font-mono font-extrabold uppercase">
                    {batTeam?.name ?? "BATTING"} • BATTING SCORECARD
                  </span>
                  <p className="font-mono text-2xl font-extrabold text-slate-950 mt-1">
                    {activeInnings.total_runs}/{activeInnings.wickets}{" "}
                    <span className="text-sm font-bold text-slate-600">
                      ({formatOvers(activeInnings.legal_balls)}/{featuredMatch?.overs_limit ?? 6} ov)
                    </span>
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {activeInnings.target_runs && chaseEq && (
                    <span className="px-3 py-1 rounded bg-slate-950 text-amber-300 font-mono text-xs font-extrabold">
                      TARGET {activeInnings.target_runs} • NEED {chaseEq.runsNeeded} ({chaseEq.ballsRemaining}b)
                    </span>
                  )}
                  <span className="px-2.5 py-1 rounded bg-slate-900 text-white font-mono text-xs font-bold">
                    CRR {computeRunRate(activeInnings.total_runs, activeInnings.legal_balls)}
                  </span>
                </div>
              </div>
              <table className="w-full text-sm my-auto">
                <thead>
                  <tr className="border-b-2 border-slate-300 text-[11px] uppercase font-extrabold text-slate-600">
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
                    <tr key={b.playerId} className="border-b border-slate-200 last:border-b-0">
                      <td className="py-1.5 font-extrabold text-slate-950">
                        {b.name}
                        {activeInnings.striker_player_id === b.playerId && (
                          <span className="text-amber-700 ml-1">*</span>
                        )}
                      </td>
                      <td className="py-1.5 text-xs font-medium text-slate-600">{b.dismissalText}</td>
                      <td className="py-1.5 text-right font-mono font-extrabold text-slate-950">
                        <span className="px-1.5 py-0.5 rounded bg-amber-200">{b.runs}</span>
                      </td>
                      <td className="py-1.5 text-right font-mono font-semibold text-slate-800">{b.balls}</td>
                      <td className="py-1.5 text-right font-mono text-slate-700">{b.fours}</td>
                      <td className="py-1.5 text-right font-mono text-slate-700">{b.sixes}</td>
                      <td className="py-1.5 text-right font-mono font-semibold text-slate-700">{b.strikeRate}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : groundMode === "full_bowling" && activeInnings ? (
            <div className="flex-1 rounded-2xl border-2 border-slate-300 bg-slate-50 p-4 flex flex-col justify-between overflow-hidden">
              <div className="flex items-center justify-between border-b-2 border-slate-200 pb-2 gap-2">
                <div>
                  <span className="px-2 py-0.5 rounded bg-emerald-700 text-white text-[10px] font-mono font-extrabold uppercase">
                    {bowlTeam?.name ?? "BOWLING"} • BOWLING FIGURES
                  </span>
                  <p className="font-mono text-2xl font-extrabold text-slate-950 mt-1">
                    {activeInnings.wickets} WICKETS • {formatOvers(activeInnings.legal_balls)} OV
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {activeInnings.target_runs && chaseEq && (
                    <span className="px-3 py-1 rounded bg-slate-950 text-amber-300 font-mono text-xs font-extrabold">
                      TARGET {activeInnings.target_runs} • NEED {chaseEq.runsNeeded} ({chaseEq.ballsRemaining}b)
                    </span>
                  )}
                  <span className="px-2.5 py-1 rounded bg-slate-900 text-white font-mono text-xs font-bold">
                    vs {batTeam?.name ?? "Batting"} ({activeInnings.total_runs} runs)
                  </span>
                </div>
              </div>
              <table className="w-full text-sm my-auto">
                <thead>
                  <tr className="border-b-2 border-slate-300 text-[11px] uppercase font-extrabold text-slate-600">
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
                    <tr key={bw.playerId} className="border-b border-slate-200 last:border-b-0">
                      <td className="py-2 font-extrabold text-slate-950">{bw.name}</td>
                      <td className="py-2 text-right font-mono font-semibold text-slate-800">{bw.oversDisplay}</td>
                      <td className="py-2 text-right font-mono text-slate-700">{bw.maidens}</td>
                      <td className="py-2 text-right font-mono font-semibold text-slate-800">{bw.runsConceded}</td>
                      <td className="py-2 text-right font-mono font-extrabold text-emerald-800">
                        <span className="px-1.5 py-0.5 rounded bg-emerald-200">{bw.wickets}</span>
                      </td>
                      <td className="py-2 text-right font-mono font-bold text-slate-900">{bw.economy}</td>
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
                    className="rounded-2xl border-2 border-slate-300 bg-slate-50 p-4 flex flex-col justify-between"
                  >
                    <div className="flex items-center justify-between border-b-2 border-slate-200 pb-2.5">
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
                          <p className="text-[10px] font-mono font-bold uppercase text-slate-500">
                            {idx === 0 ? "1st Innings" : "2nd Innings"}
                          </p>
                          <p className="font-display text-2xl text-slate-950 tracking-wider truncate">
                            {t?.name ?? "Team"}
                          </p>
                        </div>
                      </div>
                      {inn ? (
                        <div className="text-right">
                          <p className="px-2.5 py-0.5 rounded-lg bg-amber-300 font-mono text-2xl font-extrabold text-slate-950 leading-none">
                            {inn.total_runs}/{inn.wickets}
                          </p>
                          <p className="font-mono text-[11px] font-bold text-slate-600 mt-1">
                            ({formatOvers(inn.legal_balls)}/{featuredMatch.overs_limit} ov)
                          </p>
                        </div>
                      ) : (
                        <span className="text-xs font-mono font-bold text-slate-500">Yet to bat</span>
                      )}
                    </div>

                    {inn && (
                      <div className="space-y-3 my-auto pt-2 text-xs">
                        <div className="space-y-1">
                          <p className="text-[10px] font-extrabold uppercase text-amber-800">Top Batters</p>
                          {bCard.map((b) => (
                            <div key={b.playerId} className="flex justify-between font-semibold text-slate-900">
                              <span className="truncate">{b.name}</span>
                              <span className="font-mono font-extrabold text-slate-950 bg-amber-200 px-1.5 rounded">
                                {b.runs}({b.balls})
                              </span>
                            </div>
                          ))}
                        </div>
                        <div className="space-y-1 border-t border-slate-200 pt-2">
                          <p className="text-[10px] font-extrabold uppercase text-emerald-800">
                            Top Bowlers
                          </p>
                          {bwCard.map((bw) => (
                            <div key={bw.playerId} className="flex justify-between font-semibold text-slate-900">
                              <span className="truncate">{bw.name}</span>
                              <span className="font-mono font-extrabold text-emerald-950 bg-emerald-200 px-1.5 rounded">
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
            /* Default: 'stadium_scorecard' — White daylight ground scoreboard maximizing every pixel */
            <>
              {/* Both Teams Header Cards */}
              <div className="grid grid-cols-11 gap-2 items-stretch shrink-0">
                <div className="col-span-5 rounded-xl border-2 border-amber-500 bg-amber-50 px-3.5 py-2 flex items-center justify-between gap-2 shadow-sm">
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
                      <span className="inline-block px-2 py-0.5 rounded bg-amber-400 text-slate-950 text-[11px] font-mono font-extrabold uppercase tracking-wider">
                        BATTING • {activeInnings.innings_number === 2 ? "2ND INN" : "1ST INN"}
                      </span>
                      <p className="font-display text-3xl tracking-wider text-slate-950 truncate leading-none mt-1">
                        {batTeam?.name ?? "BATTING TEAM"}
                      </p>
                    </div>
                  </div>
                  <span className="px-3 py-1 rounded-lg bg-slate-950 text-amber-300 font-mono text-2xl font-extrabold shrink-0">
                    {activeInnings.total_runs}/{activeInnings.wickets}
                  </span>
                </div>

                <div className="col-span-1 flex items-center justify-center">
                  <span className="font-display text-2xl tracking-widest text-slate-500">VS</span>
                </div>

                <div className="col-span-5 rounded-xl border-2 border-slate-300 bg-slate-50 px-3.5 py-2 flex items-center justify-between gap-2 shadow-sm">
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
                      <span className="inline-block px-2 py-0.5 rounded bg-emerald-700 text-white text-[11px] font-mono font-extrabold uppercase tracking-wider">
                        BOWLING
                      </span>
                      <p className="font-display text-3xl tracking-wider text-slate-950 truncate leading-none mt-1">
                        {bowlTeam?.name ?? "BOWLING TEAM"}
                      </p>
                    </div>
                  </div>
                  {activeInnings.innings_number === 2 && inn1 ? (
                    <div className="text-right shrink-0">
                      <p className="px-2.5 py-1 rounded-lg bg-slate-200 font-mono text-xl font-extrabold text-slate-950 leading-none">
                        {inn1.total_runs}/{inn1.wickets}
                      </p>
                      <p className="font-mono text-xs font-bold text-slate-600 mt-1">
                        ({formatOvers(inn1.legal_balls)} ov)
                      </p>
                    </div>
                  ) : (
                    <span className="px-2.5 py-1 rounded bg-slate-200 text-slate-800 text-xs font-mono font-bold uppercase shrink-0">
                      Yet to bat
                    </span>
                  )}
                </div>
              </div>

              {/* Giant Centerpiece Score & Overs Display (fills vertical middle completely) */}
              <div className="flex-1 min-h-0 rounded-2xl border-2 border-slate-900 bg-white px-5 py-3 flex flex-col justify-between gap-2 shadow-md">
                <div className="flex-1 min-h-0 flex items-center justify-between gap-4">
                  <div className="flex flex-col justify-center min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="inline-block px-3.5 py-1 rounded-md bg-slate-950 text-amber-300 text-sm font-mono font-extrabold uppercase tracking-[0.16em]">
                        {batTeam?.name ?? "SCORE"} • LIVE SCORE
                      </span>
                      {activeInnings.is_free_hit && (
                        <span className="inline-block px-3.5 py-1 rounded-md bg-amber-400 border-2 border-slate-950 text-slate-950 text-sm font-mono font-extrabold uppercase tracking-wider animate-pulse">
                          ★ FREE HIT
                        </span>
                      )}
                    </div>
                    <div className="mt-2.5 flex items-baseline gap-2.5">
                      <span
                        className="px-6 py-1 rounded-2xl bg-amber-300 border-2 border-amber-500 font-mono font-extrabold text-slate-950 leading-none tracking-tight shadow-sm"
                        style={{ fontSize: hasChaseOrResultBanner ? "116px" : "148px" }}
                      >
                        {activeInnings.total_runs}
                      </span>
                      <span
                        className="font-mono font-extrabold text-red-600 leading-none"
                        style={{ fontSize: hasChaseOrResultBanner ? "96px" : "124px" }}
                      >
                        /{activeInnings.wickets}
                      </span>
                    </div>
                  </div>

                  <div className="text-right space-y-2.5 shrink-0 flex flex-col justify-center">
                    <div className="rounded-2xl bg-slate-950 px-5 py-3 text-white shadow-sm">
                      <p className="text-xs font-mono font-bold uppercase tracking-widest text-amber-300">
                        OVERS
                      </p>
                      <p className="font-mono text-5xl font-extrabold text-white leading-none mt-1">
                        {formatOvers(activeInnings.legal_balls)}
                        <span className="text-2xl text-slate-300 font-bold">
                          /{featuredMatch.overs_limit}
                        </span>
                      </p>
                    </div>
                    <div className="flex items-center justify-end gap-2">
                      <div className="rounded-xl bg-emerald-700 px-4 py-2 text-white shadow-sm">
                        <span className="text-xs font-mono font-bold text-emerald-100 mr-1.5">
                          CRR
                        </span>
                        <span className="font-mono text-2xl font-extrabold text-white">
                          {computeRunRate(activeInnings.total_runs, activeInnings.legal_balls)}
                        </span>
                      </div>
                      <div className="rounded-xl bg-slate-200 border-2 border-slate-400 px-4 py-2 text-slate-950">
                        <span className="text-xs font-mono font-bold text-slate-700 mr-1.5">
                          EXT
                        </span>
                        <span className="font-mono text-2xl font-extrabold text-slate-950">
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

                {/* High-Visibility Target / Result Command Strip on White Canvas */}
                {featuredMatch.result_summary ? (
                  <div className="rounded-xl bg-emerald-700 px-5 py-2.5 flex items-center justify-center gap-2.5 text-white font-display text-3xl tracking-wider shadow-sm shrink-0">
                    <Trophy size={24} className="text-amber-300 shrink-0" /> {featuredMatch.result_summary}
                  </div>
                ) : activeInnings.target_runs && chaseEq ? (
                  <div className="rounded-xl bg-slate-950 border-2 border-amber-400 px-4 py-2.5 flex items-center justify-between gap-3 text-white shadow-md shrink-0">
                    <div className="flex items-center gap-2.5 shrink-0">
                      <span className="px-3 py-1 rounded-md bg-amber-400 text-slate-950 font-mono text-sm font-extrabold uppercase tracking-wider">
                        TARGET
                      </span>
                      <span className="font-mono font-extrabold text-4xl text-amber-300 leading-none">
                        {activeInnings.target_runs}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 min-w-0 justify-center">
                      <span className="font-display text-3xl tracking-wider text-white uppercase truncate">
                        NEED{" "}
                        <span className="px-2.5 py-0.5 rounded-md bg-red-600 text-white font-mono">
                          {chaseEq.runsNeeded}
                        </span>{" "}
                        RUNS IN{" "}
                        <span className="px-2.5 py-0.5 rounded-md bg-sky-400 text-slate-950 font-mono">
                          {chaseEq.ballsRemaining}
                        </span>{" "}
                        BALLS
                      </span>
                    </div>

                    <span
                      className={clsx(
                        "px-3.5 py-1 rounded-md font-mono text-base font-extrabold shrink-0",
                        Number(chaseEq.requiredRate) > 12
                          ? "bg-red-600 text-white"
                          : "bg-emerald-500 text-slate-950"
                      )}
                    >
                      RRR {chaseEq.requiredRate}
                    </span>
                  </div>
                ) : null}

                {/* This Over Bar */}
                <div className="rounded-xl bg-slate-100 border border-slate-300 px-4 py-2 flex items-center justify-between text-sm font-mono shrink-0">
                  <div className="flex items-center gap-2.5 overflow-hidden">
                    <span className="text-slate-950 font-extrabold shrink-0">
                      THIS OVER (OV {thisOver.overNumber + 1}):
                    </span>
                    <div className="flex items-center gap-1.5">
                      {thisOver.balls.length === 0 ? (
                        <span className="text-slate-500 font-semibold">Waiting for ball...</span>
                      ) : (
                        thisOver.balls.map((b) => (
                          <span
                            key={b.id}
                            className={clsx(
                              "min-w-[34px] h-8 px-2 inline-flex items-center justify-center rounded-md font-mono text-base font-extrabold shadow-sm",
                              getGroundBallBadgeClass(b)
                            )}
                          >
                            {formatBallBadge(b)}
                          </span>
                        ))
                      )}
                    </div>
                  </div>
                  <span className="px-3 py-1 rounded-md bg-slate-900 text-white text-xs font-extrabold shrink-0">
                    {featuredMatch.overs_limit} OVERS MATCH
                  </span>
                </div>
              </div>

              {/* Readable Non-Truncated Players & Bowler Strip */}
              <div className="grid grid-cols-12 gap-2 items-center shrink-0">
                <div className="col-span-4 rounded-xl border border-amber-400 bg-amber-200 px-3 py-2 font-mono text-sm font-extrabold text-slate-950 flex items-center justify-between gap-2 min-w-0">
                  <span className="truncate">▶ {striker?.name ?? "—"}</span>
                  <span className="shrink-0">
                    {striker ? `${striker.runs}(${striker.balls})*` : "0(0)"}
                  </span>
                </div>
                <div className="col-span-4 rounded-xl border border-slate-300 bg-slate-100 px-3 py-2 font-mono text-sm font-bold text-slate-900 flex items-center justify-between gap-2 min-w-0">
                  <span className="truncate">{nonStriker?.name ?? "—"}</span>
                  <span className="shrink-0">
                    {nonStriker ? `${nonStriker.runs}(${nonStriker.balls})` : "0(0)"}
                  </span>
                </div>
                <div className="col-span-4 rounded-xl border border-emerald-400 bg-emerald-100 px-3 py-2 font-mono text-sm font-extrabold text-emerald-950 flex items-center justify-between gap-2 min-w-0">
                  <span className="truncate">{bowler?.name ?? "—"}</span>
                  <span className="shrink-0">
                    {bowler
                      ? `${bowler.oversDisplay}-${bowler.runsConceded}-${bowler.wickets}`
                      : "0.0-0-0"}
                  </span>
                </div>
              </div>
            </>
          ) : (
            <div className="flex-1 rounded-2xl border-2 border-slate-300 bg-slate-50 flex flex-col items-center justify-center text-center p-6">
              <h2 className="font-display text-4xl tracking-wider text-slate-950">
                TCL ALIRAJPUR GROUND DISPLAY
              </h2>
              <p className="text-slate-700 font-semibold text-sm mt-2">
                {featuredMatch
                  ? `${teamA?.name ?? "Team A"} vs ${teamB?.name ?? "Team B"} • Match starting soon`
                  : "Start or select a featured match in Scoring Admin."}
              </p>
            </div>
          )}
        </div>

        {/* Bottom Ticker + Last Ball Shot Zone */}
        <footer className="border-t-2 border-slate-200 pt-1.5 flex items-center justify-between gap-2 text-xs font-mono shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <span className="px-2.5 py-0.5 rounded bg-amber-200 text-slate-950 font-extrabold truncate">
              {tickerText?.trim() || "TCL ALIRAJPUR • LIVE GROUND SCOREBOARD"}
            </span>
            {latestBall?.shot_zone && (
              <span className="px-2.5 py-0.5 rounded bg-emerald-700 text-white font-extrabold shrink-0">
                LAST BALL: {latestBall.over_number}.{latestBall.ball_in_over}{" "}
                {formatBallBadge(latestBall)} • {latestBall.shot_zone}
              </span>
            )}
          </div>
          <span className="text-slate-700 font-extrabold shrink-0">
            {safeW}×{safeH}
          </span>
        </footer>
      </div>
    </div>
  );
}
