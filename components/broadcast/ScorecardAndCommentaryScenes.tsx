"use client";

import clsx from "clsx";
import { MessageSquareText } from "lucide-react";
import { TeamLogo } from "@/components/AvatarMedia";
import {
  buildAutoCommentary,
  computeBattingCard,
  computeBowlingCard,
  computeFallOfWickets,
  computeRequiredRate,
  computeRunRate,
  formatBallBadge,
  formatOvers,
} from "@/lib/cricketScoring";
import {
  getBallBadgeClass,
  INNER_TILE_BG,
  PANEL_BG,
} from "@/components/broadcast/broadcastConstants";
import type { BallEvent, CricketMatch, MatchInnings, Player, Team } from "@/types";

interface FullScorecardSceneProps {
  match: CricketMatch | null;
  innings: MatchInnings[];
  balls: BallEvent[];
  teams: Team[];
  allPlayers: Player[];
  hasTicker: boolean;
}

function CompactInningsCard({
  inn,
  idx,
  match,
  balls,
  teamMap,
  allPlayers,
  compact,
}: {
  inn: MatchInnings;
  idx: 0 | 1;
  match: CricketMatch;
  balls: BallEvent[];
  teamMap: Map<string, Team>;
  allPlayers: Player[];
  compact: boolean;
}) {
  const innBalls = balls
    .filter((b) => b.innings_id === inn.id)
    .sort((a, b) => a.sequence_number - b.sequence_number);
  const batTeam = teamMap.get(inn.batting_team_id);
  const battingCard = computeBattingCard(
    innBalls,
    allPlayers,
    inn.striker_player_id,
    inn.non_striker_player_id
  );
  const bowlingCard = computeBowlingCard(innBalls, allPlayers, inn.current_bowler_id);
  const fows = computeFallOfWickets(innBalls, allPlayers);
  const totalExtras =
    inn.extras_wides +
    inn.extras_noballs +
    inn.extras_byes +
    inn.extras_legbyes +
    inn.extras_penalty;

  const visibleBatters = compact ? battingCard.slice(0, 7) : battingCard.slice(0, 11);
  const visibleBowlers = compact ? bowlingCard.slice(0, 5) : bowlingCard.slice(0, 8);

  return (
    <div
      className={clsx(
        "rounded-2xl border border-border/80 flex flex-col overflow-hidden",
        compact ? "p-4 space-y-3" : "p-5 space-y-4"
      )}
      style={{ backgroundColor: INNER_TILE_BG }}
    >
      <div className="flex items-center justify-between gap-3 border-b border-border/70 pb-3">
        <div className="flex items-center gap-3 min-w-0">
          {batTeam && (
            <TeamLogo
              src={batTeam.logo_url}
              name={batTeam.name}
              color={batTeam.primary_color}
              size="md"
            />
          )}
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-gold">
              {idx === 0 ? "1st Innings" : "2nd Innings"} • CRR{" "}
              {computeRunRate(inn.total_runs, inn.legal_balls)}
            </p>
            <h3 className="font-display text-3xl text-white tracking-wider truncate">
              {batTeam?.name ?? "Team"}
            </h3>
          </div>
        </div>
        <div className="text-right shrink-0">
          <p className="font-mono text-4xl font-extrabold text-gold leading-none">
            {inn.total_runs}/{inn.wickets}
          </p>
          <p className="font-mono text-xs text-slate-300 mt-1">
            {formatOvers(inn.legal_balls)} / {match.overs_limit} OV • Extras {totalExtras}
          </p>
        </div>
      </div>

      <div className={clsx(compact ? "space-y-3" : "grid grid-cols-12 gap-5")}>
        <div
          className={clsx(
            !compact && "col-span-7",
            "rounded-xl border border-border/60 overflow-hidden bg-slate-950/50"
          )}
        >
          <div className="px-3.5 py-2 bg-slate-900/90 border-b border-border/60 flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-gold">
              Batting Statistics
            </span>
            <span className="text-[11px] font-mono text-slate-300">
              {battingCard.length} Batters
            </span>
          </div>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border/50 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                <th className="py-1.5 px-3 text-left">Batter</th>
                <th className="py-1.5 px-2 text-left">Dismissal</th>
                <th className="py-1.5 px-2.5 text-right">R</th>
                <th className="py-1.5 px-2.5 text-right">B</th>
                <th className="py-1.5 px-2 text-right">4s</th>
                <th className="py-1.5 px-2 text-right">6s</th>
                <th className="py-1.5 px-3 text-right">SR</th>
              </tr>
            </thead>
            <tbody>
              {visibleBatters.map((b) => {
                const isStriker = !inn.is_completed && inn.striker_player_id === b.playerId;
                return (
                  <tr key={b.playerId} className="border-b border-border/25 last:border-b-0">
                    <td className="py-1.5 px-3 font-semibold text-white">
                      {b.name}
                      {isStriker && <span className="text-gold ml-1">*</span>}
                    </td>
                    <td className="py-1.5 px-2 text-xs text-slate-300">{b.dismissalText}</td>
                    <td className="py-1.5 px-2.5 text-right font-mono font-bold text-gold">
                      {b.runs}
                    </td>
                    <td className="py-1.5 px-2.5 text-right font-mono text-slate-200">{b.balls}</td>
                    <td className="py-1.5 px-2 text-right font-mono text-slate-300">{b.fours}</td>
                    <td className="py-1.5 px-2 text-right font-mono text-slate-300">{b.sixes}</td>
                    <td className="py-1.5 px-3 text-right font-mono text-slate-200">{b.strikeRate}</td>
                  </tr>
                );
              })}
              {visibleBatters.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-4 text-center text-xs text-slate-400">
                    No balls bowled yet in this innings.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className={clsx(!compact && "col-span-5", "space-y-3")}>
          <div className="rounded-xl border border-border/60 overflow-hidden bg-slate-950/50">
            <div className="px-3.5 py-2 bg-slate-900/90 border-b border-border/60 flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-accent-green">
                Bowling Statistics
              </span>
              <span className="text-[11px] font-mono text-slate-300">
                wd {inn.extras_wides} · nb {inn.extras_noballs}
              </span>
            </div>
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border/50 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  <th className="py-1.5 px-3 text-left">Bowler</th>
                  <th className="py-1.5 px-2 text-right">O</th>
                  <th className="py-1.5 px-2 text-right">M</th>
                  <th className="py-1.5 px-2 text-right">R</th>
                  <th className="py-1.5 px-2 text-right">W</th>
                  <th className="py-1.5 px-3 text-right">ECON</th>
                </tr>
              </thead>
              <tbody>
                {visibleBowlers.map((bw) => {
                  const isCurrent = !inn.is_completed && inn.current_bowler_id === bw.playerId;
                  return (
                    <tr key={bw.playerId} className="border-b border-border/25 last:border-b-0">
                      <td className="py-1.5 px-3 font-semibold text-white">
                        {bw.name}
                        {isCurrent && <span className="text-accent-green ml-1">*</span>}
                      </td>
                      <td className="py-1.5 px-2 text-right font-mono text-slate-200">
                        {bw.oversDisplay}
                      </td>
                      <td className="py-1.5 px-2 text-right font-mono text-slate-300">{bw.maidens}</td>
                      <td className="py-1.5 px-2 text-right font-mono text-slate-200">
                        {bw.runsConceded}
                      </td>
                      <td className="py-1.5 px-2 text-right font-mono font-bold text-accent-green">
                        {bw.wickets}
                      </td>
                      <td className="py-1.5 px-3 text-right font-mono text-slate-200">
                        {bw.economy}
                      </td>
                    </tr>
                  );
                })}
                {visibleBowlers.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-4 text-center text-xs text-slate-400">
                      No bowlers recorded yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {fows.length > 0 && (
            <div className="rounded-xl border border-border/60 bg-slate-950/50 px-3.5 py-2.5">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                Fall of Wickets
              </p>
              <div className="flex flex-wrap gap-1.5">
                {fows.slice(0, 7).map((f) => (
                  <span
                    key={`${f.wicketNumber}-${f.playerId}`}
                    className="px-2 py-0.5 rounded bg-slate-900 border border-border/60 text-[11px] font-mono text-slate-200"
                  >
                    <strong className="text-gold">{f.score}/{f.wicketNumber}</strong>{" "}
                    ({f.playerName}, {f.oversDisplay})
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function FullScorecardScene({
  match,
  innings,
  balls,
  teams,
  allPlayers,
  hasTicker,
}: FullScorecardSceneProps) {
  const teamMap = new Map(teams.map((t) => [t.id, t]));
  const bottomPx = hasTicker ? 84 : 32;

  if (!match) {
    return (
      <div
        className="absolute inset-x-12 top-28 flex items-center justify-center"
        style={{ bottom: bottomPx }}
      >
        <div
          className="rounded-3xl border border-gold/50 px-12 py-10 shadow-2xl"
          style={{ backgroundColor: PANEL_BG }}
        >
          <p className="font-display text-4xl tracking-wider text-gold">
            SELECT A FEATURED MATCH IN SCORING ADMIN TO SHOW SCORECARD
          </p>
        </div>
      </div>
    );
  }

  const teamA = teamMap.get(match.team_a_id);
  const teamB = teamMap.get(match.team_b_id);
  const inn1 = innings.find((i) => i.match_id === match.id && i.innings_number === 1);
  const inn2 = innings.find((i) => i.match_id === match.id && i.innings_number === 2);
  const hasBothInnings = Boolean(inn1 && inn2);

  return (
    <div
      className="absolute inset-x-11 top-28 flex items-center justify-center"
      style={{ bottom: bottomPx }}
    >
      <div
        className="w-full max-h-full rounded-3xl border border-gold/55 p-6 shadow-2xl flex flex-col gap-4 overflow-hidden"
        style={{ backgroundColor: PANEL_BG }}
      >
        <div className="flex items-center justify-between gap-4 border-b border-border/70 pb-3.5 shrink-0">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.24em] text-gold">
              FULL MATCH SCORECARD • MATCH #{match.match_number} • {match.stage} • {match.overs_limit} OV
            </p>
            <h2 className="font-display text-4xl tracking-wider text-white mt-0.5">
              {teamA?.name ?? "Team A"} VS {teamB?.name ?? "Team B"}
            </h2>
          </div>
          <div>
            {match.result_summary ? (
              <span className="px-4 py-2 rounded-xl bg-accent-green/20 border border-accent-green/50 text-accent-green font-display text-2xl tracking-wider">
                {match.result_summary}
              </span>
            ) : inn2 && !inn2.is_completed && inn2.target_runs ? (
              (() => {
                const eq = computeRequiredRate(
                  inn2.target_runs,
                  inn2.total_runs,
                  inn2.legal_balls,
                  match.overs_limit
                );
                return (
                  <span className="px-4 py-2 rounded-xl bg-gold/15 border border-gold/50 text-gold font-display text-2xl tracking-wider">
                    TARGET {inn2.target_runs} • NEED {eq.runsNeeded} OFF {eq.ballsRemaining}B (RRR {eq.requiredRate})
                  </span>
                );
              })()
            ) : (
              <span className="px-4 py-1.5 rounded-full bg-gold/15 border border-gold/45 text-gold font-display text-xl tracking-wider uppercase">
                {match.status === "innings_break" ? "INNINGS BREAK" : match.status}
              </span>
            )}
          </div>
        </div>

        <div className={clsx(hasBothInnings ? "grid grid-cols-2 gap-5" : "grid grid-cols-1")}>
          {inn1 && (
            <CompactInningsCard
              inn={inn1}
              idx={0}
              match={match}
              balls={balls}
              teamMap={teamMap}
              allPlayers={allPlayers}
              compact={hasBothInnings}
            />
          )}
          {inn2 && (
            <CompactInningsCard
              inn={inn2}
              idx={1}
              match={match}
              balls={balls}
              teamMap={teamMap}
              allPlayers={allPlayers}
              compact={hasBothInnings}
            />
          )}
          {!inn1 && !inn2 && (
            <div
              className="rounded-2xl border border-border p-10 flex flex-col items-center justify-center text-center"
              style={{ backgroundColor: INNER_TILE_BG }}
            >
              <p className="font-display text-4xl text-gold tracking-wider">
                MATCH SCHEDULED TO START SOON
              </p>
              <p className="text-slate-300 mt-2 text-lg">{match.venue}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function BattingStatsScene({
  match,
  activeInnings,
  innBalls,
  teams,
  allPlayers,
  hasTicker,
}: {
  match: CricketMatch | null;
  activeInnings: MatchInnings | undefined;
  innBalls: BallEvent[];
  teams: Team[];
  allPlayers: Player[];
  hasTicker: boolean;
}) {
  const teamMap = new Map(teams.map((t) => [t.id, t]));
  const bottomPx = hasTicker ? 84 : 32;
  const batTeam = activeInnings ? teamMap.get(activeInnings.batting_team_id) : undefined;
  const battingCard = activeInnings
    ? computeBattingCard(
        innBalls,
        allPlayers,
        activeInnings.striker_player_id,
        activeInnings.non_striker_player_id
      )
    : [];
  const fows = activeInnings ? computeFallOfWickets(innBalls, allPlayers) : [];
  const totalExtras = activeInnings
    ? activeInnings.extras_wides +
      activeInnings.extras_noballs +
      activeInnings.extras_byes +
      activeInnings.extras_legbyes +
      activeInnings.extras_penalty
    : 0;

  return (
    <div
      className="absolute inset-x-12 top-28 flex items-center justify-center"
      style={{ bottom: bottomPx }}
    >
      <div
        className="w-[1160px] rounded-3xl border border-gold/55 p-6 shadow-2xl space-y-4"
        style={{ backgroundColor: PANEL_BG }}
      >
        <div className="flex items-center justify-between border-b border-border/70 pb-3.5">
          <div className="flex items-center gap-3.5 min-w-0">
            {batTeam && (
              <TeamLogo
                src={batTeam.logo_url}
                name={batTeam.name}
                color={batTeam.primary_color}
                size="md"
              />
            )}
            <div className="min-w-0">
              <p className="text-xs font-bold uppercase tracking-[0.24em] text-gold">
                {match ? `MATCH #${match.match_number} • ` : ""}
                {activeInnings?.innings_number === 2 ? "2ND INNINGS" : "1ST INNINGS"} • BATTING STATISTICS
              </p>
              <h2 className="font-display text-4xl tracking-wider text-white truncate">
                {batTeam?.name ?? "BATTING SCORECARD"}
              </h2>
            </div>
          </div>
          {activeInnings && (
            <div className="text-right shrink-0">
              <p className="font-mono text-4xl font-extrabold text-gold leading-none">
                {activeInnings.total_runs}/{activeInnings.wickets}
              </p>
              <p className="font-mono text-xs text-slate-300 mt-1">
                {formatOvers(activeInnings.legal_balls)}/{match?.overs_limit ?? 6} OV • CRR{" "}
                {computeRunRate(activeInnings.total_runs, activeInnings.legal_balls)}
              </p>
            </div>
          )}
        </div>

        <div
          className="rounded-2xl border border-border/75 overflow-hidden"
          style={{ backgroundColor: INNER_TILE_BG }}
        >
          <table className="w-full text-base">
            <thead>
              <tr className="border-b border-border text-xs font-bold uppercase tracking-wider text-slate-400 bg-slate-950/60">
                <th className="py-3 px-4 text-left">Batter</th>
                <th className="py-3 px-3 text-left">Dismissal</th>
                <th className="py-3 px-4 text-right">R</th>
                <th className="py-3 px-4 text-right">B</th>
                <th className="py-3 px-3 text-right">4s</th>
                <th className="py-3 px-3 text-right">6s</th>
                <th className="py-3 px-4 text-right">SR</th>
              </tr>
            </thead>
            <tbody>
              {battingCard.map((b) => {
                const isStriker =
                  activeInnings &&
                  !activeInnings.is_completed &&
                  activeInnings.striker_player_id === b.playerId;
                return (
                  <tr key={b.playerId} className="border-b border-border/30 last:border-b-0">
                    <td className="py-2.5 px-4 font-bold text-white">
                      {b.name}
                      {isStriker && <span className="text-gold ml-1">*</span>}
                    </td>
                    <td className="py-2.5 px-3 text-sm text-slate-300">{b.dismissalText}</td>
                    <td className="py-2.5 px-4 text-right font-mono font-extrabold text-gold">
                      {b.runs}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono text-slate-200">{b.balls}</td>
                    <td className="py-2.5 px-3 text-right font-mono text-slate-300">{b.fours}</td>
                    <td className="py-2.5 px-3 text-right font-mono text-slate-300">{b.sixes}</td>
                    <td className="py-2.5 px-4 text-right font-mono text-slate-200">{b.strikeRate}</td>
                  </tr>
                );
              })}
              {battingCard.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-400">
                    Batting statistics appear once the innings begins.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {activeInnings && (
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs font-mono text-slate-300 px-1">
            <span>
              Extras: <strong className="text-white">{totalExtras}</strong> (wd{" "}
              {activeInnings.extras_wides}, nb {activeInnings.extras_noballs}, b{" "}
              {activeInnings.extras_byes}, lb {activeInnings.extras_legbyes})
            </span>
            {fows.length > 0 && (
              <span>
                FoW:{" "}
                {fows
                  .slice(0, 5)
                  .map((f) => `${f.score}/${f.wicketNumber} (${f.playerName})`)
                  .join(" • ")}
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export function BowlingStatsScene({
  match,
  activeInnings,
  innBalls,
  teams,
  allPlayers,
  hasTicker,
}: {
  match: CricketMatch | null;
  activeInnings: MatchInnings | undefined;
  innBalls: BallEvent[];
  teams: Team[];
  allPlayers: Player[];
  hasTicker: boolean;
}) {
  const teamMap = new Map(teams.map((t) => [t.id, t]));
  const bottomPx = hasTicker ? 84 : 32;
  const bowlTeam = activeInnings ? teamMap.get(activeInnings.bowling_team_id) : undefined;
  const batTeam = activeInnings ? teamMap.get(activeInnings.batting_team_id) : undefined;
  const bowlingCard = activeInnings
    ? computeBowlingCard(innBalls, allPlayers, activeInnings.current_bowler_id)
    : [];

  return (
    <div
      className="absolute inset-x-12 top-28 flex items-center justify-center"
      style={{ bottom: bottomPx }}
    >
      <div
        className="w-[1060px] rounded-3xl border border-accent-green/55 p-6 shadow-2xl space-y-4"
        style={{ backgroundColor: PANEL_BG }}
      >
        <div className="flex items-center justify-between border-b border-border/70 pb-3.5">
          <div className="flex items-center gap-3.5 min-w-0">
            {bowlTeam && (
              <TeamLogo
                src={bowlTeam.logo_url}
                name={bowlTeam.name}
                color={bowlTeam.primary_color}
                size="md"
              />
            )}
            <div className="min-w-0">
              <p className="text-xs font-bold uppercase tracking-[0.24em] text-accent-green">
                {match ? `MATCH #${match.match_number} • ` : ""}
                BOWLING STATISTICS {batTeam ? `VS ${batTeam.name.toUpperCase()}` : ""}
              </p>
              <h2 className="font-display text-4xl tracking-wider text-white truncate">
                {bowlTeam?.name ?? "BOWLING FIGURES"}
              </h2>
            </div>
          </div>
          {activeInnings && (
            <div className="text-right shrink-0">
              <p className="font-mono text-2xl font-extrabold text-white">
                {activeInnings.wickets} WICKETS • {formatOvers(activeInnings.legal_balls)} OV
              </p>
              <p className="font-mono text-xs text-slate-300 mt-0.5">
                Conceded {activeInnings.total_runs} runs
              </p>
            </div>
          )}
        </div>

        <div
          className="rounded-2xl border border-border/75 overflow-hidden"
          style={{ backgroundColor: INNER_TILE_BG }}
        >
          <table className="w-full text-base">
            <thead>
              <tr className="border-b border-border text-xs font-bold uppercase tracking-wider text-slate-400 bg-slate-950/60">
                <th className="py-3 px-4 text-left">Bowler</th>
                <th className="py-3 px-3 text-right">O</th>
                <th className="py-3 px-3 text-right">M</th>
                <th className="py-3 px-3 text-right">R</th>
                <th className="py-3 px-4 text-right">W</th>
                <th className="py-3 px-3 text-right">WD</th>
                <th className="py-3 px-3 text-right">NB</th>
                <th className="py-3 px-4 text-right">ECON</th>
              </tr>
            </thead>
            <tbody>
              {bowlingCard.map((bw) => {
                const isCurrent =
                  activeInnings &&
                  !activeInnings.is_completed &&
                  activeInnings.current_bowler_id === bw.playerId;
                return (
                  <tr key={bw.playerId} className="border-b border-border/30 last:border-b-0">
                    <td className="py-2.5 px-4 font-bold text-white">
                      {bw.name}
                      {isCurrent && <span className="text-accent-green ml-1">*</span>}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-slate-200">
                      {bw.oversDisplay}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-slate-300">{bw.maidens}</td>
                    <td className="py-2.5 px-3 text-right font-mono text-slate-200">
                      {bw.runsConceded}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono font-extrabold text-accent-green">
                      {bw.wickets}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-slate-300">{bw.wides}</td>
                    <td className="py-2.5 px-3 text-right font-mono text-slate-300">{bw.noballs}</td>
                    <td className="py-2.5 px-4 text-right font-mono text-gold">{bw.economy}</td>
                  </tr>
                );
              })}
              {bowlingCard.length === 0 && (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-slate-400">
                    Bowling statistics appear once overs are bowled.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

interface CommentaryFeedSceneProps {
  match: CricketMatch | null;
  activeInnings: MatchInnings | undefined;
  innBalls: BallEvent[];
  teams: Team[];
  allPlayers: Player[];
  hasTicker: boolean;
  showScorebug: boolean;
}

export function CommentaryFeedScene({
  match,
  activeInnings,
  innBalls,
  teams,
  allPlayers,
  hasTicker,
  showScorebug,
}: CommentaryFeedSceneProps) {
  const playerMap = new Map(allPlayers.map((p) => [p.id, p]));
  const teamMap = new Map(teams.map((t) => [t.id, t]));
  const scorebugHeightOffset = showScorebug ? 128 : 0;
  const bottomPx = (hasTicker ? 82 : 28) + scorebugHeightOffset;
  const recentBalls = [...innBalls].reverse().slice(0, 7);
  const batTeam = activeInnings ? teamMap.get(activeInnings.batting_team_id) : undefined;

  return (
    <div
      className="absolute inset-x-12 top-28 flex items-center justify-center"
      style={{ bottom: bottomPx }}
    >
      <div
        className="w-[1180px] rounded-3xl border border-gold/55 p-6 shadow-2xl space-y-4"
        style={{ backgroundColor: PANEL_BG }}
      >
        <div className="flex items-center justify-between border-b border-border/70 pb-3">
          <div className="flex items-center gap-2.5">
            <MessageSquareText size={22} className="text-gold" />
            <h2 className="font-display text-3xl tracking-wider text-gold">
              LIVE BALL-BY-BALL COMMENTARY
            </h2>
          </div>
          {match && activeInnings && (
            <span className="text-xs font-mono uppercase tracking-wider text-slate-300">
              {batTeam?.name ?? "Batting"} • {activeInnings.total_runs}/{activeInnings.wickets} (
              {formatOvers(activeInnings.legal_balls)} OV)
            </span>
          )}
        </div>

        {recentBalls.length === 0 ? (
          <div
            className="rounded-2xl border border-border/60 py-10 text-center text-slate-300 text-lg"
            style={{ backgroundColor: INNER_TILE_BG }}
          >
            Commentary will stream live as each delivery is confirmed.
          </div>
        ) : (
          <div className="space-y-2.5">
            {recentBalls.map((ball, idx) => {
              const batterName = ball.striker_id
                ? playerMap.get(ball.striker_id)?.name ?? "Batter"
                : "Batter";
              const bowlerName = ball.bowler_id
                ? playerMap.get(ball.bowler_id)?.name ?? "Bowler"
                : "Bowler";
              const commentaryText =
                ball.commentary?.trim() ||
                buildAutoCommentary({
                  batterName,
                  bowlerName,
                  runsBat: ball.runs_bat,
                  runsExtras: ball.runs_extras,
                  extraType: ball.extra_type,
                  isWicket: ball.is_wicket,
                  wicketType: ball.wicket_type,
                  shotZone: ball.shot_zone,
                });

              return (
                <div
                  key={ball.id}
                  className={clsx(
                    "rounded-xl border px-4 py-2.5 flex items-center gap-3.5",
                    idx === 0 ? "border-gold/70" : "border-border/60"
                  )}
                  style={{ backgroundColor: INNER_TILE_BG }}
                >
                  <span className="w-14 text-center font-mono text-sm font-bold text-gold shrink-0">
                    {ball.over_number}.{ball.ball_in_over}
                  </span>
                  <span
                    className={clsx(
                      "min-w-[54px] h-8 px-2.5 inline-flex items-center justify-center rounded-lg font-mono text-sm font-extrabold shrink-0",
                      getBallBadgeClass(ball)
                    )}
                  >
                    {formatBallBadge(ball)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      {bowlerName} to {batterName}
                    </p>
                    <p className="text-base font-medium text-white truncate">
                      {commentaryText}
                    </p>
                  </div>
                  {ball.shot_zone && (
                    <span className="px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-400/40 text-emerald-300 font-mono text-xs font-bold shrink-0">
                      {ball.shot_zone}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
