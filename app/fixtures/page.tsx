"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import clsx from "clsx";
import {
  Award,
  CalendarDays,
  ChevronRight,
  Download,
  Home,
  Radio,
  Trophy,
  Users,
  X,
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useLiveMatches } from "@/lib/useLiveMatchData";
import {
  computePointsTable,
  computeRequiredRate,
  computeTournamentLeaders,
  formatOvers,
} from "@/lib/cricketScoring";
import {
  fetchSavedAuctionSnapshot,
  resolveTeamSheetSources,
  type SavedAuctionSnapshot,
} from "@/lib/savedTeams";
import { useTeamSheetExport } from "@/lib/useTeamSheetExport";
import { PlayerPhoto, TeamLogo } from "@/components/AvatarMedia";
import MatchScorecardView from "@/components/MatchScorecardView";
import { formatPrice } from "@/lib/formatPrice";
import type { CricketMatch, Player, Team } from "@/types";

type HubTab = "fixtures" | "points" | "leaders" | "teams";
type StatusFilter = "all" | "live" | "scheduled" | "completed";

export default function FixturesHubPage() {
  const { matches, innings, balls, loading } = useLiveMatches(2500);
  const [teams, setTeams] = useState<Team[]>([]);
  const [players, setPlayers] = useState<Player[]>([]);
  const [savedSnapshot, setSavedSnapshot] = useState<SavedAuctionSnapshot | null>(null);

  const [tab, setTab] = useState<HubTab>("fixtures");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [selectedMatchId, setSelectedMatchId] = useState<string | null>(null);

  const {
    downloadingTeamId,
    downloadingAll,
    isExporting,
    exportTeamSheet,
    exportAllTeamSheets,
  } = useTeamSheetExport(savedSnapshot?.savedAt);

  const loadStatic = useCallback(async () => {
    const [{ data: teamRows }, { data: playerRows }, snap] = await Promise.all([
      supabase.from("teams").select("*").order("name"),
      supabase.from("players").select("*").order("name"),
      fetchSavedAuctionSnapshot(),
    ]);
    if (teamRows) setTeams(teamRows as Team[]);
    if (playerRows) setPlayers(playerRows as Player[]);
    setSavedSnapshot(snap);
  }, []);

  useEffect(() => {
    loadStatic();
  }, [loadStatic]);

  const teamMap = useMemo(() => new Map(teams.map((t) => [t.id, t])), [teams]);

  const filteredMatches = useMemo(() => {
    if (statusFilter === "all") return matches;
    if (statusFilter === "live") {
      return matches.filter((m) => m.status === "live" || m.status === "innings_break");
    }
    return matches.filter((m) => m.status === statusFilter);
  }, [matches, statusFilter]);

  const pointsRows = useMemo(
    () => computePointsTable(matches, innings, teams, players),
    [matches, innings, teams, players]
  );

  const { battingLeaders, bowlingLeaders } = useMemo(
    () => computeTournamentLeaders(balls, players, teams),
    [balls, players, teams]
  );

  const teamSheets = useMemo(
    () => resolveTeamSheetSources(teams, players, savedSnapshot),
    [teams, players, savedSnapshot]
  );

  const selectedMatch: CricketMatch | null = selectedMatchId
    ? matches.find((m) => m.id === selectedMatchId) ?? null
    : null;

  return (
    <div className="min-h-screen bg-surface-primary text-txt-primary relative z-10">
      {/* Header — Cricbuzz Emerald Bar + White Sub-Tabs */}
      <header className="sticky top-0 z-40 bg-surface-card border-b border-border shadow-sm">
        <div className="bg-[#009270] text-white">
          <div className="max-w-7xl mx-auto px-5 py-3.5 flex items-center justify-between gap-4 flex-wrap">
            <div className="flex items-center gap-3">
              <h1 className="font-display text-3xl text-white tracking-wider">TCL ALIRAJPUR</h1>
              <span className="text-emerald-100 text-xs font-mono uppercase tracking-wider">
                / MATCH CENTER &amp; FIXTURES
              </span>
            </div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <Link
                href="/scoring"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white text-xs font-semibold transition-colors"
              >
                Scoring Admin
              </Link>
              <Link
                href="/broadcast"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white text-[#007e60] hover:bg-emerald-50 text-xs font-bold transition-colors"
              >
                <Radio size={13} /> Broadcast
              </Link>
              <Link
                href="/"
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-sm text-emerald-50 hover:text-white transition-colors"
              >
                <Home size={15} /> Home
              </Link>
            </div>
          </div>
        </div>

        <div className="max-w-7xl mx-auto px-5 flex gap-1 overflow-x-auto bg-surface-card">
          {[
            { id: "fixtures" as const, label: "Fixtures & Live Scores", icon: CalendarDays },
            { id: "points" as const, label: "Points Table", icon: Trophy },
            { id: "leaders" as const, label: "Tournament Leaders", icon: Award },
            { id: "teams" as const, label: "Teams & PDF Sheets", icon: Users },
          ].map((item) => (
            <button
              key={item.id}
              onClick={() => setTab(item.id)}
              className={clsx(
                "flex items-center gap-2 px-4 py-3 text-sm font-medium border-b-2 transition-colors whitespace-nowrap",
                tab === item.id
                  ? "border-gold text-gold"
                  : "border-transparent text-txt-secondary hover:text-txt-primary"
              )}
            >
              <item.icon size={15} />
              {item.label}
            </button>
          ))}
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-5 py-7 space-y-6">
        {tab === "fixtures" && (
          <div className="space-y-5">
            <div className="flex items-center justify-between flex-wrap gap-3">
              <div className="flex items-center gap-2 flex-wrap">
                {(
                  [
                    { id: "all", label: `All (${matches.length})` },
                    {
                      id: "live",
                      label: `Live (${matches.filter((m) => m.status === "live" || m.status === "innings_break").length})`,
                    },
                    {
                      id: "scheduled",
                      label: `Upcoming (${matches.filter((m) => m.status === "scheduled").length})`,
                    },
                    {
                      id: "completed",
                      label: `Completed (${matches.filter((m) => m.status === "completed").length})`,
                    },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    onClick={() => setStatusFilter(f.id)}
                    className={clsx(
                      "px-3.5 py-1.5 rounded-full text-xs font-medium border transition-colors",
                      statusFilter === f.id
                        ? "border-gold bg-gold/15 text-gold"
                        : "border-border bg-surface-card text-txt-secondary hover:text-txt-primary"
                    )}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            {loading ? (
              <div className="grid gap-4 md:grid-cols-2">
                <div className="skeleton h-48 rounded-2xl" />
                <div className="skeleton h-48 rounded-2xl" />
              </div>
            ) : filteredMatches.length === 0 ? (
              <div className="bg-surface-card border border-border rounded-2xl p-12 text-center">
                <CalendarDays size={40} className="mx-auto mb-3 text-txt-secondary opacity-30" />
                <h2 className="font-display text-2xl tracking-wider text-txt-primary mb-1">
                  NO MATCH FIXTURES YET
                </h2>
                <p className="text-sm text-txt-secondary mb-5">
                  Create tournament fixtures or auto-generate the round-robin schedule inside Scoring Admin.
                </p>
                <Link
                  href="/scoring"
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gold hover:bg-gold-dim text-surface-primary font-display tracking-wider text-sm transition-colors"
                >
                  OPEN SCORING ADMIN
                </Link>
              </div>
            ) : (
              <div className="grid gap-4 md:grid-cols-2">
                {filteredMatches.map((m) => {
                  const teamA = teamMap.get(m.team_a_id);
                  const teamB = teamMap.get(m.team_b_id);
                  const inn1 = innings.find((i) => i.match_id === m.id && i.innings_number === 1);
                  const inn2 = innings.find((i) => i.match_id === m.id && i.innings_number === 2);

                  const scoreForTeam = (teamId: string) => {
                    if (inn1?.batting_team_id === teamId) return inn1;
                    if (inn2?.batting_team_id === teamId) return inn2;
                    return null;
                  };

                  const scoreA = scoreForTeam(m.team_a_id);
                  const scoreB = scoreForTeam(m.team_b_id);
                  const isLive = m.status === "live" || m.status === "innings_break";

                  return (
                    <div
                      key={m.id}
                      onClick={() => setSelectedMatchId(m.id)}
                      className={clsx(
                        "cursor-pointer bg-surface-card border rounded-2xl p-5 hover:border-gold/60 transition-all space-y-4",
                        isLive ? "border-accent-green/60" : "border-border"
                      )}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-mono text-txt-secondary">
                          MATCH #{m.match_number} • {m.stage} • {m.overs_limit} OV
                        </span>
                        <div className="flex items-center gap-2">
                          {m.is_broadcast_featured && (
                            <span className="px-2 py-0.5 rounded-full bg-accent-blue/20 text-accent-blue font-semibold">
                              ON AIR
                            </span>
                          )}
                          <span
                            className={clsx(
                              "px-2.5 py-0.5 rounded-full font-semibold uppercase",
                              m.status === "live"
                                ? "bg-accent-green/20 text-accent-green"
                                : m.status === "innings_break"
                                  ? "bg-amber-100 text-amber-800"
                                  : m.status === "completed"
                                    ? "bg-gold/15 text-gold"
                                    : "bg-surface-secondary text-txt-secondary"
                            )}
                          >
                            {m.status === "innings_break" ? "BREAK" : m.status}
                          </span>
                        </div>
                      </div>

                      <div className="space-y-2.5">
                        {[
                          { team: teamA, score: scoreA, id: m.team_a_id },
                          { team: teamB, score: scoreB, id: m.team_b_id },
                        ].map((row) => (
                          <div
                            key={row.id}
                            className="flex items-center justify-between gap-3"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              {row.team && (
                                <TeamLogo
                                  src={row.team.logo_url}
                                  name={row.team.name}
                                  color={row.team.primary_color}
                                  size="sm"
                                />
                              )}
                              <span
                                className={clsx(
                                  "font-medium truncate",
                                  m.winner_team_id === row.id ? "text-gold" : "text-txt-primary"
                                )}
                              >
                                {row.team?.name ?? "Team"}
                              </span>
                            </div>
                            {row.score ? (
                              <div className="text-right font-mono shrink-0">
                                <span className="text-base font-bold text-txt-primary">
                                  {row.score.total_runs}/{row.score.wickets}
                                </span>
                                <span className="text-xs text-txt-secondary ml-1.5">
                                  ({formatOvers(row.score.legal_balls)})
                                </span>
                              </div>
                            ) : (
                              <span className="text-xs text-txt-secondary font-mono">—</span>
                            )}
                          </div>
                        ))}
                      </div>

                      <div className="pt-3 border-t border-border/60 flex items-center justify-between gap-3 text-xs">
                        <span className="text-txt-secondary truncate">
                          {m.result_summary
                            ? m.result_summary
                            : inn2 && !inn2.is_completed && inn2.target_runs
                              ? (() => {
                                  const eq = computeRequiredRate(
                                    inn2.target_runs,
                                    inn2.total_runs,
                                    inn2.legal_balls,
                                    m.overs_limit
                                  );
                                  return `${teamMap.get(inn2.batting_team_id)?.name ?? "Chase"} need ${eq.runsNeeded} off ${eq.ballsRemaining}b`;
                                })()
                              : m.scheduled_at
                                ? `${new Date(m.scheduled_at).toLocaleString("en-IN", {
                                    dateStyle: "medium",
                                    timeStyle: "short",
                                  })} · ${m.venue}`
                                : m.venue}
                        </span>
                        <span className="inline-flex items-center gap-1 text-gold font-medium shrink-0">
                          Scorecard <ChevronRight size={14} />
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {tab === "points" && (
          <div className="bg-surface-card border border-border rounded-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-border flex items-center justify-between flex-wrap gap-2">
              <h2 className="font-display text-2xl tracking-wider text-gold">
                TOURNAMENT POINTS TABLE
              </h2>
              <span className="text-xs text-txt-secondary">
                Win = 2 pts · Tie/NR = 1 pt · Ranked by Points, then Net Run Rate (NRR)
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-txt-secondary text-left text-xs uppercase tracking-wider">
                    <th className="p-4">#</th>
                    <th className="p-4">Team</th>
                    <th className="p-4 text-right">P</th>
                    <th className="p-4 text-right">W</th>
                    <th className="p-4 text-right">L</th>
                    <th className="p-4 text-right">T/NR</th>
                    <th className="p-4 text-right">NRR</th>
                    <th className="p-4 text-right">PTS</th>
                  </tr>
                </thead>
                <tbody>
                  {pointsRows.map((row, idx) => (
                    <tr
                      key={row.team.id}
                      className="border-b border-border/30 hover:bg-surface-secondary/20"
                    >
                      <td className="p-4 font-mono text-txt-secondary">{idx + 1}</td>
                      <td className="p-4">
                        <div className="flex items-center gap-3">
                          <TeamLogo
                            src={row.team.logo_url}
                            name={row.team.name}
                            color={row.team.primary_color}
                            size="sm"
                          />
                          <span className="font-medium">{row.team.name}</span>
                        </div>
                      </td>
                      <td className="p-4 text-right font-mono">{row.played}</td>
                      <td className="p-4 text-right font-mono text-accent-green">{row.won}</td>
                      <td className="p-4 text-right font-mono text-accent-red">{row.lost}</td>
                      <td className="p-4 text-right font-mono">{row.tiedOrNr}</td>
                      <td
                        className={clsx(
                          "p-4 text-right font-mono",
                          row.nrr >= 0 ? "text-accent-green" : "text-accent-red"
                        )}
                      >
                        {row.nrr >= 0 ? "+" : ""}
                        {row.nrr.toFixed(3)}
                      </td>
                      <td className="p-4 text-right font-mono text-lg font-bold text-gold">
                        {row.points}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === "leaders" && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Top Run Scorers */}
            <div className="bg-surface-card border border-border rounded-2xl overflow-hidden">
              <div className="px-5 py-4 border-b border-border">
                <h2 className="font-display text-2xl tracking-wider text-gold">
                  TOP RUN SCORERS
                </h2>
              </div>
              {battingLeaders.length === 0 ? (
                <p className="p-8 text-center text-sm text-txt-secondary">
                  Batting leaderboard will update as balls are scored.
                </p>
              ) : (
                <div className="divide-y divide-border/40">
                  {battingLeaders.slice(0, 12).map((b, idx) => (
                    <div key={b.playerId} className="flex items-center justify-between px-5 py-3 gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="font-mono text-xs text-txt-secondary w-5">{idx + 1}</span>
                        <PlayerPhoto
                          src={b.photoUrl}
                          alt={b.name}
                          className="w-9 h-9 rounded-lg border border-border shrink-0"
                          iconSize={16}
                        />
                        <div className="min-w-0">
                          <p className="font-medium text-sm truncate">{b.name}</p>
                          <p className="text-[11px] text-txt-secondary truncate">
                            {b.teamName} · {b.innings} inn · HS {b.highest} · SR {b.strikeRate}
                          </p>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="font-mono text-lg font-bold text-gold">{b.runs}</p>
                        <p className="text-[10px] text-txt-secondary font-mono">
                          {b.fours}×4 · {b.sixes}×6
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Top Wicket Takers */}
            <div className="bg-surface-card border border-border rounded-2xl overflow-hidden">
              <div className="px-5 py-4 border-b border-border">
                <h2 className="font-display text-2xl tracking-wider text-accent-green">
                  TOP WICKET TAKERS
                </h2>
              </div>
              {bowlingLeaders.length === 0 ? (
                <p className="p-8 text-center text-sm text-txt-secondary">
                  Bowling leaderboard will update as matches are scored.
                </p>
              ) : (
                <div className="divide-y divide-border/40">
                  {bowlingLeaders.slice(0, 12).map((bw, idx) => (
                    <div key={bw.playerId} className="flex items-center justify-between px-5 py-3 gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="font-mono text-xs text-txt-secondary w-5">{idx + 1}</span>
                        <PlayerPhoto
                          src={bw.photoUrl}
                          alt={bw.name}
                          className="w-9 h-9 rounded-lg border border-border shrink-0"
                          iconSize={16}
                        />
                        <div className="min-w-0">
                          <p className="font-medium text-sm truncate">{bw.name}</p>
                          <p className="text-[11px] text-txt-secondary truncate">
                            {bw.teamName} · {bw.oversDisplay} ov · Econ {bw.economy}
                          </p>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="font-mono text-lg font-bold text-accent-green">
                          {bw.wickets} W
                        </p>
                        <p className="text-[10px] text-txt-secondary font-mono">
                          Best {bw.bestWickets}/{bw.bestRuns}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {tab === "teams" && (
          <div className="space-y-5">
            <div className="flex items-center justify-between flex-wrap gap-3">
              <div>
                <h2 className="font-display text-2xl tracking-wider text-gold">
                  TOURNAMENT TEAMS &amp; OFFICIAL SQUADS
                </h2>
                <p className="text-xs text-txt-secondary">
                  Download any team&apos;s official PDF squad sheet with team logo and player photos.
                </p>
              </div>
              <button
                type="button"
                disabled={isExporting || teamSheets.length === 0}
                onClick={() => exportAllTeamSheets(teamSheets)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-gold/50 text-gold hover:bg-gold/10 text-xs font-semibold transition-colors disabled:opacity-50"
              >
                <Download size={14} />
                {downloadingAll ? "Exporting PDF..." : "Download All Teams (PDF)"}
              </button>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              {teamSheets.map((sheet, idx) => (
                <div
                  key={sheet.id}
                  className="bg-surface-card border border-border rounded-2xl p-5 space-y-3"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <TeamLogo
                        src={sheet.logo_url}
                        name={sheet.name}
                        color={sheet.primary_color}
                        size="md"
                      />
                      <div className="min-w-0">
                        <h3 className="font-display text-xl tracking-wider truncate">
                          {sheet.name}
                        </h3>
                        <p className="text-xs text-txt-secondary">
                          {sheet.players.length} players · Spent {formatPrice(sheet.spent)}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={isExporting}
                      onClick={() => exportTeamSheet(sheet, idx, teamSheets.length)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border text-xs text-txt-secondary hover:border-gold hover:text-gold transition-colors shrink-0 disabled:opacity-50"
                    >
                      <Download size={13} />
                      {downloadingTeamId === sheet.id ? "PDF..." : "Sheet PDF"}
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-border/50">
                    {sheet.players.map((p) => (
                      <div
                        key={p.id}
                        className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-surface-secondary/40 text-xs"
                      >
                        <PlayerPhoto
                          src={p.photo_url}
                          alt={p.name}
                          className="w-7 h-7 rounded-md border border-border/60 shrink-0"
                          iconSize={14}
                        />
                        <div className="min-w-0 flex-1">
                          <p className="font-medium truncate">{p.name}</p>
                          <p className="text-[10px] text-txt-secondary">{p.role}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </main>

      {/* Full Scorecard Modal */}
      {selectedMatch && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4 overflow-y-auto">
          <div className="w-full max-w-4xl bg-surface-card border border-border rounded-2xl p-6 my-8 max-h-[90vh] overflow-y-auto space-y-4">
            <div className="flex items-center justify-between gap-3 border-b border-border pb-3">
              <div>
                <h2 className="font-display text-2xl tracking-wider text-gold">
                  MATCH #{selectedMatch.match_number} SCORECARD
                </h2>
                <p className="text-xs text-txt-secondary">
                  {selectedMatch.title} · {selectedMatch.stage}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedMatchId(null)}
                className="p-2 rounded-lg border border-border text-txt-secondary hover:text-txt-primary"
              >
                <X size={16} />
              </button>
            </div>

            <MatchScorecardView
              match={selectedMatch}
              innings={innings}
              balls={balls}
              teams={teams}
              players={players}
            />
          </div>
        </div>
      )}
    </div>
  );
}
