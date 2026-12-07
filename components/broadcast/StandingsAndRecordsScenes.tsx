"use client";

import clsx from "clsx";
import { Award, CalendarDays, Flame, History, Medal, Star, Trophy } from "lucide-react";
import { PlayerPhoto, TeamLogo } from "@/components/AvatarMedia";
import {
  computeBattingCard,
  computeBowlingCard,
  computeHistoricalPlayerStats,
  computePointsTable,
  computeRequiredRate,
  computeTournamentLeaders,
  computeTournamentMvp,
  computeTournamentRecords,
  formatOvers,
} from "@/lib/cricketScoring";
import { INNER_TILE_BG, PANEL_BG } from "@/components/broadcast/broadcastConstants";
import type { BallEvent, CricketMatch, MatchInnings, Player, Team } from "@/types";

interface CommonSceneProps {
  matches: CricketMatch[];
  innings: MatchInnings[];
  balls: BallEvent[];
  teams: Team[];
  allPlayers: Player[];
  hasTicker: boolean;
}

export function PointsTableScene({
  matches,
  innings,
  teams,
  allPlayers,
  hasTicker,
}: Omit<CommonSceneProps, "balls">) {
  const rows = computePointsTable(matches, innings, teams, allPlayers);
  const bottomPx = hasTicker ? 84 : 32;

  return (
    <div
      className="absolute left-16 right-16 top-28 rounded-3xl border border-gold/55 p-7 shadow-2xl flex flex-col justify-between overflow-hidden"
      style={{ bottom: bottomPx, backgroundColor: PANEL_BG }}
    >
      <div>
        <div className="flex items-center justify-between border-b border-border/70 pb-4 mb-4">
          <div className="flex items-center gap-3">
            <Trophy size={28} className="text-gold" />
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.25em] text-gold">
                TCL ALIRAJPUR • TOURNAMENT STANDINGS
              </p>
              <h2 className="font-display text-4xl tracking-wider text-white">
                POINTS TABLE &amp; NET RUN RATE (NRR)
              </h2>
            </div>
          </div>
          <span className="px-4 py-1.5 rounded-full bg-gold/15 border border-gold/40 text-xs font-mono font-bold text-gold">
            WIN = 2 PTS • TIE/NR = 1 PT
          </span>
        </div>

        <div className="rounded-2xl border border-border/80 overflow-hidden" style={{ backgroundColor: INNER_TILE_BG }}>
          <table className="w-full text-base">
            <thead>
              <tr className="border-b border-border text-xs font-bold uppercase tracking-wider text-slate-300 bg-slate-950/60">
                <th className="py-3.5 px-5 text-left">#</th>
                <th className="py-3.5 px-4 text-left">Team</th>
                <th className="py-3.5 px-4 text-right">P</th>
                <th className="py-3.5 px-4 text-right">W</th>
                <th className="py-3.5 px-4 text-right">L</th>
                <th className="py-3.5 px-4 text-right">T/NR</th>
                <th className="py-3.5 px-4 text-right">FOR</th>
                <th className="py-3.5 px-4 text-right">AGAINST</th>
                <th className="py-3.5 px-4 text-right">NRR</th>
                <th className="py-3.5 px-6 text-right">PTS</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, idx) => {
                const isQualifier = idx < 4;
                return (
                  <tr
                    key={row.team.id}
                    className={clsx(
                      "border-b border-border/35 last:border-b-0",
                      isQualifier ? "bg-gold/[0.03]" : ""
                    )}
                  >
                    <td className="py-3.5 px-5">
                      <span
                        className={clsx(
                          "w-7 h-7 rounded-lg inline-flex items-center justify-center font-mono text-sm font-extrabold",
                          idx === 0
                            ? "bg-gold text-slate-950"
                            : isQualifier
                              ? "bg-gold/20 text-gold border border-gold/40"
                              : "bg-slate-800 text-slate-300"
                        )}
                      >
                        {idx + 1}
                      </span>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-3">
                        <TeamLogo
                          src={row.team.logo_url}
                          name={row.team.name}
                          color={row.team.primary_color}
                          size="sm"
                        />
                        <span className="font-display text-2xl tracking-wider text-white">
                          {row.team.name}
                        </span>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono font-semibold text-slate-200">
                      {row.played}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono font-bold text-accent-green">
                      {row.won}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono font-bold text-red-400">
                      {row.lost}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono text-slate-300">
                      {row.tiedOrNr}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono text-xs text-slate-300">
                      {row.runsFor}/{row.oversFacedDecimal.toFixed(1)}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono text-xs text-slate-300">
                      {row.runsAgainst}/{row.oversBowledDecimal.toFixed(1)}
                    </td>
                    <td
                      className={clsx(
                        "py-3.5 px-4 text-right font-mono font-bold",
                        row.nrr >= 0 ? "text-accent-green" : "text-red-400"
                      )}
                    >
                      {row.nrr >= 0 ? "+" : ""}
                      {row.nrr.toFixed(3)}
                    </td>
                    <td className="py-3.5 px-6 text-right font-mono text-2xl font-extrabold text-gold">
                      {row.points}
                    </td>
                  </tr>
                );
              })}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={10} className="py-12 text-center text-slate-400 text-lg">
                    Points table populates automatically as matches are completed.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <p className="text-xs font-mono text-slate-400 text-right">
        NRR = (Runs Scored / Overs Faced) − (Runs Conceded / Overs Bowled) • All-out innings count full match overs
      </p>
    </div>
  );
}

export function LeaderboardsScene({
  matches,
  balls,
  teams,
  allPlayers,
  hasTicker,
}: Omit<CommonSceneProps, "innings">) {
  const { battingLeaders, bowlingLeaders } = computeTournamentLeaders(
    balls,
    allPlayers,
    teams
  );
  const mvpLeaders = computeTournamentMvp(balls, matches, allPlayers, teams);
  const bottomPx = hasTicker ? 84 : 32;

  return (
    <div
      className="absolute left-11 right-11 top-28 rounded-3xl border border-gold/55 p-6 shadow-2xl flex flex-col gap-4 overflow-hidden"
      style={{ bottom: bottomPx, backgroundColor: PANEL_BG }}
    >
      <div className="flex items-center justify-between border-b border-border/70 pb-3 shrink-0">
        <div className="flex items-center gap-3">
          <Award size={26} className="text-gold" />
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.24em] text-gold">
              TCL ALIRAJPUR • TOURNAMENT LEADERBOARDS
            </p>
            <h2 className="font-display text-4xl tracking-wider text-white">
              MOST RUNS • MOST WICKETS • MVP RACE
            </h2>
          </div>
        </div>
        <span className="text-[11px] font-mono text-slate-300 bg-slate-900/80 border border-border px-3 py-1.5 rounded-lg">
          MVP PTS: 1/Run · +1/4 · +2/6 · 20/Wkt · 10/Maiden · 1/Dot · 10/Catch · 25/MOM
        </span>
      </div>

      <div className="flex-1 min-h-0 grid grid-cols-3 gap-5">
        {/* Column 1: Most Runs */}
        <div
          className="rounded-2xl border border-gold/50 p-4 flex flex-col overflow-hidden"
          style={{ backgroundColor: INNER_TILE_BG }}
        >
          <div className="flex items-center justify-between border-b border-border/60 pb-2.5 mb-3">
            <span className="font-display text-2xl tracking-wider text-gold flex items-center gap-2">
              <Flame size={20} /> MOST RUNS
            </span>
            <span className="text-[10px] font-mono uppercase tracking-wider px-2 py-0.5 rounded bg-gold/20 text-gold font-bold">
              ORANGE CAP
            </span>
          </div>
          {battingLeaders.length === 0 ? (
            <div className="flex-1 flex items-center justify-center text-sm text-slate-400 text-center px-4">
              Live tournament run leaders appear once deliveries are bowled.
            </div>
          ) : (
            <div className="space-y-2.5">
              {battingLeaders.slice(0, 6).map((b, idx) => (
                <div
                  key={b.playerId}
                  className={clsx(
                    "rounded-xl border px-3 py-2.5 flex items-center justify-between gap-2.5",
                    idx === 0
                      ? "border-gold/70 bg-gold/10"
                      : "border-border/50 bg-slate-950/60"
                  )}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={clsx(
                        "w-6 h-6 rounded-md flex items-center justify-center font-mono text-xs font-extrabold shrink-0",
                        idx === 0 ? "bg-gold text-slate-950" : "bg-slate-800 text-slate-300"
                      )}
                    >
                      {idx + 1}
                    </span>
                    <PlayerPhoto
                      src={b.photoUrl}
                      alt={b.name}
                      className="w-11 h-11 rounded-lg border border-border shrink-0"
                      iconSize={18}
                    />
                    <div className="min-w-0">
                      <p className="font-bold text-white text-base truncate">{b.name}</p>
                      <p className="text-[11px] text-slate-300 truncate">
                        {b.teamName} • {b.innings} inn • HS {b.highest} • SR {b.strikeRate}
                      </p>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-mono text-2xl font-extrabold text-gold leading-none">
                      {b.runs}
                    </p>
                    <p className="font-mono text-[10px] text-slate-400 mt-1">
                      {b.fours}×4 · {b.sixes}×6
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Column 2: Most Wickets */}
        <div
          className="rounded-2xl border border-accent-green/50 p-4 flex flex-col overflow-hidden"
          style={{ backgroundColor: INNER_TILE_BG }}
        >
          <div className="flex items-center justify-between border-b border-border/60 pb-2.5 mb-3">
            <span className="font-display text-2xl tracking-wider text-accent-green flex items-center gap-2">
              <Medal size={20} /> MOST WICKETS
            </span>
            <span className="text-[10px] font-mono uppercase tracking-wider px-2 py-0.5 rounded bg-accent-green/20 text-accent-green font-bold">
              PURPLE CAP
            </span>
          </div>
          {bowlingLeaders.length === 0 ? (
            <div className="flex-1 flex items-center justify-center text-sm text-slate-400 text-center px-4">
              Live tournament wicket leaders appear once overs are bowled.
            </div>
          ) : (
            <div className="space-y-2.5">
              {bowlingLeaders.slice(0, 6).map((bw, idx) => (
                <div
                  key={bw.playerId}
                  className={clsx(
                    "rounded-xl border px-3 py-2.5 flex items-center justify-between gap-2.5",
                    idx === 0
                      ? "border-accent-green/70 bg-accent-green/10"
                      : "border-border/50 bg-slate-950/60"
                  )}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={clsx(
                        "w-6 h-6 rounded-md flex items-center justify-center font-mono text-xs font-extrabold shrink-0",
                        idx === 0 ? "bg-accent-green text-slate-950" : "bg-slate-800 text-slate-300"
                      )}
                    >
                      {idx + 1}
                    </span>
                    <PlayerPhoto
                      src={bw.photoUrl}
                      alt={bw.name}
                      className="w-11 h-11 rounded-lg border border-border shrink-0"
                      iconSize={18}
                    />
                    <div className="min-w-0">
                      <p className="font-bold text-white text-base truncate">{bw.name}</p>
                      <p className="text-[11px] text-slate-300 truncate">
                        {bw.teamName} • {bw.oversDisplay} ov • ECON {bw.economy}
                      </p>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-mono text-2xl font-extrabold text-accent-green leading-none">
                      {bw.wickets} W
                    </p>
                    <p className="font-mono text-[10px] text-slate-400 mt-1">
                      Best {bw.bestWickets}/{bw.bestRuns}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Column 3: Tournament MVP */}
        <div
          className="rounded-2xl border border-sky-400/50 p-4 flex flex-col overflow-hidden"
          style={{ backgroundColor: INNER_TILE_BG }}
        >
          <div className="flex items-center justify-between border-b border-border/60 pb-2.5 mb-3">
            <span className="font-display text-2xl tracking-wider text-sky-300 flex items-center gap-2">
              <Star size={20} /> MVP RACE
            </span>
            <span className="text-[10px] font-mono uppercase tracking-wider px-2 py-0.5 rounded bg-sky-400/20 text-sky-300 font-bold">
              PLAYER OF TOURNAMENT
            </span>
          </div>
          {mvpLeaders.length === 0 ? (
            <div className="flex-1 flex items-center justify-center text-sm text-slate-400 text-center px-4">
              MVP rankings calculate automatically from batting, bowling, fielding &amp; MOM awards.
            </div>
          ) : (
            <div className="space-y-2.5">
              {mvpLeaders.slice(0, 6).map((m, idx) => (
                <div
                  key={m.playerId}
                  className={clsx(
                    "rounded-xl border px-3 py-2.5 flex items-center justify-between gap-2.5",
                    idx === 0
                      ? "border-sky-400/70 bg-sky-400/10"
                      : "border-border/50 bg-slate-950/60"
                  )}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={clsx(
                        "w-6 h-6 rounded-md flex items-center justify-center font-mono text-xs font-extrabold shrink-0",
                        idx === 0 ? "bg-sky-400 text-slate-950" : "bg-slate-800 text-slate-300"
                      )}
                    >
                      {idx + 1}
                    </span>
                    <PlayerPhoto
                      src={m.photoUrl}
                      alt={m.name}
                      className="w-11 h-11 rounded-lg border border-border shrink-0"
                      iconSize={18}
                    />
                    <div className="min-w-0">
                      <p className="font-bold text-white text-base truncate">{m.name}</p>
                      <p className="text-[11px] text-slate-300 truncate">
                        {m.teamName} • {m.runs}R · {m.wickets}W · {m.fieldingActions} Fld
                      </p>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-mono text-2xl font-extrabold text-sky-300 leading-none">
                      {m.mvpPoints}
                    </p>
                    <p className="font-mono text-[10px] text-slate-400 mt-1">
                      PTS
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function PlayerRecordsScene({
  featuredMatch,
  activeInnings,
  innBalls,
  teams,
  allPlayers,
  hasTicker,
}: {
  featuredMatch: CricketMatch | null;
  activeInnings: MatchInnings | undefined;
  innBalls: BallEvent[];
  teams: Team[];
  allPlayers: Player[];
  hasTicker: boolean;
}) {
  const bottomPx = hasTicker ? 84 : 32;
  const historical = computeHistoricalPlayerStats(allPlayers, teams);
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

  const spotlightIds = [
    activeInnings?.striker_player_id,
    activeInnings?.non_striker_player_id,
    activeInnings?.current_bowler_id,
  ].filter((id): id is string => Boolean(id));

  // Fall back to top historical stars if match doesn't have 3 active players selected yet
  const fallbackIds = [
    historical.careerRunLeaders[0]?.playerId,
    historical.careerWicketLeaders[0]?.playerId,
    historical.careerHighScores[0]?.playerId,
  ].filter((id): id is string => Boolean(id));

  const chosenIds: string[] = [];
  for (const id of [...spotlightIds, ...fallbackIds]) {
    if (!chosenIds.includes(id) && chosenIds.length < 3) chosenIds.push(id);
  }

  return (
    <div
      className="absolute left-11 right-11 top-28 rounded-3xl border border-gold/55 p-6 shadow-2xl flex flex-col gap-4 overflow-hidden"
      style={{ bottom: bottomPx, backgroundColor: PANEL_BG }}
    >
      <div className="flex items-center justify-between border-b border-border/70 pb-3 shrink-0">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.24em] text-gold">
            TCL ALIRAJPUR • PLAYER PERFORMANCE &amp; HISTORICAL RECORDS
          </p>
          <h2 className="font-display text-4xl tracking-wider text-white">
            PLAYER SPOTLIGHT &amp; ALL-TIME CAREER RECORDS
          </h2>
        </div>
        {featuredMatch && (
          <span className="px-3.5 py-1.5 rounded-full bg-gold/15 border border-gold/40 text-xs font-mono font-bold text-gold">
            MATCH #{featuredMatch.match_number} SPOTLIGHT
          </span>
        )}
      </div>

      {/* Top Row: 3 Spotlight Player Cards */}
      <div className="grid grid-cols-3 gap-4 shrink-0">
        {chosenIds.map((pid, idx) => {
          const hist = historical.byPlayerId.get(pid);
          const liveBat = battingCard.find((b) => b.playerId === pid);
          const liveBowl = bowlingCard.find((bw) => bw.playerId === pid);
          const roleTag =
            activeInnings?.striker_player_id === pid
              ? "AT CREASE • STRIKER"
              : activeInnings?.non_striker_player_id === pid
                ? "AT CREASE • NON-STRIKER"
                : activeInnings?.current_bowler_id === pid
                  ? "CURRENT BOWLER"
                  : idx === 0
                    ? "CAREER RUN LEADER"
                    : idx === 1
                      ? "CAREER WICKET LEADER"
                      : "CAREER HIGH SCORE";

          return (
            <div
              key={pid}
              className="rounded-2xl border border-gold/40 p-4 space-y-3"
              style={{ backgroundColor: INNER_TILE_BG }}
            >
              <div className="flex items-center gap-3">
                <PlayerPhoto
                  src={hist?.photoUrl}
                  alt={hist?.name ?? "Player"}
                  className="w-16 h-16 rounded-xl border border-gold/40 shrink-0"
                  iconSize={26}
                />
                <div className="min-w-0 flex-1">
                  <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-gold">
                    {roleTag}
                  </span>
                  <h3 className="font-display text-2xl text-white tracking-wider truncate leading-tight">
                    {hist?.name ?? "Player"}
                  </h3>
                  <p className="text-xs text-slate-300 truncate">
                    {hist?.teamName ?? "TCL"} • {hist?.role ?? "Player"}
                  </p>
                </div>
              </div>

              {/* Live vs Career Strip */}
              {(liveBat || liveBowl) && (
                <div className="rounded-xl bg-gold/10 border border-gold/30 px-3 py-1.5 flex items-center justify-between text-xs">
                  <span className="font-bold text-gold uppercase">Live Match</span>
                  <span className="font-mono font-bold text-white">
                    {liveBat ? `${liveBat.runs}(${liveBat.balls}) • SR ${liveBat.strikeRate}` : ""}
                    {liveBat && liveBowl ? "  |  " : ""}
                    {liveBowl ? `${liveBowl.wickets}/${liveBowl.runsConceded} (${liveBowl.oversDisplay}ov)` : ""}
                  </span>
                </div>
              )}

              <div className="grid grid-cols-4 gap-2 text-center">
                {[
                  ["MAT", hist?.matches ? String(hist.matches) : "0"],
                  ["RUNS", hist?.runs ? String(hist.runs) : "0"],
                  ["HS", hist?.highestScore ? String(hist.highestScore) : "0"],
                  ["SR", hist?.strikeRate ? hist.strikeRate.toFixed(1) : "—"],
                  ["WKTS", hist?.wickets ? String(hist.wickets) : "0"],
                  ["BEST", hist?.bestBowling || "—"],
                  ["ECON", hist?.economy ? hist.economy.toFixed(2) : "—"],
                  ["CATCH", hist?.catches ? String(hist.catches) : "0"],
                ].map(([label, val]) => (
                  <div
                    key={label}
                    className="rounded-lg bg-slate-950/65 border border-border/50 py-1.5 px-1"
                  >
                    <p className="text-[9px] font-bold uppercase text-slate-400">{label}</p>
                    <p className="font-mono text-sm font-bold text-white">{val}</p>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>

      {/* Bottom Row: Career All-Time Leaderboards */}
      <div className="flex-1 min-h-0 grid grid-cols-3 gap-4">
        {/* Career Most Runs */}
        <div
          className="rounded-2xl border border-border/70 p-4 flex flex-col overflow-hidden"
          style={{ backgroundColor: INNER_TILE_BG }}
        >
          <p className="text-xs font-bold uppercase tracking-wider text-gold border-b border-border/60 pb-2 mb-2">
            Historical Most Runs
          </p>
          <div className="space-y-1.5">
            {historical.careerRunLeaders.slice(0, 5).map((r, i) => (
              <div key={r.playerId} className="flex items-center justify-between text-sm py-1 px-2 rounded-lg bg-slate-950/50">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-mono text-xs text-slate-400 w-4">{i + 1}</span>
                  <span className="font-semibold text-white truncate">{r.name}</span>
                </div>
                <span className="font-mono font-bold text-gold shrink-0">
                  {r.runs} <span className="text-[11px] text-slate-400">({r.matches}m)</span>
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Career Most Wickets */}
        <div
          className="rounded-2xl border border-border/70 p-4 flex flex-col overflow-hidden"
          style={{ backgroundColor: INNER_TILE_BG }}
        >
          <p className="text-xs font-bold uppercase tracking-wider text-accent-green border-b border-border/60 pb-2 mb-2">
            Historical Most Wickets
          </p>
          <div className="space-y-1.5">
            {historical.careerWicketLeaders.slice(0, 5).map((r, i) => (
              <div key={r.playerId} className="flex items-center justify-between text-sm py-1 px-2 rounded-lg bg-slate-950/50">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-mono text-xs text-slate-400 w-4">{i + 1}</span>
                  <span className="font-semibold text-white truncate">{r.name}</span>
                </div>
                <span className="font-mono font-bold text-accent-green shrink-0">
                  {r.wickets}W <span className="text-[11px] text-slate-400">(Best {r.bestBowling})</span>
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Career Highest Scores & Best Figures */}
        <div
          className="rounded-2xl border border-border/70 p-4 flex flex-col overflow-hidden"
          style={{ backgroundColor: INNER_TILE_BG }}
        >
          <p className="text-xs font-bold uppercase tracking-wider text-sky-300 border-b border-border/60 pb-2 mb-2">
            Highest Individual Scores &amp; Best Bowling
          </p>
          <div className="space-y-1.5">
            {historical.careerHighScores.slice(0, 3).map((r) => (
              <div key={`hs-${r.playerId}`} className="flex items-center justify-between text-sm py-1 px-2 rounded-lg bg-slate-950/50">
                <span className="font-semibold text-white truncate">HS: {r.name}</span>
                <span className="font-mono font-bold text-gold shrink-0">
                  {r.highestScore} <span className="text-[11px] text-slate-400">(SR {r.strikeRate.toFixed(0)})</span>
                </span>
              </div>
            ))}
            {historical.careerBestBowling.slice(0, 2).map((r) => (
              <div key={`bb-${r.playerId}`} className="flex items-center justify-between text-sm py-1 px-2 rounded-lg bg-slate-950/50">
                <span className="font-semibold text-white truncate">BB: {r.name}</span>
                <span className="font-mono font-bold text-accent-green shrink-0">
                  {r.bestBowling} <span className="text-[11px] text-slate-400">(E {r.economy.toFixed(1)})</span>
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export function MatchSummaryAndResultsScene({
  featuredMatch,
  matches,
  innings,
  balls,
  teams,
  allPlayers,
  hasTicker,
}: CommonSceneProps & { featuredMatch: CricketMatch | null }) {
  const teamMap = new Map(teams.map((t) => [t.id, t]));
  const bottomPx = hasTicker ? 84 : 32;
  const inn1 = featuredMatch
    ? innings.find((i) => i.match_id === featuredMatch.id && i.innings_number === 1)
    : undefined;
  const inn2 = featuredMatch
    ? innings.find((i) => i.match_id === featuredMatch.id && i.innings_number === 2)
    : undefined;
  const teamA = featuredMatch ? teamMap.get(featuredMatch.team_a_id) : undefined;
  const teamB = featuredMatch ? teamMap.get(featuredMatch.team_b_id) : undefined;

  const records = computeTournamentRecords(matches, innings, balls, teams, allPlayers);
  const historical = computeHistoricalPlayerStats(allPlayers, teams);
  const upcoming = matches.filter((m) => m.status === "scheduled").slice(0, 4);

  return (
    <div
      className="absolute left-11 right-11 top-28 rounded-3xl border border-gold/55 p-6 shadow-2xl flex flex-col gap-4 overflow-hidden"
      style={{ bottom: bottomPx, backgroundColor: PANEL_BG }}
    >
      {/* Top: Featured Match Summary */}
      {featuredMatch && (
        <div className="space-y-3 border-b border-border/70 pb-4 shrink-0">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.24em] text-gold">
                TCL ALIRAJPUR • MATCH #{featuredMatch.match_number} • {featuredMatch.stage}
              </p>
              <h2 className="font-display text-4xl tracking-wider text-white">
                {teamA?.name ?? "Team A"} VS {teamB?.name ?? "Team B"}
              </h2>
            </div>
            {featuredMatch.result_summary ? (
              <span className="px-4 py-1.5 rounded-xl bg-accent-green/20 border border-accent-green/50 text-accent-green font-display text-xl tracking-wider flex items-center gap-2">
                <Trophy size={18} /> {featuredMatch.result_summary}
              </span>
            ) : inn2 && !inn2.is_completed && inn2.target_runs ? (
              (() => {
                const eq = computeRequiredRate(
                  inn2.target_runs,
                  inn2.total_runs,
                  inn2.legal_balls,
                  featuredMatch.overs_limit
                );
                return (
                  <span className="px-4 py-1.5 rounded-xl bg-gold/15 border border-gold/50 text-gold font-display text-xl tracking-wider">
                    TARGET {inn2.target_runs} • NEED {eq.runsNeeded} OFF {eq.ballsRemaining}B (RRR {eq.requiredRate})
                  </span>
                );
              })()
            ) : (
              <span className="px-4 py-1.5 rounded-full bg-gold/15 border border-gold/45 text-gold font-display text-lg tracking-wider uppercase">
                {featuredMatch.status === "innings_break" ? "INNINGS BREAK" : featuredMatch.status}
              </span>
            )}
          </div>

          <div className="grid grid-cols-2 gap-4">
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
                  className="rounded-2xl border border-border p-4 space-y-2.5"
                  style={{ backgroundColor: INNER_TILE_BG }}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3 min-w-0">
                      {t && (
                        <TeamLogo
                          src={t.logo_url}
                          name={t.name}
                          color={t.primary_color}
                          size="md"
                        />
                      )}
                      <div className="min-w-0">
                        <p className="text-[11px] uppercase tracking-wider text-slate-300">
                          {idx === 0 ? "1st Innings" : "2nd Innings"}
                        </p>
                        <p className="font-display text-2xl text-white tracking-wider truncate">
                          {t?.name ?? "Team"}
                        </p>
                      </div>
                    </div>
                    {inn ? (
                      <div className="text-right shrink-0">
                        <p className="font-mono text-3xl font-extrabold text-gold leading-none">
                          {inn.total_runs}/{inn.wickets}
                        </p>
                        <p className="font-mono text-xs text-slate-300 mt-1">
                          ({formatOvers(inn.legal_balls)} / {featuredMatch.overs_limit} ov)
                        </p>
                      </div>
                    ) : (
                      <span className="text-sm text-slate-400 font-mono">Yet to bat</span>
                    )}
                  </div>

                  {inn && (
                    <div className="grid grid-cols-2 gap-3 pt-2 border-t border-border/60 text-xs">
                      <div className="space-y-1">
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
        </div>
      )}

      {/* Bottom Row: Completed Match Results / Fixtures + Tournament & Historical Records */}
      <div className="flex-1 min-h-0 grid grid-cols-2 gap-5">
        {/* Left: Match Results & Upcoming */}
        <div
          className="rounded-2xl border border-border/70 p-4 flex flex-col justify-between overflow-hidden"
          style={{ backgroundColor: INNER_TILE_BG }}
        >
          <div className="space-y-2.5">
            <p className="text-xs font-bold uppercase tracking-wider text-gold flex items-center gap-2 border-b border-border/60 pb-2">
              <CalendarDays size={15} /> MATCH RESULTS &amp; FIXTURES
            </p>
            {records.completedResults.length > 0 ? (
              <div className="space-y-2">
                {records.completedResults.slice(0, 4).map((res) => (
                  <div
                    key={res.match.id}
                    className="rounded-xl bg-slate-950/60 border border-border/50 px-3.5 py-2 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-mono text-[10px] text-slate-400">
                        MATCH #{res.match.match_number} • {res.match.stage}
                        {res.manOfTheMatchName ? ` • MOM: ${res.manOfTheMatchName}` : ""}
                      </p>
                      <p className="font-semibold text-white truncate">
                        {res.teamA?.name ?? "Team A"}{" "}
                        {res.inn1 ? `(${res.inn1.total_runs}/${res.inn1.wickets})` : ""} vs{" "}
                        {res.teamB?.name ?? "Team B"}{" "}
                        {res.inn2 ? `(${res.inn2.total_runs}/${res.inn2.wickets})` : ""}
                      </p>
                    </div>
                    <span className="font-bold text-accent-green text-right shrink-0 max-w-[230px] truncate">
                      {res.match.result_summary || "Completed"}
                    </span>
                  </div>
                ))}
              </div>
            ) : upcoming.length > 0 ? (
              <div className="grid grid-cols-2 gap-2.5">
                {upcoming.map((m) => (
                  <div
                    key={m.id}
                    className="rounded-xl bg-slate-950/60 border border-border/50 p-3 text-xs"
                  >
                    <p className="font-mono text-gold text-[10px]">
                      MATCH #{m.match_number} • {m.stage}
                    </p>
                    <p className="font-semibold text-white mt-0.5 truncate">
                      {teamMap.get(m.team_a_id)?.name ?? "Team A"} vs{" "}
                      {teamMap.get(m.team_b_id)?.name ?? "Team B"}
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-slate-400 py-4">
                Completed match results will appear here once matches finish.
              </p>
            )}
          </div>
        </div>

        {/* Right: Tournament & Historical Statistics */}
        <div
          className="rounded-2xl border border-border/70 p-4 flex flex-col justify-between overflow-hidden"
          style={{ backgroundColor: INNER_TILE_BG }}
        >
          <div className="space-y-3">
            <p className="text-xs font-bold uppercase tracking-wider text-sky-300 flex items-center gap-2 border-b border-border/60 pb-2">
              <History size={15} /> TOURNAMENT &amp; HISTORICAL STATISTICS
            </p>

            <div className="grid grid-cols-4 gap-2 text-center">
              {[
                ["MATCHES", `${records.totals.completedMatches}/${records.totals.totalMatches}`],
                ["TOURN. RUNS", String(records.totals.totalRuns)],
                ["WICKETS", String(records.totals.totalWickets)],
                ["4s / 6s", `${records.totals.totalFours} / ${records.totals.totalSixes}`],
              ].map(([label, val]) => (
                <div
                  key={label}
                  className="rounded-xl bg-slate-950/65 border border-border/50 py-2 px-2"
                >
                  <p className="text-[10px] font-bold uppercase text-slate-400">{label}</p>
                  <p className="font-mono text-lg font-extrabold text-gold">{val}</p>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl bg-slate-950/60 border border-border/50 p-3 space-y-1.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-gold">
                  This Season Records
                </p>
                <p className="text-slate-200 truncate">
                  High Team:{" "}
                  <strong className="text-white">
                    {records.highestTeamTotals[0]
                      ? `${records.highestTeamTotals[0].teamName} ${records.highestTeamTotals[0].runs}/${records.highestTeamTotals[0].wickets}`
                      : "—"}
                  </strong>
                </p>
                <p className="text-slate-200 truncate">
                  Top Knock:{" "}
                  <strong className="text-white">
                    {records.bestBattingInnings[0]
                      ? `${records.bestBattingInnings[0].playerName} ${records.bestBattingInnings[0].runs}(${records.bestBattingInnings[0].balls})`
                      : "—"}
                  </strong>
                </p>
                <p className="text-slate-200 truncate">
                  Best Spell:{" "}
                  <strong className="text-accent-green">
                    {records.bestBowlingInnings[0]
                      ? `${records.bestBowlingInnings[0].playerName} ${records.bestBowlingInnings[0].wickets}/${records.bestBowlingInnings[0].runsConceded}`
                      : "—"}
                  </strong>
                </p>
              </div>

              <div className="rounded-xl bg-slate-950/60 border border-border/50 p-3 space-y-1.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                  All-Time TCL Historical
                </p>
                <p className="text-slate-200 truncate">
                  Career Runs:{" "}
                  <strong className="text-gold">
                    {historical.careerRunLeaders[0]
                      ? `${historical.careerRunLeaders[0].name} (${historical.careerRunLeaders[0].runs})`
                      : "—"}
                  </strong>
                </p>
                <p className="text-slate-200 truncate">
                  Career Wkts:{" "}
                  <strong className="text-accent-green">
                    {historical.careerWicketLeaders[0]
                      ? `${historical.careerWicketLeaders[0].name} (${historical.careerWicketLeaders[0].wickets})`
                      : "—"}
                  </strong>
                </p>
                <p className="text-slate-200 truncate">
                  Best High Score:{" "}
                  <strong className="text-white">
                    {historical.careerHighScores[0]
                      ? `${historical.careerHighScores[0].name} (${historical.careerHighScores[0].highestScore})`
                      : "—"}
                  </strong>
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
