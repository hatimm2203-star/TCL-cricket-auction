"use client";

import React, { useMemo, useState } from "react";
import { Lock, Plus, Swords, Trash2 } from "lucide-react";
import TeamPortalShell from "@/components/team-portal/TeamPortalShell";
import { useTeamPortalData } from "@/components/team-portal/useTeamPortalData";
import {
  DataSourceBadge,
  EmptyAnalyticsCard,
  PortalErrorState,
  PortalLoadingState,
} from "@/components/team-portal/PortalStateFeedback";
import type { ScoutingNoteCategory } from "@/types";

export default function TeamOppositionPage() {
  const [superAdminTeamId, setSuperAdminTeamId] = useState<string | null>(null);
  const { data, loading, error, reload } = useTeamPortalData(superAdminTeamId);

  const [selectedOppId, setSelectedOppId] = useState<string>("");
  const [noteTitle, setNoteTitle] = useState("");
  const [noteCategory, setNoteCategory] = useState<ScoutingNoteCategory>("gameplan");
  const [notePlayerId, setNotePlayerId] = useState("");
  const [noteBody, setNoteBody] = useState("");
  const [savingNote, setSavingNote] = useState(false);
  const [noteError, setNoteError] = useState<string | null>(null);

  const myTeam = data?.analytics.myTeam ?? null;
  const opponents = useMemo(() => data?.analytics.opponents ?? [], [data]);
  const selectedOpp = useMemo(() => {
    return (
      opponents.find((o) => o.team.id === selectedOppId) ?? opponents[0] ?? null
    );
  }, [opponents, selectedOppId]);

  const oppMatchups = useMemo(() => {
    if (!myTeam || !selectedOpp || !data) return [];
    const myIds = new Set(myTeam.players.map((p) => p.id));
    const oppIds = new Set(selectedOpp.players.map((p) => p.id));
    return data.analytics.matchups
      .filter(
        (m) =>
          (myIds.has(m.batterId) && oppIds.has(m.bowlerId)) ||
          (oppIds.has(m.batterId) && myIds.has(m.bowlerId))
      )
      .sort((a, b) => b.balls - a.balls);
  }, [myTeam, selectedOpp, data]);

  const scopedNotes = useMemo(() => {
    if (!data || !selectedOpp) return [];
    return data.scoutingNotes.filter(
      (n) => !n.targetTeamId || n.targetTeamId === selectedOpp.team.id
    );
  }, [data, selectedOpp]);

  const handleSaveNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOpp || !myTeam) return;
    setSavingNote(true);
    setNoteError(null);
    try {
      const res = await fetch("/api/team/notes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: noteTitle,
          note: noteBody,
          category: noteCategory,
          targetTeamId: selectedOpp.team.id,
          targetPlayerId: notePlayerId || null,
          ownerTeamId:
            data?.user.role === "super_admin" ? myTeam.team.id : undefined,
        }),
      });
      const body = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
      };
      if (!res.ok || !body.ok) {
        setNoteError(body.error || "Failed to save private scouting note");
        return;
      }
      setNoteTitle("");
      setNoteBody("");
      setNotePlayerId("");
      await reload();
    } catch {
      setNoteError("Network error while saving note");
    } finally {
      setSavingNote(false);
    }
  };

  const handleDeleteNote = async (id: string) => {
    const res = await fetch(`/api/team/notes?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    if (res.ok) {
      await reload();
    }
  };

  if (loading && !data) {
    return <PortalLoadingState label="Loading opposition scouting..." />;
  }
  if (error || !data || !myTeam) {
    return (
      <PortalErrorState
        message={error || "Unable to load opposition analysis."}
        onRetry={reload}
      />
    );
  }

  const allTeams = [myTeam, ...opponents].sort((a, b) =>
    a.team.name.localeCompare(b.team.name)
  );

  return (
    <TeamPortalShell
      user={data.user}
      team={myTeam}
      allTeamsForSuperAdmin={allTeams}
      selectedTeamOverride={superAdminTeamId}
      onChangeSuperAdminTeam={(id) => {
        setSuperAdminTeamId(id);
        setSelectedOppId("");
      }}
      onRefresh={reload}
    >
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-[#0F172A]">
              Opposition Analysis
            </h1>
            <p className="text-sm text-slate-600">
              Scout public opponent squad metrics and keep private tactical scouting notes isolated to{" "}
              <span className="font-semibold text-[#0F172A]">{myTeam.team.name}</span>.
            </p>
          </div>
          <DataSourceBadge
            source={data.analytics.tournamentBallCount > 0 ? "live" : "imported"}
          />
        </div>

        {/* Opponent Selector Strip */}
        <div className="flex flex-wrap gap-2">
          {opponents.map((opp) => {
            const active = selectedOpp?.team.id === opp.team.id;
            return (
              <button
                key={opp.team.id}
                type="button"
                onClick={() => setSelectedOppId(opp.team.id)}
                className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border text-xs font-semibold cursor-pointer transition-all ${
                  active
                    ? "bg-[#0F172A] text-white border-[#0F172A] shadow-sm"
                    : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                }`}
              >
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: opp.team.primary_color || "#64748B" }}
                />
                <span>{opp.team.name}</span>
                <span className={`text-[11px] ${active ? "text-slate-300" : "text-slate-400"}`}>
                  ({opp.squadCount})
                </span>
              </button>
            );
          })}
        </div>

        {!selectedOpp ? (
          <EmptyAnalyticsCard
            title="No Opponents Available"
            description="No opposing teams exist in the tournament database yet."
          />
        ) : (
          <>
            {/* Opponent Summary Bar */}
            <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
                <div className="text-xs font-semibold text-slate-500 uppercase">
                  Opponent Batting Depth
                </div>
                <div className="text-2xl font-bold text-[#0F172A] mt-1">
                  {selectedOpp.battingDepthScore > 0 ? `${selectedOpp.battingDepthScore}/100` : "—"}
                </div>
                <div className="text-[11px] text-slate-500 mt-1">
                  {selectedOpp.roleCounts.Batsman} Batters · {selectedOpp.roleCounts["All-rounder"]} AR
                </div>
              </div>
              <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
                <div className="text-xs font-semibold text-slate-500 uppercase">
                  Opponent Bowling Depth
                </div>
                <div className="text-2xl font-bold text-[#0F172A] mt-1">
                  {selectedOpp.bowlingDepthScore > 0 ? `${selectedOpp.bowlingDepthScore}/100` : "—"}
                </div>
                <div className="text-[11px] text-slate-500 mt-1">
                  {selectedOpp.roleCounts.Bowler} Bowlers · {selectedOpp.roleCounts["All-rounder"]} AR
                </div>
              </div>
              <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
                <div className="text-xs font-semibold text-slate-500 uppercase">
                  Tournament Points / NRR
                </div>
                <div className="text-2xl font-bold text-[#0F172A] mt-1">
                  {selectedOpp.standings ? `${selectedOpp.standings.points} pts` : "0 pts"}
                </div>
                <div className="text-[11px] text-slate-500 mt-1">
                  NRR:{" "}
                  {selectedOpp.standings
                    ? selectedOpp.standings.nrr.toFixed(3)
                    : "0.000"}
                </div>
              </div>
              <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
                <div className="text-xs font-semibold text-slate-500 uppercase">
                  Squad Size
                </div>
                <div className="text-2xl font-bold text-[#0F172A] mt-1">
                  {selectedOpp.squadCount}
                </div>
                <div className="text-[11px] text-slate-500 mt-1">
                  {selectedOpp.team.captain_name
                    ? `Captain: ${selectedOpp.team.captain_name}`
                    : "Public tournament squad"}
                </div>
              </div>
            </section>

            {/* Strongest Opponent Batters & Bowlers */}
            <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="font-bold text-base text-[#0F172A]">
                    Strongest {selectedOpp.team.name} Batters
                  </h2>
                  <span className="text-[11px] text-slate-500">Top 5 by Runs</span>
                </div>
                <div className="space-y-2">
                  {selectedOpp.topBatters.slice(0, 5).map((p) => {
                    const live = p.live.balls > 0;
                    const runs = live ? p.live.runs : p.imported.runs;
                    const sr = live ? p.live.strikeRate : p.imported.strikeRate;
                    return (
                      <div
                        key={p.id}
                        className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-100"
                      >
                        <div>
                          <div className="font-semibold text-sm text-[#0F172A]">
                            {p.name}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {p.role} · {live ? "TCL Live" : p.hasImportedStats ? "Imported Career" : "No Stats"}
                          </div>
                        </div>
                        <div className="text-right font-mono text-xs">
                          <div className="font-bold text-[#0F172A]">
                            {runs > 0 ? `${runs} runs` : "—"}
                          </div>
                          <div className="text-slate-500">
                            {sr > 0 ? `SR ${sr.toFixed(1)}` : "SR —"}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="font-bold text-base text-[#0F172A]">
                    Most Effective {selectedOpp.team.name} Bowlers
                  </h2>
                  <span className="text-[11px] text-slate-500">Top 5 by Wickets</span>
                </div>
                <div className="space-y-2">
                  {selectedOpp.topBowlers.slice(0, 5).map((p) => {
                    const live = p.live.legalBalls > 0;
                    const wkts = live ? p.live.wickets : p.imported.wickets;
                    const econ = live ? p.live.economy : p.imported.economy;
                    return (
                      <div
                        key={p.id}
                        className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-100"
                      >
                        <div>
                          <div className="font-semibold text-sm text-[#0F172A]">
                            {p.name}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {p.role} · {live ? "TCL Live" : p.hasImportedStats ? "Imported Career" : "No Stats"}
                          </div>
                        </div>
                        <div className="text-right font-mono text-xs">
                          <div className="font-bold text-[#0F172A]">
                            {wkts > 0 ? `${wkts} wkts` : "—"}
                          </div>
                          <div className="text-slate-500">
                            {econ > 0 ? `Econ ${econ.toFixed(2)}` : "Econ —"}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </section>

            {/* Phase Performance & Head-to-Head Matchups */}
            <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3">
                <h2 className="font-bold text-base text-[#0F172A]">
                  Opposition Phase Performance (Observed TCL)
                </h2>
                {!selectedOpp.hasTournamentBallData ? (
                  <EmptyAnalyticsCard
                    title="No TCL Ball-by-Ball Phase Data"
                    description={`${selectedOpp.team.name} has no recorded deliveries in TCL matches yet. Phase scoring (Powerplay, Middle, Death) populates automatically as matches are scored.`}
                  />
                ) : (
                  <div className="space-y-4">
                    <div>
                      <div className="text-xs font-bold uppercase text-blue-700 mb-2">
                        Batting Phases
                      </div>
                      <div className="space-y-1.5">
                        {selectedOpp.teamBattingPhases.map((ph) => (
                          <div
                            key={ph.phase}
                            className="flex items-center justify-between p-2.5 rounded-lg bg-slate-50 text-xs"
                          >
                            <span className="font-medium text-slate-700">{ph.phase}</span>
                            <span className="font-mono font-semibold text-[#0F172A]">
                              {ph.balls > 0
                                ? `${ph.runs}/${ph.wickets} (${ph.balls}b · RR ${ph.runRate})`
                                : "—"}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs font-bold uppercase text-emerald-700 mb-2">
                        Bowling Phases
                      </div>
                      <div className="space-y-1.5">
                        {selectedOpp.teamBowlingPhases.map((ph) => (
                          <div
                            key={ph.phase}
                            className="flex items-center justify-between p-2.5 rounded-lg bg-slate-50 text-xs"
                          >
                            <span className="font-medium text-slate-700">{ph.phase}</span>
                            <span className="font-mono font-semibold text-[#0F172A]">
                              {ph.balls > 0
                                ? `${ph.wickets}W for ${ph.runs} (${ph.balls}b · Econ ${ph.runRate})`
                                : "—"}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3">
                <h2 className="font-bold text-base text-[#0F172A] flex items-center gap-2">
                  <Swords className="w-4 h-4 text-amber-600" />
                  Batter vs Bowler Matchups (Observed TCL)
                </h2>
                {oppMatchups.length === 0 ? (
                  <EmptyAnalyticsCard
                    title="No Direct Matchups Recorded"
                    description={`No head-to-head deliveries between ${myTeam.team.name} and ${selectedOpp.team.name} have been scored in TCL matches yet.`}
                  />
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead>
                        <tr className="border-b border-slate-200 text-slate-500 uppercase">
                          <th className="py-2 pr-2">Batter</th>
                          <th className="py-2 pr-2">Bowler</th>
                          <th className="py-2 text-right">Runs (Balls)</th>
                          <th className="py-2 text-right">Out</th>
                          <th className="py-2 text-right">SR</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {oppMatchups.map((m) => (
                          <tr key={`${m.batterId}-${m.bowlerId}`}>
                            <td className="py-2 pr-2 font-semibold text-[#0F172A]">{m.batterName}</td>
                            <td className="py-2 pr-2 text-slate-600">{m.bowlerName}</td>
                            <td className="py-2 text-right font-mono">{m.runs} ({m.balls})</td>
                            <td className="py-2 text-right font-mono">{m.dismissals}</td>
                            <td className="py-2 text-right font-mono">{m.strikeRate.toFixed(1)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </section>

            {/* Private Team Scouting Notes (Strictly RLS-Isolated per Team) */}
            <section className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-xs space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-bold text-base text-[#0F172A] flex items-center gap-2">
                    <Lock className="w-4 h-4 text-emerald-600" />
                    Private Team Scouting Notes
                  </h2>
                  <p className="text-xs text-slate-500">
                    Visible only to {myTeam.team.name}. Other teams cannot read or access these strategy notes.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <form onSubmit={handleSaveNote} className="space-y-3 bg-slate-50 p-4 rounded-xl border border-slate-200">
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-600">
                    Add Scouting Note vs {selectedOpp.team.name}
                  </div>
                  {noteError && (
                    <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs">
                      {noteError}
                    </div>
                  )}
                  <input
                    type="text"
                    required
                    value={noteTitle}
                    onChange={(e) => setNoteTitle(e.target.value)}
                    placeholder="Note title (e.g. Powerplay plan vs opener)"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs text-[#0F172A]"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={noteCategory}
                      onChange={(e) => setNoteCategory(e.target.value as ScoutingNoteCategory)}
                      className="px-2.5 py-2 rounded-lg border border-slate-200 bg-white text-xs text-[#0F172A]"
                    >
                      <option value="gameplan">Gameplan</option>
                      <option value="batting">Batting Weakness</option>
                      <option value="bowling">Bowling Plan</option>
                      <option value="matchup">Matchup</option>
                      <option value="general">General</option>
                    </select>
                    <select
                      value={notePlayerId}
                      onChange={(e) => setNotePlayerId(e.target.value)}
                      className="px-2.5 py-2 rounded-lg border border-slate-200 bg-white text-xs text-[#0F172A]"
                    >
                      <option value="">Whole Team</option>
                      {selectedOpp.players.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <textarea
                    required
                    rows={3}
                    value={noteBody}
                    onChange={(e) => setNoteBody(e.target.value)}
                    placeholder="Record tactical notes, target zones, or matchup observations..."
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs text-[#0F172A]"
                  />
                  <button
                    type="submit"
                    disabled={savingNote}
                    className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-[#0F172A] hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    {savingNote ? "Saving Note..." : "Save Private Note"}
                  </button>
                </form>

                <div className="lg:col-span-2 space-y-2.5">
                  {scopedNotes.length === 0 ? (
                    <EmptyAnalyticsCard
                      title={`No Private Notes for ${selectedOpp.team.name} Yet`}
                      description="Use the form on the left to store confidential matchup observations or gameplans for your captains and coaches."
                    />
                  ) : (
                    scopedNotes.map((n) => (
                      <div
                        key={n.id}
                        className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 flex items-start justify-between gap-3"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-bold text-sm text-[#0F172A]">
                              {n.title}
                            </span>
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase bg-blue-50 text-blue-700 border border-blue-200">
                              {n.category}
                            </span>
                            {n.targetPlayerName && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                                {n.targetPlayerName}
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-600 whitespace-pre-wrap">
                            {n.note}
                          </p>
                          <p className="text-[11px] text-slate-400">
                            Added by {n.createdByName || "Team Staff"} ·{" "}
                            {new Date(n.createdAt).toLocaleString()}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeleteNote(n.id)}
                          title="Delete note"
                          className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </section>
          </>
        )}
      </div>
    </TeamPortalShell>
  );
}
