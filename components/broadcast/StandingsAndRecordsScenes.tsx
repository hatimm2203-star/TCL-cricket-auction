"use client";

import clsx from "clsx";
import { CalendarDays, Flame, History, Medal, Star, Trophy, UserCheck } from "lucide-react";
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
import { getKnockoutStageMeta } from "@/lib/knockoutStage";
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
      className="absolute inset-x-12 top-28 flex items-center justify-center"
      style={{ bottom: bottomPx }}
    >
      <div
        className="w-[1280px] max-h-full rounded-3xl border border-gold/55 p-6 shadow-2xl space-y-4 overflow-hidden"
        style={{ backgroundColor: PANEL_BG }}
      >
        <div className="flex items-center justify-between border-b border-border/70 pb-3.5">
          <div className="flex items-center gap-3">
            <Trophy size={26} className="text-gold" />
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

        <div
          className="rounded-2xl border border-border/80 overflow-hidden"
          style={{ backgroundColor: INNER_TILE_BG }}
        >
          <table className="w-full text-base">
            <thead>
              <tr className="border-b border-border text-xs font-bold uppercase tracking-wider text-slate-300 bg-slate-950/60">
                <th className="py-3 px-4 text-left">#</th>
                <th className="py-3 px-4 text-left">Team</th>
                <th className="py-3 px-3 text-right">P</th>
                <th className="py-3 px-3 text-right">W</th>
                <th className="py-3 px-3 text-right">L</th>
                <th className="py-3 px-3 text-right">T/NR</th>
                <th className="py-3 px-3 text-right">FOR</th>
                <th className="py-3 px-3 text-right">AGAINST</th>
                <th className="py-3 px-4 text-right">NRR</th>
                <th className="py-3 px-5 text-right">PTS</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, idx) => (
                <tr
                  key={row.team.id}
                  className={clsx(
                    "border-b border-border/35 last:border-b-0",
                    idx < 4 ? "bg-gold/[0.03]" : ""
                  )}
                >
                  <td className="py-3 px-4">
                    <span
                      className={clsx(
                        "w-7 h-7 rounded-lg inline-flex items-center justify-center font-mono text-sm font-extrabold",
                        idx === 0
                          ? "bg-gold text-slate-950"
                          : idx < 4
                            ? "bg-gold/20 text-gold border border-gold/40"
                            : "bg-slate-800 text-slate-300"
                      )}
                    >
                      {idx + 1}
                    </span>
                  </td>
                  <td className="py-3 px-4">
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
                  <td className="py-3 px-3 text-right font-mono text-slate-200">{row.played}</td>
                  <td className="py-3 px-3 text-right font-mono font-bold text-accent-green">
                    {row.won}
                  </td>
                  <td className="py-3 px-3 text-right font-mono font-bold text-red-400">
                    {row.lost}
                  </td>
                  <td className="py-3 px-3 text-right font-mono text-slate-300">
                    {row.tiedOrNr}
                  </td>
                  <td className="py-3 px-3 text-right font-mono text-xs text-slate-300">
                    {row.runsFor}/{row.oversFacedDecimal.toFixed(1)}
                  </td>
                  <td className="py-3 px-3 text-right font-mono text-xs text-slate-300">
                    {row.runsAgainst}/{row.oversBowledDecimal.toFixed(1)}
                  </td>
                  <td
                    className={clsx(
                      "py-3 px-4 text-right font-mono font-bold",
                      row.nrr >= 0 ? "text-accent-green" : "text-red-400"
                    )}
                  >
                    {row.nrr >= 0 ? "+" : ""}
                    {row.nrr.toFixed(3)}
                  </td>
                  <td className="py-3 px-5 text-right font-mono text-2xl font-extrabold text-gold">
                    {row.points}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <p className="text-xs font-mono text-slate-400 text-right">
          NRR = (Runs Scored / Overs Faced) − (Runs Conceded / Overs Bowled)
        </p>
      </div>
    </div>
  );
}

export function MostRunsScene({
  balls,
  teams,
  allPlayers,
  hasTicker,
}: Pick<CommonSceneProps, "balls" | "teams" | "allPlayers" | "hasTicker">) {
  const { battingLeaders } = computeTournamentLeaders(balls, allPlayers, teams);
  const bottomPx = hasTicker ? 84 : 32;

  return (
    <div
      className="absolute inset-x-12 top-28 flex items-center justify-center"
      style={{ bottom: bottomPx }}
    >
      <div
        className="w-[920px] max-h-full rounded-3xl border border-gold/60 p-6 shadow-2xl space-y-4 overflow-hidden"
        style={{ backgroundColor: PANEL_BG }}
      >
        <div className="flex items-center justify-between border-b border-border/70 pb-3.5">
          <div className="flex items-center gap-3">
            <Flame size={26} className="text-gold" />
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.24em] text-gold">
                TCL ALIRAJPUR • TOURNAMENT LEADERBOARD
              </p>
              <h2 className="font-display text-4xl tracking-wider text-white">
                MOST RUNS (ORANGE CAP)
              </h2>
            </div>
          </div>
          <span className="px-3.5 py-1 rounded-full bg-gold/20 border border-gold/50 text-gold font-mono text-xs font-bold">
            TOP BATTERS
          </span>
        </div>

        {battingLeaders.length === 0 ? (
          <div
            className="rounded-2xl border border-border/60 py-10 text-center text-slate-300"
            style={{ backgroundColor: INNER_TILE_BG }}
          >
            Most Runs standings update live as deliveries are scored.
          </div>
        ) : (
          <div className="space-y-2.5">
            {battingLeaders.slice(0, 8).map((b, idx) => (
              <div
                key={b.playerId}
                className={clsx(
                  "rounded-2xl border px-4 py-2.5 flex items-center justify-between gap-4",
                  idx === 0 ? "border-gold/75 bg-gold/10" : "border-border/60"
                )}
                style={idx === 0 ? undefined : { backgroundColor: INNER_TILE_BG }}
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <span
                    className={clsx(
                      "w-8 h-8 rounded-lg flex items-center justify-center font-mono text-sm font-extrabold shrink-0",
                      idx === 0 ? "bg-gold text-slate-950" : "bg-slate-800 text-slate-300"
                    )}
                  >
                    {idx + 1}
                  </span>
                  <PlayerPhoto
                    src={b.photoUrl}
                    alt={b.name}
                    className="w-12 h-12 rounded-xl border border-border shrink-0"
                    iconSize={20}
                  />
                  <div className="min-w-0">
                    <p className="font-bold text-white text-lg truncate">{b.name}</p>
                    <p className="text-xs text-slate-300 truncate">
                      {b.teamName} • {b.innings} inn • {b.balls} balls • HS {b.highest} • SR {b.strikeRate}
                    </p>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <p className="font-mono text-3xl font-extrabold text-gold leading-none">
                    {b.runs}
                  </p>
                  <p className="font-mono text-[11px] text-slate-400 mt-1">
                    {b.fours}×4 · {b.sixes}×6
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function MostWicketsScene({
  balls,
  teams,
  allPlayers,
  hasTicker,
}: Pick<CommonSceneProps, "balls" | "teams" | "allPlayers" | "hasTicker">) {
  const { bowlingLeaders } = computeTournamentLeaders(balls, allPlayers, teams);
  const bottomPx = hasTicker ? 84 : 32;

  return (
    <div
      className="absolute inset-x-12 top-28 flex items-center justify-center"
      style={{ bottom: bottomPx }}
    >
      <div
        className="w-[920px] max-h-full rounded-3xl border border-accent-green/60 p-6 shadow-2xl space-y-4 overflow-hidden"
        style={{ backgroundColor: PANEL_BG }}
      >
        <div className="flex items-center justify-between border-b border-border/70 pb-3.5">
          <div className="flex items-center gap-3">
            <Medal size={26} className="text-accent-green" />
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.24em] text-accent-green">
                TCL ALIRAJPUR • TOURNAMENT LEADERBOARD
              </p>
              <h2 className="font-display text-4xl tracking-wider text-white">
                MOST WICKETS (PURPLE CAP)
              </h2>
            </div>
          </div>
          <span className="px-3.5 py-1 rounded-full bg-accent-green/20 border border-accent-green/50 text-accent-green font-mono text-xs font-bold">
            TOP BOWLERS
          </span>
        </div>

        {bowlingLeaders.length === 0 ? (
          <div
            className="rounded-2xl border border-border/60 py-10 text-center text-slate-300"
            style={{ backgroundColor: INNER_TILE_BG }}
          >
            Most Wickets standings update live as overs are bowled.
          </div>
        ) : (
          <div className="space-y-2.5">
            {bowlingLeaders.slice(0, 8).map((bw, idx) => (
              <div
                key={bw.playerId}
                className={clsx(
                  "rounded-2xl border px-4 py-2.5 flex items-center justify-between gap-4",
                  idx === 0 ? "border-accent-green/75 bg-accent-green/10" : "border-border/60"
                )}
                style={idx === 0 ? undefined : { backgroundColor: INNER_TILE_BG }}
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <span
                    className={clsx(
                      "w-8 h-8 rounded-lg flex items-center justify-center font-mono text-sm font-extrabold shrink-0",
                      idx === 0 ? "bg-accent-green text-slate-950" : "bg-slate-800 text-slate-300"
                    )}
                  >
                    {idx + 1}
                  </span>
                  <PlayerPhoto
                    src={bw.photoUrl}
                    alt={bw.name}
                    className="w-12 h-12 rounded-xl border border-border shrink-0"
                    iconSize={20}
                  />
                  <div className="min-w-0">
                    <p className="font-bold text-white text-lg truncate">{bw.name}</p>
                    <p className="text-xs text-slate-300 truncate">
                      {bw.teamName} • {bw.oversDisplay} ov • {bw.runsConceded} runs • ECON {bw.economy}
                    </p>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <p className="font-mono text-3xl font-extrabold text-accent-green leading-none">
                    {bw.wickets} W
                  </p>
                  <p className="font-mono text-[11px] text-slate-400 mt-1">
                    Best {bw.bestWickets}/{bw.bestRuns}
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function MvpLeaderboardScene({
  matches,
  balls,
  teams,
  allPlayers,
  hasTicker,
}: Pick<CommonSceneProps, "matches" | "balls" | "teams" | "allPlayers" | "hasTicker">) {
  const mvpLeaders = computeTournamentMvp(balls, matches, allPlayers, teams);
  const bottomPx = hasTicker ? 84 : 32;

  return (
    <div
      className="absolute inset-x-12 top-28 flex items-center justify-center"
      style={{ bottom: bottomPx }}
    >
      <div
        className="w-[980px] max-h-full rounded-3xl border border-sky-400/60 p-6 shadow-2xl space-y-4 overflow-hidden"
        style={{ backgroundColor: PANEL_BG }}
      >
        <div className="flex items-center justify-between gap-3 border-b border-border/70 pb-3.5">
          <div className="flex items-center gap-3">
            <Star size={26} className="text-sky-300" />
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.24em] text-sky-300">
                TCL ALIRAJPUR • PLAYER OF THE TOURNAMENT
              </p>
              <h2 className="font-display text-4xl tracking-wider text-white">
                TOURNAMENT MVP STANDINGS
              </h2>
            </div>
          </div>
          <span className="text-[11px] font-mono text-slate-300 bg-slate-900/80 border border-border px-3 py-1.5 rounded-lg">
            1/Run · +1/4 · +2/6 · 20/Wkt · 10/Maiden · 1/Dot · 10/Catch · 25/MOM
          </span>
        </div>

        {mvpLeaders.length === 0 ? (
          <div
            className="rounded-2xl border border-border/60 py-10 text-center text-slate-300"
            style={{ backgroundColor: INNER_TILE_BG }}
          >
            MVP rankings compute automatically from live batting, bowling, fielding &amp; MOM awards.
          </div>
        ) : (
          <div className="space-y-2.5">
            {mvpLeaders.slice(0, 8).map((m, idx) => (
              <div
                key={m.playerId}
                className={clsx(
                  "rounded-2xl border px-4 py-2.5 flex items-center justify-between gap-4",
                  idx === 0 ? "border-sky-400/75 bg-sky-400/10" : "border-border/60"
                )}
                style={idx === 0 ? undefined : { backgroundColor: INNER_TILE_BG }}
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <span
                    className={clsx(
                      "w-8 h-8 rounded-lg flex items-center justify-center font-mono text-sm font-extrabold shrink-0",
                      idx === 0 ? "bg-sky-400 text-slate-950" : "bg-slate-800 text-slate-300"
                    )}
                  >
                    {idx + 1}
                  </span>
                  <PlayerPhoto
                    src={m.photoUrl}
                    alt={m.name}
                    className="w-12 h-12 rounded-xl border border-border shrink-0"
                    iconSize={20}
                  />
                  <div className="min-w-0">
                    <p className="font-bold text-white text-lg truncate">{m.name}</p>
                    <p className="text-xs text-slate-300 truncate">
                      {m.teamName} • {m.runs}R ({m.fours}×4, {m.sixes}×6) • {m.wickets}W • {m.fieldingActions} Fld
                      {m.momAwards > 0 ? ` • ${m.momAwards} MOM` : ""}
                    </p>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <p className="font-mono text-3xl font-extrabold text-sky-300 leading-none">
                    {m.mvpPoints}
                  </p>
                  <p className="font-mono text-[10px] text-slate-400 mt-1">MVP PTS</p>
                </div>
              </div>
            ))}
          </div>
        )}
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
      className="absolute inset-x-12 top-28 flex items-center justify-center"
      style={{ bottom: bottomPx }}
    >
      <div
        className="w-[1460px] rounded-3xl border border-gold/55 p-6 shadow-2xl space-y-5"
        style={{ backgroundColor: PANEL_BG }}
      >
        <div className="flex items-center justify-between border-b border-border/70 pb-3.5">
          <div className="flex items-center gap-3">
            <UserCheck size={26} className="text-gold" />
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.24em] text-gold">
                TCL ALIRAJPUR • PLAYER PERFORMANCE RECORDS
              </p>
              <h2 className="font-display text-4xl tracking-wider text-white">
                ON-FIELD PLAYER SPOTLIGHT &amp; CAREER STATS
              </h2>
            </div>
          </div>
          {featuredMatch && (
            <span className="px-4 py-1.5 rounded-full bg-gold/15 border border-gold/40 text-xs font-mono font-bold text-gold">
              MATCH #{featuredMatch.match_number} • {featuredMatch.stage}
            </span>
          )}
        </div>

        <div className="grid grid-cols-3 gap-5">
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
                className="rounded-2xl border border-gold/45 p-5 space-y-4"
                style={{ backgroundColor: INNER_TILE_BG }}
              >
                <div className="flex items-center gap-3.5">
                  <PlayerPhoto
                    src={hist?.photoUrl}
                    alt={hist?.name ?? "Player"}
                    className="w-20 h-20 rounded-xl border border-gold/40 shrink-0"
                    iconSize={30}
                  />
                  <div className="min-w-0 flex-1">
                    <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-gold">
                      {roleTag}
                    </span>
                    <h3 className="font-display text-2xl text-white tracking-wider truncate leading-tight mt-0.5">
                      {hist?.name ?? "Player"}
                    </h3>
                    <p className="text-xs text-slate-300 truncate mt-0.5">
                      {hist?.teamName ?? "TCL"} • {hist?.role ?? "Player"}
                    </p>
                  </div>
                </div>

                {(liveBat || liveBowl) && (
                  <div className="rounded-xl bg-gold/10 border border-gold/35 px-3.5 py-2 flex items-center justify-between text-xs">
                    <span className="font-bold text-gold uppercase">Live Match</span>
                    <span className="font-mono font-bold text-white">
                      {liveBat ? `${liveBat.runs}(${liveBat.balls}) • SR ${liveBat.strikeRate}` : ""}
                      {liveBat && liveBowl ? "  |  " : ""}
                      {liveBowl
                        ? `${liveBowl.wickets}/${liveBowl.runsConceded} (${liveBowl.oversDisplay}ov)`
                        : ""}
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
                      className="rounded-lg bg-slate-950/65 border border-border/50 py-2 px-1"
                    >
                      <p className="text-[9px] font-bold uppercase text-slate-400">{label}</p>
                      <p className="font-mono text-base font-bold text-white">{val}</p>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function MatchResultsScene({
  matches,
  innings,
  balls,
  teams,
  allPlayers,
  hasTicker,
}: CommonSceneProps) {
  const teamMap = new Map(teams.map((t) => [t.id, t]));
  const records = computeTournamentRecords(matches, innings, balls, teams, allPlayers);
  const upcoming = matches.filter((m) => m.status === "scheduled").slice(0, 6);
  const bottomPx = hasTicker ? 84 : 32;

  return (
    <div
      className="absolute inset-x-12 top-28 flex items-center justify-center"
      style={{ bottom: bottomPx }}
    >
      <div
        className="w-[1200px] max-h-full rounded-3xl border border-gold/55 p-6 shadow-2xl space-y-5 overflow-hidden"
        style={{ backgroundColor: PANEL_BG }}
      >
        <div className="flex items-center justify-between border-b border-border/70 pb-3.5">
          <div className="flex items-center gap-3">
            <CalendarDays size={26} className="text-gold" />
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.24em] text-gold">
                TCL ALIRAJPUR • TOURNAMENT FIXTURES
              </p>
              <h2 className="font-display text-4xl tracking-wider text-white">
                MATCH RESULTS &amp; SCHEDULE
              </h2>
            </div>
          </div>
          <span className="font-mono text-xs text-slate-300 bg-slate-900/80 border border-border px-3.5 py-1.5 rounded-full">
            {records.totals.completedMatches} COMPLETED • {upcoming.length} UPCOMING
          </span>
        </div>

        <div className="grid grid-cols-2 gap-5">
          {/* Completed Results */}
          <div
            className="rounded-2xl border border-border/75 p-4 space-y-3"
            style={{ backgroundColor: INNER_TILE_BG }}
          >
            <p className="text-xs font-bold uppercase tracking-wider text-accent-green border-b border-border/60 pb-2">
              Completed Match Results
            </p>
            {records.completedResults.length === 0 ? (
              <p className="text-sm text-slate-400 py-6 text-center">
                No completed matches yet. Results appear as soon as a match concludes.
              </p>
            ) : (
              <div className="space-y-2.5">
                {records.completedResults.slice(0, 5).map((res) => (
                  <div
                    key={res.match.id}
                    className="rounded-xl bg-slate-950/60 border border-border/50 p-3 space-y-1"
                  >
                    <div className="flex items-center justify-between text-[11px] font-mono text-slate-400">
                      <span>
                        MATCH #{res.match.match_number} • {res.match.stage}
                      </span>
                      {res.manOfTheMatchName && (
                        <span className="text-gold">MOM: {res.manOfTheMatchName}</span>
                      )}
                    </div>
                    <p className="font-semibold text-white text-sm">
                      {res.teamA?.name ?? "Team A"}{" "}
                      {res.inn1 ? `(${res.inn1.total_runs}/${res.inn1.wickets})` : ""} vs{" "}
                      {res.teamB?.name ?? "Team B"}{" "}
                      {res.inn2 ? `(${res.inn2.total_runs}/${res.inn2.wickets})` : ""}
                    </p>
                    <p className="text-xs font-bold text-accent-green">
                      {res.match.result_summary || "Completed"}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Upcoming Schedule */}
          <div
            className="rounded-2xl border border-border/75 p-4 space-y-3"
            style={{ backgroundColor: INNER_TILE_BG }}
          >
            <p className="text-xs font-bold uppercase tracking-wider text-gold border-b border-border/60 pb-2">
              Upcoming Fixtures
            </p>
            {upcoming.length === 0 ? (
              <p className="text-sm text-slate-400 py-6 text-center">
                No upcoming scheduled fixtures.
              </p>
            ) : (
              <div className="space-y-2.5">
                {upcoming.map((m) => (
                  <div
                    key={m.id}
                    className="rounded-xl bg-slate-950/60 border border-border/50 p-3 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="font-mono text-[11px] text-gold">
                        MATCH #{m.match_number} • {m.stage} • {m.overs_limit} OV
                      </p>
                      <p className="font-semibold text-white text-sm truncate mt-0.5">
                        {teamMap.get(m.team_a_id)?.name ?? "Team A"} vs{" "}
                        {teamMap.get(m.team_b_id)?.name ?? "Team B"}
                      </p>
                    </div>
                    <span className="text-[11px] font-mono text-slate-400 shrink-0">
                      {m.venue}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export function HistoricalStatsScene({
  matches,
  innings,
  balls,
  teams,
  allPlayers,
  hasTicker,
}: CommonSceneProps) {
  const historical = computeHistoricalPlayerStats(allPlayers, teams);
  const records = computeTournamentRecords(matches, innings, balls, teams, allPlayers);
  const bottomPx = hasTicker ? 84 : 32;

  return (
    <div
      className="absolute inset-x-12 top-28 flex items-center justify-center"
      style={{ bottom: bottomPx }}
    >
      <div
        className="w-[1480px] max-h-full rounded-3xl border border-gold/55 p-6 shadow-2xl space-y-5 overflow-hidden"
        style={{ backgroundColor: PANEL_BG }}
      >
        <div className="flex items-center justify-between border-b border-border/70 pb-3.5">
          <div className="flex items-center gap-3">
            <History size={26} className="text-sky-300" />
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.24em] text-sky-300">
                TCL ALIRAJPUR • ARCHIVE &amp; RECORDS
              </p>
              <h2 className="font-display text-4xl tracking-wider text-white">
                HISTORICAL &amp; TOURNAMENT STATISTICS
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-3 text-xs font-mono">
            <span className="px-3 py-1.5 rounded-xl bg-slate-900 border border-border text-gold font-bold">
              RUNS: {records.totals.totalRuns}
            </span>
            <span className="px-3 py-1.5 rounded-xl bg-slate-900 border border-border text-accent-green font-bold">
              WKTS: {records.totals.totalWickets}
            </span>
            <span className="px-3 py-1.5 rounded-xl bg-slate-900 border border-border text-sky-300 font-bold">
              4s/6s: {records.totals.totalFours}/{records.totals.totalSixes}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-5">
          <div
            className="rounded-2xl border border-border/75 p-4 space-y-2.5"
            style={{ backgroundColor: INNER_TILE_BG }}
          >
            <p className="text-xs font-bold uppercase tracking-wider text-gold border-b border-border/60 pb-2">
              All-Time Most Career Runs
            </p>
            <div className="space-y-2">
              {historical.careerRunLeaders.slice(0, 7).map((r, i) => (
                <div
                  key={r.playerId}
                  className="flex items-center justify-between text-sm py-1.5 px-2.5 rounded-lg bg-slate-950/60"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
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

          <div
            className="rounded-2xl border border-border/75 p-4 space-y-2.5"
            style={{ backgroundColor: INNER_TILE_BG }}
          >
            <p className="text-xs font-bold uppercase tracking-wider text-accent-green border-b border-border/60 pb-2">
              All-Time Most Career Wickets
            </p>
            <div className="space-y-2">
              {historical.careerWicketLeaders.slice(0, 7).map((r, i) => (
                <div
                  key={r.playerId}
                  className="flex items-center justify-between text-sm py-1.5 px-2.5 rounded-lg bg-slate-950/60"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="font-mono text-xs text-slate-400 w-4">{i + 1}</span>
                    <span className="font-semibold text-white truncate">{r.name}</span>
                  </div>
                  <span className="font-mono font-bold text-accent-green shrink-0">
                    {r.wickets}W{" "}
                    <span className="text-[11px] text-slate-400">(Best {r.bestBowling})</span>
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div
            className="rounded-2xl border border-border/75 p-4 space-y-2.5"
            style={{ backgroundColor: INNER_TILE_BG }}
          >
            <p className="text-xs font-bold uppercase tracking-wider text-sky-300 border-b border-border/60 pb-2">
              Record Individual Performances
            </p>
            <div className="space-y-2">
              {historical.careerHighScores.slice(0, 4).map((r) => (
                <div
                  key={`hs-${r.playerId}`}
                  className="flex items-center justify-between text-sm py-1.5 px-2.5 rounded-lg bg-slate-950/60"
                >
                  <span className="font-semibold text-white truncate">HS: {r.name}</span>
                  <span className="font-mono font-bold text-gold shrink-0">
                    {r.highestScore}{" "}
                    <span className="text-[11px] text-slate-400">(SR {r.strikeRate.toFixed(0)})</span>
                  </span>
                </div>
              ))}
              {historical.careerBestBowling.slice(0, 3).map((r) => (
                <div
                  key={`bb-${r.playerId}`}
                  className="flex items-center justify-between text-sm py-1.5 px-2.5 rounded-lg bg-slate-950/60"
                >
                  <span className="font-semibold text-white truncate">BB: {r.name}</span>
                  <span className="font-mono font-bold text-accent-green shrink-0">
                    {r.bestBowling}{" "}
                    <span className="text-[11px] text-slate-400">(E {r.economy.toFixed(1)})</span>
                  </span>
                </div>
              ))}
            </div>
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
  const upcoming = matches.filter((m) => m.status === "scheduled").slice(0, 4);

  return (
    <div
      className="absolute inset-x-12 top-28 flex items-center justify-center"
      style={{ bottom: bottomPx }}
    >
      {featuredMatch ? (
        <div
          className="w-[1160px] rounded-3xl border border-gold/55 p-7 shadow-2xl space-y-5"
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

          <div className="grid grid-cols-2 gap-5">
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
                  className="rounded-2xl border border-border p-5 space-y-3.5"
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
                    <div className="grid grid-cols-2 gap-3 pt-2.5 border-t border-border/60 text-sm">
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
            (() => {
              const ko = getKnockoutStageMeta(featuredMatch);
              return (
                <div
                  className={clsx(
                    "px-6 py-3.5 rounded-xl border-2 flex items-center justify-between gap-4 font-display text-3xl tracking-wider shadow-xl",
                    ko.isKnockout
                      ? "border-amber-300 bg-gradient-to-r from-amber-500/25 via-amber-400/20 to-amber-500/25 text-amber-200 animate-knockout-shimmer"
                      : "bg-accent-green/15 border-accent-green/45 text-accent-green"
                  )}
                >
                  <div className="flex items-center gap-3">
                    <Trophy
                      size={28}
                      className={ko.isKnockout ? "text-amber-300 animate-trophy-float" : ""}
                    />
                    <span>{featuredMatch.result_summary}</span>
                  </div>
                  {ko.isKnockout && (
                    <span className="px-4 py-1 rounded-full bg-amber-400 text-slate-950 font-mono text-sm font-extrabold uppercase tracking-wider shrink-0">
                      {ko.resultHeadline}
                    </span>
                  )}
                </div>
              );
            })()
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
                  TARGET {inn2.target_runs} • NEED {eq.runsNeeded} RUNS OFF {eq.ballsRemaining} BALLS (RRR{" "}
                  {eq.requiredRate})
                </div>
              );
            })()
          ) : null}
        </div>
      ) : (
        <div
          className="w-[900px] rounded-3xl border border-gold/50 p-8 text-center shadow-2xl"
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
