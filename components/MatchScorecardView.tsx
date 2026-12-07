"use client";

import { useState } from "react";
import clsx from "clsx";
import { TeamLogo } from "@/components/AvatarMedia";
import {
  computeBattingCard,
  computeBowlingCard,
  computeFallOfWickets,
  computeRequiredRate,
  computeRunRate,
  formatBallBadge,
  formatOvers,
} from "@/lib/cricketScoring";
import type { BallEvent, CricketMatch, MatchInnings, Player, Team } from "@/types";

interface MatchScorecardViewProps {
  match: CricketMatch;
  innings: MatchInnings[];
  balls: BallEvent[];
  teams: Team[];
  players: Player[];
}

export default function MatchScorecardView({
  match,
  innings,
  balls,
  teams,
  players,
}: MatchScorecardViewProps) {
  const teamMap = new Map(teams.map((t) => [t.id, t]));
  const teamA = teamMap.get(match.team_a_id);
  const teamB = teamMap.get(match.team_b_id);

  const inn1 = innings.find((i) => i.match_id === match.id && i.innings_number === 1);
  const inn2 = innings.find((i) => i.match_id === match.id && i.innings_number === 2);

  const defaultTab = inn2 ? 2 : 1;
  const [activeTab, setActiveTab] = useState<1 | 2>(defaultTab);

  const selectedInnings = activeTab === 2 && inn2 ? inn2 : inn1;
  const innBalls = selectedInnings
    ? balls
        .filter((b) => b.innings_id === selectedInnings.id)
        .sort((a, b) => a.sequence_number - b.sequence_number)
    : [];

  const battingTeam = selectedInnings
    ? teamMap.get(selectedInnings.batting_team_id)
    : undefined;
  const bowlingTeam = selectedInnings
    ? teamMap.get(selectedInnings.bowling_team_id)
    : undefined;

  const battingCard = selectedInnings
    ? computeBattingCard(
        innBalls,
        players,
        selectedInnings.striker_player_id,
        selectedInnings.non_striker_player_id
      )
    : [];
  const bowlingCard = selectedInnings
    ? computeBowlingCard(innBalls, players, selectedInnings.current_bowler_id)
    : [];
  const fows = selectedInnings ? computeFallOfWickets(innBalls, players) : [];

  const oversMap = new Map<number, BallEvent[]>();
  for (const b of innBalls) {
    const arr = oversMap.get(b.over_number) ?? [];
    arr.push(b);
    oversMap.set(b.over_number, arr);
  }
  const recentOvers = Array.from(oversMap.entries()).sort((a, b) => b[0] - a[0]);

  const tossTeam = match.toss_winner_id ? teamMap.get(match.toss_winner_id) : undefined;

  return (
    <div className="space-y-5">
      {/* Match Hero Summary */}
      <div className="rounded-xl border border-border bg-surface-secondary/50 p-4 space-y-3">
        <div className="flex items-center justify-between flex-wrap gap-2 text-xs text-txt-secondary">
          <span className="font-mono text-gold uppercase tracking-wider">
            Match #{match.match_number} • {match.stage} • {match.overs_limit} Overs
          </span>
          <span>{match.venue}</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {[inn1, inn2].map((inn, idx) => {
            const fallbackTeam = idx === 0 ? teamA : teamB;
            const team = inn ? teamMap.get(inn.batting_team_id) : fallbackTeam;
            return (
              <div
                key={idx}
                className="flex items-center justify-between p-3 rounded-lg bg-surface-card border border-border/80"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  {team && (
                    <TeamLogo
                      src={team.logo_url}
                      name={team.name}
                      color={team.primary_color}
                      size="sm"
                    />
                  )}
                  <div className="min-w-0">
                    <p className="font-medium text-sm truncate">
                      {team?.name ?? `Innings ${idx + 1}`}
                    </p>
                    <p className="text-[11px] text-txt-secondary">
                      {idx === 0 ? "1st Innings" : "2nd Innings"}
                    </p>
                  </div>
                </div>
                {inn ? (
                  <div className="text-right">
                    <p className="font-mono text-lg font-bold text-gold">
                      {inn.total_runs}/{inn.wickets}
                    </p>
                    <p className="font-mono text-[11px] text-txt-secondary">
                      ({formatOvers(inn.legal_balls)} ov)
                    </p>
                  </div>
                ) : (
                  <span className="text-xs text-txt-secondary">Yet to bat</span>
                )}
              </div>
            );
          })}
        </div>

        {match.result_summary ? (
          <p className="text-sm font-semibold text-accent-green">
            {match.result_summary}
          </p>
        ) : inn2 && !inn2.is_completed && inn2.target_runs ? (
          (() => {
            const eq = computeRequiredRate(
              inn2.target_runs,
              inn2.total_runs,
              inn2.legal_balls,
              match.overs_limit
            );
            const chaseTeam = teamMap.get(inn2.batting_team_id);
            return (
              <p className="text-xs text-gold font-medium">
                {chaseTeam?.name ?? "Batting team"} need {eq.runsNeeded} runs off{" "}
                {eq.ballsRemaining} balls (Target {inn2.target_runs} · RRR {eq.requiredRate})
              </p>
            );
          })()
        ) : tossTeam ? (
          <p className="text-xs text-txt-secondary">
            Toss: {tossTeam.name} elected to {match.toss_decision ?? "bat"} first
          </p>
        ) : null}
      </div>

      {/* Innings Switcher */}
      {(inn1 || inn2) ? (
        <>
          <div className="flex gap-2">
            {inn1 && (
              <button
                type="button"
                onClick={() => setActiveTab(1)}
                className={clsx(
                  "px-4 py-2 rounded-lg text-xs font-semibold border transition-colors",
                  activeTab === 1 || !inn2
                    ? "border-gold bg-gold/15 text-gold"
                    : "border-border bg-surface-secondary text-txt-secondary hover:text-txt-primary"
                )}
              >
                1st Innings • {teamMap.get(inn1.batting_team_id)?.name ?? "Team"} ({inn1.total_runs}/{inn1.wickets})
              </button>
            )}
            {inn2 && (
              <button
                type="button"
                onClick={() => setActiveTab(2)}
                className={clsx(
                  "px-4 py-2 rounded-lg text-xs font-semibold border transition-colors",
                  activeTab === 2
                    ? "border-gold bg-gold/15 text-gold"
                    : "border-border bg-surface-secondary text-txt-secondary hover:text-txt-primary"
                )}
              >
                2nd Innings • {teamMap.get(inn2.batting_team_id)?.name ?? "Team"} ({inn2.total_runs}/{inn2.wickets})
              </button>
            )}
          </div>

          {selectedInnings && (
            <div className="space-y-5">
              {/* Batting Table */}
              <div className="rounded-xl border border-border overflow-hidden bg-surface-card">
                <div className="px-4 py-2.5 bg-surface-secondary/70 border-b border-border flex items-center justify-between text-xs">
                  <span className="font-display tracking-wider text-base text-gold">
                    {battingTeam?.name ?? "BATTING"} — BATTING
                  </span>
                  <span className="font-mono text-txt-secondary">
                    CRR {computeRunRate(selectedInnings.total_runs, selectedInnings.legal_balls)}
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-border text-txt-secondary text-left">
                        <th className="p-3">Batter</th>
                        <th className="p-3">Dismissal</th>
                        <th className="p-3 text-right">R</th>
                        <th className="p-3 text-right">B</th>
                        <th className="p-3 text-right">4s</th>
                        <th className="p-3 text-right">6s</th>
                        <th className="p-3 text-right">SR</th>
                      </tr>
                    </thead>
                    <tbody>
                      {battingCard.map((b) => {
                        const isStriker =
                          !selectedInnings.is_completed &&
                          selectedInnings.striker_player_id === b.playerId;
                        const isAtCrease =
                          !b.isOut &&
                          (selectedInnings.striker_player_id === b.playerId ||
                            selectedInnings.non_striker_player_id === b.playerId);
                        return (
                          <tr
                            key={b.playerId}
                            className="border-b border-border/30 hover:bg-surface-secondary/20"
                          >
                            <td className="p-3 font-medium text-txt-primary">
                              {b.name}
                              {isStriker ? " *" : isAtCrease ? " (cr)" : ""}
                            </td>
                            <td className="p-3 text-txt-secondary">{b.dismissalText}</td>
                            <td className="p-3 text-right font-mono font-bold text-gold">
                              {b.runs}
                            </td>
                            <td className="p-3 text-right font-mono">{b.balls}</td>
                            <td className="p-3 text-right font-mono">{b.fours}</td>
                            <td className="p-3 text-right font-mono">{b.sixes}</td>
                            <td className="p-3 text-right font-mono text-txt-secondary">
                              {b.strikeRate}
                            </td>
                          </tr>
                        );
                      })}
                      {battingCard.length === 0 && (
                        <tr>
                          <td colSpan={7} className="p-4 text-center text-txt-secondary">
                            No balls bowled yet in this innings.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
                <div className="px-4 py-2.5 bg-surface-secondary/40 border-t border-border flex flex-wrap justify-between gap-2 text-xs">
                  <span className="text-txt-secondary">
                    Extras:{" "}
                    <strong className="text-txt-primary">
                      {selectedInnings.extras_wides +
                        selectedInnings.extras_noballs +
                        selectedInnings.extras_byes +
                        selectedInnings.extras_legbyes +
                        selectedInnings.extras_penalty}
                    </strong>{" "}
                    (wd {selectedInnings.extras_wides}, nb {selectedInnings.extras_noballs}, b{" "}
                    {selectedInnings.extras_byes}, lb {selectedInnings.extras_legbyes})
                  </span>
                  <span className="font-mono font-bold text-gold">
                    TOTAL: {selectedInnings.total_runs}/{selectedInnings.wickets} (
                    {formatOvers(selectedInnings.legal_balls)} ov)
                  </span>
                </div>
              </div>

              {/* Fall of Wickets */}
              {fows.length > 0 && (
                <div className="rounded-xl border border-border bg-surface-card p-3.5">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-txt-secondary mb-2">
                    Fall of Wickets
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {fows.map((f) => (
                      <span
                        key={`${f.wicketNumber}-${f.playerId}`}
                        className="px-2.5 py-1 rounded-lg bg-surface-secondary border border-border text-xs"
                      >
                        <strong className="text-gold">
                          {f.score}/{f.wicketNumber}
                        </strong>{" "}
                        <span className="text-txt-secondary">
                          ({f.playerName}, {f.oversDisplay} ov)
                        </span>
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Bowling Table */}
              <div className="rounded-xl border border-border overflow-hidden bg-surface-card">
                <div className="px-4 py-2.5 bg-surface-secondary/70 border-b border-border text-xs">
                  <span className="font-display tracking-wider text-base text-gold">
                    {bowlingTeam?.name ?? "BOWLING"} — BOWLING
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-border text-txt-secondary text-left">
                        <th className="p-3">Bowler</th>
                        <th className="p-3 text-right">O</th>
                        <th className="p-3 text-right">M</th>
                        <th className="p-3 text-right">R</th>
                        <th className="p-3 text-right">W</th>
                        <th className="p-3 text-right">WD</th>
                        <th className="p-3 text-right">NB</th>
                        <th className="p-3 text-right">ECON</th>
                      </tr>
                    </thead>
                    <tbody>
                      {bowlingCard.map((bw) => (
                        <tr
                          key={bw.playerId}
                          className="border-b border-border/30 hover:bg-surface-secondary/20"
                        >
                          <td className="p-3 font-medium text-txt-primary">
                            {bw.name}
                            {!selectedInnings.is_completed &&
                            selectedInnings.current_bowler_id === bw.playerId
                              ? " *"
                              : ""}
                          </td>
                          <td className="p-3 text-right font-mono">{bw.oversDisplay}</td>
                          <td className="p-3 text-right font-mono">{bw.maidens}</td>
                          <td className="p-3 text-right font-mono">{bw.runsConceded}</td>
                          <td className="p-3 text-right font-mono font-bold text-accent-green">
                            {bw.wickets}
                          </td>
                          <td className="p-3 text-right font-mono">{bw.wides}</td>
                          <td className="p-3 text-right font-mono">{bw.noballs}</td>
                          <td className="p-3 text-right font-mono text-txt-secondary">
                            {bw.economy}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Over-by-Over Strip */}
              {recentOvers.length > 0 && (
                <div className="rounded-xl border border-border bg-surface-card p-3.5 space-y-2">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-txt-secondary">
                    Over-by-Over
                  </p>
                  <div className="space-y-2 max-h-48 overflow-y-auto">
                    {recentOvers.map(([overIdx, ovBalls]) => {
                      const ovRuns = ovBalls.reduce(
                        (s, b) => s + b.runs_bat + b.runs_extras,
                        0
                      );
                      return (
                        <div
                          key={overIdx}
                          className="flex items-center gap-2.5 text-xs flex-wrap"
                        >
                          <span className="font-mono text-txt-secondary w-16 shrink-0">
                            Ov {overIdx + 1} ({ovRuns}r)
                          </span>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {ovBalls.map((b) => (
                              <span
                                key={b.id}
                                className={clsx(
                                  "px-2 py-0.5 rounded font-mono font-bold text-[11px]",
                                  b.is_wicket
                                    ? "bg-accent-red/20 text-accent-red border border-accent-red/40"
                                    : b.is_six
                                      ? "bg-purple-500/20 text-purple-300 border border-purple-500/40"
                                      : b.is_four
                                        ? "bg-accent-blue/20 text-accent-blue border border-accent-blue/40"
                                        : b.extra_type
                                          ? "bg-yellow-500/15 text-yellow-300 border border-yellow-500/30"
                                          : "bg-surface-secondary text-txt-primary border border-border"
                                )}
                              >
                                {formatBallBadge(b)}
                              </span>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </>
      ) : (
        <div className="rounded-xl border border-border bg-surface-card p-8 text-center text-sm text-txt-secondary">
          This match has not started yet. Scoring Admin can start play from the Scoring console.
        </div>
      )}
    </div>
  );
}
