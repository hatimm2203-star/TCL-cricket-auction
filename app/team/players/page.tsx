"use client";

import { useMemo, useState } from "react";
import { ArrowLeftRight, Search, UserCheck } from "lucide-react";
import TeamPortalShell from "@/components/team-portal/TeamPortalShell";
import { useTeamPortalData } from "@/components/team-portal/useTeamPortalData";
import {
  DataSourceBadge,
  EmptyAnalyticsCard,
  PortalErrorState,
  PortalLoadingState,
} from "@/components/team-portal/PortalStateFeedback";
import type { EnrichedTeamPlayer } from "@/lib/teamPortalAnalytics";

export default function TeamPlayersPage() {
  const [superAdminTeamId, setSuperAdminTeamId] = useState<string | null>(null);
  const { data, loading, error, reload } = useTeamPortalData(superAdminTeamId);

  const [roleFilter, setRoleFilter] = useState<string>("All");
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string>("");
  const [compareAId, setCompareAId] = useState<string>("");
  const [compareBId, setCompareBId] = useState<string>("");

  const myTeam = data?.analytics.myTeam ?? null;
  const squad = useMemo(() => myTeam?.players ?? [], [myTeam]);

  const filtered = useMemo(() => {
    return squad.filter((p) => {
      if (roleFilter !== "All" && p.role !== roleFilter) return false;
      if (search.trim() && !p.name.toLowerCase().includes(search.trim().toLowerCase())) {
        return false;
      }
      return true;
    });
  }, [squad, roleFilter, search]);

  const activePlayer: EnrichedTeamPlayer | null = useMemo(() => {
    return (
      filtered.find((p) => p.id === selectedId) ??
      squad.find((p) => p.id === selectedId) ??
      filtered[0] ??
      squad[0] ??
      null
    );
  }, [filtered, squad, selectedId]);

  const compareA = useMemo(
    () => squad.find((p) => p.id === compareAId) ?? squad[0] ?? null,
    [squad, compareAId]
  );
  const compareB = useMemo(
    () => squad.find((p) => p.id === compareBId) ?? squad[1] ?? squad[0] ?? null,
    [squad, compareBId]
  );

  if (loading && !data) {
    return <PortalLoadingState label="Loading squad player intelligence..." />;
  }
  if (error || !data || !myTeam) {
    return (
      <PortalErrorState
        message={error || "Unable to load player intelligence."}
        onRetry={reload}
      />
    );
  }

  const allTeams = [myTeam, ...data.analytics.opponents].sort((a, b) =>
    a.team.name.localeCompare(b.team.name)
  );

  const hasAnyLivePhase =
    activePlayer &&
    (activePlayer.phases.battingPhases.some((ph) => ph.balls > 0) ||
      activePlayer.phases.bowlingPhases.some((ph) => ph.balls > 0));

  return (
    <TeamPortalShell
      user={data.user}
      team={myTeam}
      allTeamsForSuperAdmin={allTeams}
      selectedTeamOverride={superAdminTeamId}
      onChangeSuperAdminTeam={(id) => {
        setSuperAdminTeamId(id);
        setSelectedId("");
        setCompareAId("");
        setCompareBId("");
      }}
      onRefresh={reload}
    >
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-[#0F172A]">
              Player Intelligence
            </h1>
            <p className="text-sm text-slate-600">
              Analyse batting, bowling, fielding, and phase records across your {myTeam.team.name} squad.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <DataSourceBadge source={data.analytics.tournamentBallCount > 0 ? "live" : "imported"} />
          </div>
        </div>

        {/* Squad Filter + Selector + Active Profile */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left Squad List */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden flex flex-col max-h-[680px]">
            <div className="p-4 border-b border-slate-100 space-y-3">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search squad player..."
                  className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs text-[#0F172A] outline-none focus:bg-white focus:border-blue-500"
                />
              </div>
              <div className="flex flex-wrap gap-1.5">
                {["All", "Batsman", "All-rounder", "Bowler", "Wicket-keeper"].map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setRoleFilter(r)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer transition-colors ${
                      roleFilter === r
                        ? "bg-[#0F172A] text-white border-[#0F172A]"
                        : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>
            </div>

            <div className="overflow-y-auto divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <p className="p-6 text-center text-xs text-slate-500">
                  No matching squad players.
                </p>
              ) : (
                filtered.map((p) => {
                  const selected = activePlayer?.id === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setSelectedId(p.id)}
                      className={`w-full text-left px-4 py-3 flex items-center justify-between gap-3 cursor-pointer transition-colors ${
                        selected ? "bg-blue-50/90" : "hover:bg-slate-50"
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-sm text-[#0F172A] truncate">
                          {p.name}
                        </div>
                        <div className="text-[11px] text-slate-500">{p.role}</div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-xs font-mono font-semibold text-[#0F172A]">
                          {p.live.runs > 0
                            ? `${p.live.runs}R`
                            : p.imported.runs > 0
                              ? `${p.imported.runs}R`
                              : "—"}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500">
                          {p.live.wickets > 0
                            ? `${p.live.wickets}W`
                            : p.imported.wickets > 0
                              ? `${p.imported.wickets}W`
                              : ""}
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Right Player Detail */}
          <div className="lg:col-span-2 space-y-5">
            {!activePlayer ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-6">
                <EmptyAnalyticsCard
                  title="Select a Squad Player"
                  description="Choose a player from your squad roster to inspect batting, bowling, fielding, and phase metrics."
                />
              </div>
            ) : (
              <>
                <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-xs space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
                    <div className="flex items-center gap-3">
                      <div className="w-12 h-12 rounded-2xl bg-slate-100 border border-slate-200 flex items-center justify-center overflow-hidden">
                        {activePlayer.photoUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={activePlayer.photoUrl}
                            alt={activePlayer.name}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <UserCheck className="w-5 h-5 text-slate-500" />
                        )}
                      </div>
                      <div>
                        <h2 className="text-lg sm:text-xl font-bold text-[#0F172A]">
                          {activePlayer.name}
                        </h2>
                        <p className="text-xs text-slate-500">
                          {activePlayer.role}
                          {activePlayer.battingStyle ? ` · ${activePlayer.battingStyle}` : ""}
                          {activePlayer.bowlingStyle ? ` · ${activePlayer.bowlingStyle}` : ""}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      <DataSourceBadge
                        source={
                          activePlayer.hasLiveData
                            ? "live"
                            : activePlayer.hasImportedStats
                              ? "imported"
                              : "empty"
                        }
                      />
                    </div>
                  </div>

                  {/* Observed TCL Match Metrics vs Imported Career Metrics */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {/* Batting */}
                    <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-4 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold uppercase tracking-wider text-blue-700">
                          Batting Profile
                        </span>
                        <span className="text-[11px] text-slate-500">
                          {activePlayer.hasLiveData ? "TCL + Career" : "Career Reference"}
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-2 text-center">
                        <div className="bg-white rounded-lg p-2.5 border border-slate-200/70">
                          <div className="text-[10px] text-slate-500 uppercase">TCL Runs</div>
                          <div className="text-base font-bold text-[#0F172A]">
                            {activePlayer.live.balls > 0 ? activePlayer.live.runs : "—"}
                          </div>
                        </div>
                        <div className="bg-white rounded-lg p-2.5 border border-slate-200/70">
                          <div className="text-[10px] text-slate-500 uppercase">TCL SR</div>
                          <div className="text-base font-bold text-[#0F172A]">
                            {activePlayer.live.balls > 0
                              ? activePlayer.live.strikeRate.toFixed(1)
                              : "—"}
                          </div>
                        </div>
                        <div className="bg-white rounded-lg p-2.5 border border-slate-200/70">
                          <div className="text-[10px] text-slate-500 uppercase">4s / 6s</div>
                          <div className="text-base font-bold text-[#0F172A]">
                            {activePlayer.live.balls > 0
                              ? `${activePlayer.live.fours}/${activePlayer.live.sixes}`
                              : "—"}
                          </div>
                        </div>
                      </div>

                      <div className="pt-2 border-t border-slate-200/80 grid grid-cols-2 gap-y-1.5 text-xs">
                        <span className="text-slate-500">Career Matches:</span>
                        <span className="text-right font-semibold">
                          {activePlayer.imported.matches || "—"}
                        </span>
                        <span className="text-slate-500">Career Runs / HS:</span>
                        <span className="text-right font-semibold">
                          {activePlayer.imported.runs > 0
                            ? `${activePlayer.imported.runs} (HS ${activePlayer.imported.highest})`
                            : "—"}
                        </span>
                        <span className="text-slate-500">Career Avg / SR:</span>
                        <span className="text-right font-semibold">
                          {activePlayer.imported.runs > 0
                            ? `${activePlayer.imported.average.toFixed(1)} / ${activePlayer.imported.strikeRate.toFixed(1)}`
                            : "—"}
                        </span>
                      </div>
                    </div>

                    {/* Bowling */}
                    <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-4 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                          Bowling &amp; Fielding
                        </span>
                        <span className="text-[11px] text-slate-500">
                          {activePlayer.live.legalBalls > 0 ? "TCL + Career" : "Career Reference"}
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-2 text-center">
                        <div className="bg-white rounded-lg p-2.5 border border-slate-200/70">
                          <div className="text-[10px] text-slate-500 uppercase">TCL Overs</div>
                          <div className="text-base font-bold text-[#0F172A]">
                            {activePlayer.live.legalBalls > 0
                              ? activePlayer.live.oversDisplay
                              : "—"}
                          </div>
                        </div>
                        <div className="bg-white rounded-lg p-2.5 border border-slate-200/70">
                          <div className="text-[10px] text-slate-500 uppercase">TCL Wkts</div>
                          <div className="text-base font-bold text-[#0F172A]">
                            {activePlayer.live.legalBalls > 0 ? activePlayer.live.wickets : "—"}
                          </div>
                        </div>
                        <div className="bg-white rounded-lg p-2.5 border border-slate-200/70">
                          <div className="text-[10px] text-slate-500 uppercase">TCL Econ</div>
                          <div className="text-base font-bold text-[#0F172A]">
                            {activePlayer.live.legalBalls > 0
                              ? activePlayer.live.economy.toFixed(2)
                              : "—"}
                          </div>
                        </div>
                      </div>

                      <div className="pt-2 border-t border-slate-200/80 grid grid-cols-2 gap-y-1.5 text-xs">
                        <span className="text-slate-500">Career Wkts / Best:</span>
                        <span className="text-right font-semibold">
                          {activePlayer.imported.wickets > 0
                            ? `${activePlayer.imported.wickets} (${activePlayer.imported.bestBowling})`
                            : "—"}
                        </span>
                        <span className="text-slate-500">Career Economy:</span>
                        <span className="text-right font-semibold">
                          {activePlayer.imported.economy > 0
                            ? activePlayer.imported.economy.toFixed(2)
                            : "—"}
                        </span>
                        <span className="text-slate-500">Catches / Run Outs:</span>
                        <span className="text-right font-semibold">
                          {activePlayer.live.catches + activePlayer.imported.catches} /{" "}
                          {activePlayer.live.runOuts + activePlayer.imported.runOuts}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Match Phase Splits (Observed Ball-by-Ball Only) */}
                  <div className="space-y-3">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      Performance by Match Phase (Observed TCL Ball-by-Ball)
                    </h3>
                    {!hasAnyLivePhase ? (
                      <EmptyAnalyticsCard
                        title="No Phase Data Yet for This Player"
                        description="Phase splits (Powerplay, Middle, and Death overs) require live TCL ball-by-ball scoring data. Imported CricHeroes career profiles only store aggregate career totals."
                      />
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="rounded-xl border border-slate-200 p-3.5 space-y-2">
                          <div className="text-xs font-bold text-[#0F172A]">
                            Batting Phases
                          </div>
                          {activePlayer.phases.battingPhases.map((ph) => (
                            <div
                              key={ph.phase}
                              className="flex items-center justify-between text-xs py-1 border-b border-slate-100 last:border-0"
                            >
                              <span className="text-slate-600">{ph.phase}</span>
                              <span className="font-mono font-semibold text-[#0F172A]">
                                {ph.balls > 0
                                  ? `${ph.runs} runs (${ph.balls}b · RR ${ph.runRate})`
                                  : "—"}
                              </span>
                            </div>
                          ))}
                        </div>
                        <div className="rounded-xl border border-slate-200 p-3.5 space-y-2">
                          <div className="text-xs font-bold text-[#0F172A]">
                            Bowling Phases
                          </div>
                          {activePlayer.phases.bowlingPhases.map((ph) => (
                            <div
                              key={ph.phase}
                              className="flex items-center justify-between text-xs py-1 border-b border-slate-100 last:border-0"
                            >
                              <span className="text-slate-600">{ph.phase}</span>
                              <span className="font-mono font-semibold text-[#0F172A]">
                                {ph.balls > 0
                                  ? `${ph.wickets}W / ${ph.runs}R (${ph.balls}b · Econ ${ph.runRate})`
                                  : "—"}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>

        {/* Squad Player vs Player Comparison */}
        {squad.length >= 2 && compareA && compareB && (
          <section className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <ArrowLeftRight className="w-4 h-4 text-blue-600" />
                <h2 className="font-bold text-base text-[#0F172A]">
                  Intra-Squad Player Comparison
                </h2>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <select
                  value={compareA.id}
                  onChange={(e) => setCompareAId(e.target.value)}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 font-semibold text-[#0F172A]"
                >
                  {squad.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.role})
                    </option>
                  ))}
                </select>
                <span className="text-slate-400 font-bold">vs</span>
                <select
                  value={compareB.id}
                  onChange={(e) => setCompareBId(e.target.value)}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 font-semibold text-[#0F172A]"
                >
                  {squad.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.role})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
              {[
                {
                  label: "Total Runs (TCL + Career)",
                  valA: compareA.live.runs + compareA.imported.runs,
                  valB: compareB.live.runs + compareB.imported.runs,
                  fmt: (n: number) => `${n}`,
                },
                {
                  label: "Strike Rate",
                  valA: compareA.live.balls > 0 ? compareA.live.strikeRate : compareA.imported.strikeRate,
                  valB: compareB.live.balls > 0 ? compareB.live.strikeRate : compareB.imported.strikeRate,
                  fmt: (n: number) => (n > 0 ? n.toFixed(1) : "—"),
                },
                {
                  label: "Total Wickets (TCL + Career)",
                  valA: compareA.live.wickets + compareA.imported.wickets,
                  valB: compareB.live.wickets + compareB.imported.wickets,
                  fmt: (n: number) => `${n}`,
                },
                {
                  label: "Economy Rate (Lower = Better)",
                  valA: compareA.live.legalBalls > 0 ? compareA.live.economy : compareA.imported.economy,
                  valB: compareB.live.legalBalls > 0 ? compareB.live.economy : compareB.imported.economy,
                  fmt: (n: number) => (n > 0 ? n.toFixed(2) : "—"),
                },
              ].map((m) => {
                const maxVal = Math.max(1, m.valA, m.valB);
                return (
                  <div
                    key={m.label}
                    className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-2"
                  >
                    <div className="text-[11px] font-semibold text-slate-500">
                      {m.label}
                    </div>
                    <div className="space-y-1.5 text-xs">
                      <div className="flex justify-between font-semibold text-[#0F172A]">
                        <span className="truncate max-w-[130px]">{compareA.name}</span>
                        <span>{m.fmt(m.valA)}</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-slate-200 overflow-hidden">
                        <div
                          className="h-full bg-blue-600 rounded-full"
                          style={{ width: `${(m.valA / maxVal) * 100}%` }}
                        />
                      </div>
                      <div className="flex justify-between font-semibold text-[#0F172A] pt-1">
                        <span className="truncate max-w-[130px]">{compareB.name}</span>
                        <span>{m.fmt(m.valB)}</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-slate-200 overflow-hidden">
                        <div
                          className="h-full bg-emerald-600 rounded-full"
                          style={{ width: `${(m.valB / maxVal) * 100}%` }}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}
      </div>
    </TeamPortalShell>
  );
}
