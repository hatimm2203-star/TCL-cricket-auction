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
import { getBallBadgeClass } from "@/components/broadcast/broadcastConstants";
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

  // Use a proportional density factor if user makes height compact
  const isCompactH = safeH < 520;

  return (
    <div
      ref={containerRef}
      className="relative w-full h-full overflow-hidden bg-black select-none text-white"
    >
      <div
        className="absolute flex flex-col justify-between bg-[#081020] border border-gold/30 overflow-hidden"
        style={{
          width: safeW,
          height: safeH,
          left: viewport.left,
          top: viewport.top,
          transform: `scale(${viewport.scale})`,
          transformOrigin: "top left",
          padding: isCompactH ? "12px 16px" : "18px 22px",
        }}
      >
        {/* Top Stadium Header */}
        <header className="flex items-center justify-between gap-3 border-b border-gold/30 pb-2.5 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-red-600 text-white text-xs font-bold tracking-wider shrink-0">
              <Radio size={12} className="animate-pulse" /> LIVE
            </span>
            <span className="font-display text-2xl tracking-wider text-gold truncate">
              TCL ALIRAJPUR
            </span>
            {featuredMatch && (
              <span className="text-xs font-mono text-slate-300 bg-slate-900/90 border border-border px-2.5 py-1 rounded-md shrink-0">
                MATCH #{featuredMatch.match_number} • {featuredMatch.stage}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {showSponsor && (sponsorName || sponsorLogo) && (
              <div className="flex items-center gap-2 px-2.5 py-1 rounded-lg bg-slate-900/90 border border-gold/35">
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
                    <p className="font-display text-sm text-gold tracking-wider">
                      {sponsorName}
                    </p>
                  )}
                  {sponsorTagline && (
                    <p className="text-[9px] text-slate-300">{sponsorTagline}</p>
                  )}
                </div>
              </div>
            )}
          </div>
        </header>

        {/* Celebration Overlay */}
        {celebration && (
          <div className="absolute inset-x-8 top-1/2 -translate-y-1/2 z-30 flex justify-center pointer-events-none">
            <div
              className={clsx(
                "px-8 py-5 rounded-2xl border-2 shadow-2xl flex items-center gap-4",
                celebration.kind === "WICKET"
                  ? "bg-red-950/95 border-red-400"
                  : celebration.kind === "SIX"
                    ? "bg-purple-950/95 border-purple-400"
                    : "bg-blue-950/95 border-sky-400"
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
              <span className="font-display text-3xl tracking-wider uppercase text-white">
                {celebration.detail}
              </span>
            </div>
          </div>
        )}

        {/* Main Screen Content */}
        <div className="flex-1 min-h-0 py-3 flex flex-col justify-between gap-3">
          {groundMode === "points_table" ? (
            <div className="flex-1 rounded-2xl border border-gold/40 bg-[#0d172c] p-4 flex flex-col justify-between overflow-hidden">
              <div className="flex items-center justify-between border-b border-border/60 pb-2 mb-2">
                <h2 className="font-display text-2xl tracking-wider text-gold flex items-center gap-2">
                  <Trophy size={20} /> TOURNAMENT POINTS TABLE &amp; NRR
                </h2>
                <span className="font-mono text-[11px] text-slate-300">WIN = 2 PTS</span>
              </div>
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-[11px] uppercase text-slate-400">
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
                    <tr key={r.team.id} className="border-b border-border/30 last:border-b-0">
                      <td className="py-1.5 font-mono text-slate-300">{i + 1}</td>
                      <td className="py-1.5 font-bold text-white">{r.team.name}</td>
                      <td className="py-1.5 text-right font-mono">{r.played}</td>
                      <td className="py-1.5 text-right font-mono text-accent-green">{r.won}</td>
                      <td className="py-1.5 text-right font-mono text-red-400">{r.lost}</td>
                      <td
                        className={clsx(
                          "py-1.5 text-right font-mono",
                          r.nrr >= 0 ? "text-accent-green" : "text-red-400"
                        )}
                      >
                        {r.nrr >= 0 ? "+" : ""}
                        {r.nrr.toFixed(3)}
                      </td>
                      <td className="py-1.5 text-right font-mono font-extrabold text-gold">
                        {r.points}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : groundMode === "full_batting" && activeInnings ? (
            <div className="flex-1 rounded-2xl border border-gold/40 bg-[#0d172c] p-4 flex flex-col justify-between overflow-hidden">
              <div className="flex items-center justify-between border-b border-border/60 pb-2">
                <div>
                  <p className="text-[10px] font-mono uppercase text-gold">
                    {batTeam?.name ?? "BATTING"} • BATTING SCORECARD
                  </p>
                  <p className="font-mono text-2xl font-extrabold text-white">
                    {activeInnings.total_runs}/{activeInnings.wickets}{" "}
                    <span className="text-sm font-normal text-slate-300">
                      ({formatOvers(activeInnings.legal_balls)}/{featuredMatch?.overs_limit ?? 6} ov)
                    </span>
                  </p>
                </div>
                <span className="font-mono text-xs text-slate-300">
                  CRR {computeRunRate(activeInnings.total_runs, activeInnings.legal_balls)}
                </span>
              </div>
              <table className="w-full text-sm my-auto">
                <thead>
                  <tr className="border-b border-border text-[11px] uppercase text-slate-400">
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
                    <tr key={b.playerId} className="border-b border-border/30 last:border-b-0">
                      <td className="py-1.5 font-semibold text-white">
                        {b.name}
                        {activeInnings.striker_player_id === b.playerId && (
                          <span className="text-gold ml-1">*</span>
                        )}
                      </td>
                      <td className="py-1.5 text-xs text-slate-300">{b.dismissalText}</td>
                      <td className="py-1.5 text-right font-mono font-bold text-gold">{b.runs}</td>
                      <td className="py-1.5 text-right font-mono">{b.balls}</td>
                      <td className="py-1.5 text-right font-mono">{b.fours}</td>
                      <td className="py-1.5 text-right font-mono">{b.sixes}</td>
                      <td className="py-1.5 text-right font-mono text-slate-300">{b.strikeRate}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : groundMode === "full_bowling" && activeInnings ? (
            <div className="flex-1 rounded-2xl border border-accent-green/40 bg-[#0d172c] p-4 flex flex-col justify-between overflow-hidden">
              <div className="flex items-center justify-between border-b border-border/60 pb-2">
                <div>
                  <p className="text-[10px] font-mono uppercase text-accent-green">
                    {bowlTeam?.name ?? "BOWLING"} • BOWLING FIGURES
                  </p>
                  <p className="font-mono text-2xl font-extrabold text-white">
                    {activeInnings.wickets} WICKETS • {formatOvers(activeInnings.legal_balls)} OV
                  </p>
                </div>
                <span className="font-mono text-xs text-slate-300">
                  vs {batTeam?.name ?? "Batting"} ({activeInnings.total_runs} runs)
                </span>
              </div>
              <table className="w-full text-sm my-auto">
                <thead>
                  <tr className="border-b border-border text-[11px] uppercase text-slate-400">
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
                    <tr key={bw.playerId} className="border-b border-border/30 last:border-b-0">
                      <td className="py-2 font-semibold text-white">{bw.name}</td>
                      <td className="py-2 text-right font-mono">{bw.oversDisplay}</td>
                      <td className="py-2 text-right font-mono">{bw.maidens}</td>
                      <td className="py-2 text-right font-mono">{bw.runsConceded}</td>
                      <td className="py-2 text-right font-mono font-bold text-accent-green">
                        {bw.wickets}
                      </td>
                      <td className="py-2 text-right font-mono text-gold">{bw.economy}</td>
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
                const innB = inn ? getThisOverBalls(balls.filter((b) => b.innings_id === inn.id), inn.legal_balls) : null;
                void innB;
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
                    className="rounded-2xl border border-gold/40 bg-[#0d172c] p-4 flex flex-col justify-between"
                  >
                    <div className="flex items-center justify-between border-b border-border/60 pb-2.5">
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
                          <p className="text-[10px] font-mono uppercase text-slate-400">
                            {idx === 0 ? "1st Innings" : "2nd Innings"}
                          </p>
                          <p className="font-display text-2xl text-white tracking-wider truncate">
                            {t?.name ?? "Team"}
                          </p>
                        </div>
                      </div>
                      {inn ? (
                        <div className="text-right">
                          <p className="font-mono text-3xl font-extrabold text-gold leading-none">
                            {inn.total_runs}/{inn.wickets}
                          </p>
                          <p className="font-mono text-[11px] text-slate-300 mt-1">
                            ({formatOvers(inn.legal_balls)}/{featuredMatch.overs_limit} ov)
                          </p>
                        </div>
                      ) : (
                        <span className="text-xs font-mono text-slate-400">Yet to bat</span>
                      )}
                    </div>

                    {inn && (
                      <div className="space-y-3 my-auto pt-2 text-xs">
                        <div className="space-y-1">
                          <p className="text-[10px] font-bold uppercase text-gold">Top Batters</p>
                          {bCard.map((b) => (
                            <div key={b.playerId} className="flex justify-between">
                              <span className="truncate text-white">{b.name}</span>
                              <span className="font-mono font-bold text-gold">
                                {b.runs}({b.balls})
                              </span>
                            </div>
                          ))}
                        </div>
                        <div className="space-y-1 border-t border-border/40 pt-2">
                          <p className="text-[10px] font-bold uppercase text-accent-green">
                            Top Bowlers
                          </p>
                          {bwCard.map((bw) => (
                            <div key={bw.playerId} className="flex justify-between">
                              <span className="truncate text-white">{bw.name}</span>
                              <span className="font-mono font-bold text-accent-green">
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
            /* Default: 'stadium_scorecard' — giant team & score display for ground LED */
            <>
              {/* Both Teams Header Cards */}
              <div className="grid grid-cols-11 gap-2.5 items-stretch shrink-0">
                <div className="col-span-5 rounded-xl border border-gold/65 bg-[#0f1c38] px-3.5 py-2.5 flex items-center justify-between gap-2.5">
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
                      <p className="text-[10px] font-mono font-bold uppercase tracking-wider text-gold">
                        BATTING • {activeInnings.innings_number === 2 ? "2ND INN" : "1ST INN"}
                      </p>
                      <p className="font-display text-2xl tracking-wider text-white truncate leading-tight">
                        {batTeam?.name ?? "BATTING TEAM"}
                      </p>
                    </div>
                  </div>
                  <span className="font-mono text-2xl font-extrabold text-gold shrink-0">
                    {activeInnings.total_runs}/{activeInnings.wickets}
                  </span>
                </div>

                <div className="col-span-1 flex items-center justify-center">
                  <span className="font-display text-xl tracking-widest text-slate-400">VS</span>
                </div>

                <div className="col-span-5 rounded-xl border border-border/80 bg-[#0d172c] px-3.5 py-2.5 flex items-center justify-between gap-2.5">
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
                      <p className="text-[10px] font-mono font-bold uppercase tracking-wider text-accent-green">
                        BOWLING
                      </p>
                      <p className="font-display text-2xl tracking-wider text-white truncate leading-tight">
                        {bowlTeam?.name ?? "BOWLING TEAM"}
                      </p>
                    </div>
                  </div>
                  {activeInnings.innings_number === 2 && inn1 ? (
                    <div className="text-right shrink-0">
                      <p className="font-mono text-xl font-extrabold text-slate-200 leading-none">
                        {inn1.total_runs}/{inn1.wickets}
                      </p>
                      <p className="font-mono text-[10px] text-slate-400 mt-0.5">
                        ({formatOvers(inn1.legal_balls)} ov)
                      </p>
                    </div>
                  ) : (
                    <span className="text-[11px] font-mono uppercase text-slate-400 shrink-0">
                      Yet to bat
                    </span>
                  )}
                </div>
              </div>

              {/* Giant Centerpiece Score & Overs Display */}
              <div className="flex-1 min-h-0 rounded-2xl border-2 border-gold/60 bg-gradient-to-br from-[#101e3c] via-[#0d172e] to-[#091124] px-6 py-4 flex flex-col justify-center gap-3 shadow-2xl">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <p className="text-xs font-mono font-bold uppercase tracking-[0.25em] text-gold">
                      {batTeam?.name ?? "SCORE"} • LIVE SCORE
                    </p>
                    <p
                      className="font-mono font-extrabold text-gold leading-none tracking-tight mt-1"
                      style={{ fontSize: isCompactH ? "64px" : "92px" }}
                    >
                      {activeInnings.total_runs}
                      <span className="text-white/80">/</span>
                      <span className="text-white">{activeInnings.wickets}</span>
                    </p>
                  </div>

                  <div className="text-right space-y-1.5 shrink-0">
                    <div className="rounded-xl bg-slate-950/70 border border-border/70 px-4 py-2">
                      <p className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
                        OVERS
                      </p>
                      <p className="font-mono text-3xl font-extrabold text-white leading-none mt-0.5">
                        {formatOvers(activeInnings.legal_balls)}
                        <span className="text-lg text-slate-400 font-normal">
                          /{featuredMatch.overs_limit}
                        </span>
                      </p>
                    </div>
                    <div className="flex items-center justify-end gap-2">
                      <div className="rounded-lg bg-slate-950/70 border border-border/70 px-3 py-1.5">
                        <span className="text-[10px] font-mono text-slate-400 mr-1.5">CRR</span>
                        <span className="font-mono text-lg font-extrabold text-accent-green">
                          {computeRunRate(activeInnings.total_runs, activeInnings.legal_balls)}
                        </span>
                      </div>
                      <div className="rounded-lg bg-slate-950/70 border border-border/70 px-3 py-1.5">
                        <span className="text-[10px] font-mono text-slate-400 mr-1.5">EXT</span>
                        <span className="font-mono text-lg font-bold text-slate-200">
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

                {/* Target / Result Banner when applicable */}
                {featuredMatch.result_summary ? (
                  <div className="rounded-xl bg-accent-green/15 border border-accent-green/50 px-4 py-2 flex items-center justify-center gap-2 text-accent-green font-display text-2xl tracking-wider">
                    <Trophy size={20} /> {featuredMatch.result_summary}
                  </div>
                ) : activeInnings.target_runs ? (
                  (() => {
                    const eq = computeRequiredRate(
                      activeInnings.target_runs,
                      activeInnings.total_runs,
                      activeInnings.legal_balls,
                      featuredMatch.overs_limit
                    );
                    return (
                      <div className="rounded-xl bg-gold/15 border border-gold/50 px-4 py-2 flex items-center justify-between text-gold font-mono">
                        <span className="text-base font-extrabold">
                          TARGET {activeInnings.target_runs} • NEED {eq.runsNeeded} RUNS OFF{" "}
                          {eq.ballsRemaining} BALLS
                        </span>
                        <span className="text-sm font-bold">RRR {eq.requiredRate}</span>
                      </div>
                    );
                  })()
                ) : null}

                {/* This Over Bar */}
                <div className="rounded-xl bg-slate-950/55 border border-border/60 px-4 py-2 flex items-center justify-between text-xs font-mono">
                  <div className="flex items-center gap-2 overflow-hidden">
                    <span className="text-gold font-bold shrink-0">
                      THIS OVER (OV {thisOver.overNumber + 1}):
                    </span>
                    <div className="flex items-center gap-1.5">
                      {thisOver.balls.length === 0 ? (
                        <span className="text-slate-400">Waiting for ball...</span>
                      ) : (
                        thisOver.balls.map((b) => (
                          <span
                            key={b.id}
                            className={clsx(
                              "min-w-[28px] h-6 px-1.5 inline-flex items-center justify-center rounded font-mono text-xs font-extrabold",
                              getBallBadgeClass(b)
                            )}
                          >
                            {formatBallBadge(b)}
                          </span>
                        ))
                      )}
                    </div>
                  </div>
                  <span className="text-slate-300 font-bold shrink-0">
                    {featuredMatch.overs_limit} OVERS MATCH
                  </span>
                </div>
              </div>

              {/* Compact Secondary Players & Last Ball Strip */}
              <div className="rounded-xl border border-border/70 bg-[#0d172c] px-4 py-2 flex items-center justify-between gap-3 text-xs shrink-0">
                <div className="flex items-center gap-3 min-w-0 font-mono text-slate-300 truncate">
                  <span className="truncate">
                    <strong className="text-gold">{striker?.name ?? "—"}</strong>{" "}
                    {striker ? `${striker.runs}(${striker.balls})*` : ""}
                    {nonStriker ? `  ·  ${nonStriker.name} ${nonStriker.runs}(${nonStriker.balls})` : ""}
                  </span>
                  <span className="text-slate-600">|</span>
                  <span className="truncate">
                    <strong className="text-accent-green">{bowler?.name ?? "—"}</strong>{" "}
                    {bowler ? `${bowler.oversDisplay}-${bowler.runsConceded}-${bowler.wickets}` : ""}
                  </span>
                </div>
                {latestBall?.shot_zone && (
                  <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 font-mono text-[10px] font-bold shrink-0">
                    {latestBall.over_number}.{latestBall.ball_in_over} {formatBallBadge(latestBall)} ·{" "}
                    {latestBall.shot_zone}
                  </span>
                )}
              </div>
            </>
          ) : (
            <div className="flex-1 rounded-2xl border border-gold/40 bg-[#0d172c] flex flex-col items-center justify-center text-center p-6">
              <h2 className="font-display text-4xl tracking-wider text-gold">
                TCL ALIRAJPUR GROUND DISPLAY
              </h2>
              <p className="text-slate-300 text-sm mt-2">
                {featuredMatch
                  ? `${teamA?.name ?? "Team A"} vs ${teamB?.name ?? "Team B"} • Match starting soon`
                  : "Start or select a featured match in Scoring Admin."}
              </p>
            </div>
          )}
        </div>

        {/* Bottom Ticker */}
        <footer className="border-t border-gold/30 pt-2 flex items-center justify-between text-[11px] font-mono text-gold shrink-0">
          <span className="truncate">
            {tickerText?.trim() || "TCL ALIRAJPUR • LIVE GROUND SCOREBOARD"}
          </span>
          <span className="text-slate-400 shrink-0 ml-3">
            {safeW}×{safeH}
          </span>
        </footer>
      </div>
    </div>
  );
}
