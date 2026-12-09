"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Award,
  CalendarDays,
  Crosshair,
  ShieldCheck,
  TrendingUp,
  Users,
  Wallet,
} from "lucide-react";
import TeamPortalShell from "@/components/team-portal/TeamPortalShell";
import { useTeamPortalData } from "@/components/team-portal/useTeamPortalData";
import {
  DataSourceBadge,
  EmptyAnalyticsCard,
  PortalErrorState,
  PortalLoadingState,
} from "@/components/team-portal/PortalStateFeedback";
import { formatPrice } from "@/lib/formatPrice";

export default function TeamOverviewPage() {
  const [superAdminTeamId, setSuperAdminTeamId] = useState<string | null>(null);
  const { data, loading, error, reload } = useTeamPortalData(superAdminTeamId);

  if (loading && !data) {
    return <PortalLoadingState label="Loading your team overview..." />;
  }
  if (error || !data || !data.analytics.myTeam) {
    return (
      <PortalErrorState
        message={error || "No assigned team profile was found for your account."}
        onRetry={reload}
      />
    );
  }

  const myTeam = data.analytics.myTeam;
  const allTeams = [myTeam, ...data.analytics.opponents].sort((a, b) =>
    a.team.name.localeCompare(b.team.name)
  );

  const standings = myTeam.standings;
  const topBatters = myTeam.topBatters.slice(0, 4);
  const topBowlers = myTeam.topBowlers.slice(0, 4);

  return (
    <TeamPortalShell
      user={data.user}
      team={myTeam}
      allTeamsForSuperAdmin={allTeams}
      selectedTeamOverride={superAdminTeamId}
      onChangeSuperAdminTeam={(id) => setSuperAdminTeamId(id)}
      onRefresh={reload}
    >
      <div className="space-y-6">
        {/* Team Hero Banner */}
        <section className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-xs">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex items-start gap-4">
              <div
                className="w-14 h-14 rounded-2xl flex items-center justify-center text-white font-bold text-lg shadow-sm shrink-0 overflow-hidden border border-slate-200"
                style={{ backgroundColor: myTeam.team.primary_color || "#1E3A8A" }}
              >
                {myTeam.team.logo_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={myTeam.team.logo_url}
                    alt={myTeam.team.name}
                    className="w-full h-full object-cover bg-white"
                  />
                ) : (
                  myTeam.team.name.slice(0, 2).toUpperCase()
                )}
              </div>
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-xl sm:text-2xl font-bold text-[#0F172A]">
                    {myTeam.team.name}
                  </h1>
                  <DataSourceBadge
                    source={
                      myTeam.hasTournamentBallData
                        ? "live"
                        : myTeam.hasImportedCareerData
                          ? "imported"
                          : "empty"
                    }
                  />
                </div>
                <p className="text-sm text-slate-600">
                  {myTeam.team.captain_name
                    ? `Captain: ${myTeam.team.captain_name} · `
                    : ""}
                  {myTeam.squadCount} Squad Players · Auction Purse Used:{" "}
                  <span className="font-semibold text-[#0F172A]">
                    {formatPrice(myTeam.budgetSpent)}
                  </span>
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <Link
                href="/team/players"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors shadow-xs"
              >
                <Users className="w-3.5 h-3.5" /> Player Intelligence
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
              <Link
                href="/team/opposition"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[#0F172A] text-xs font-semibold transition-colors"
              >
                <Crosshair className="w-3.5 h-3.5 text-emerald-600" /> Scout Opponents
              </Link>
            </div>
          </div>

          {/* Squad Composition Pills */}
          <div className="mt-5 pt-4 border-t border-slate-100 flex flex-wrap items-center gap-2">
            {(
              [
                ["Batsman", myTeam.roleCounts.Batsman, "bg-blue-50 text-blue-700 border-blue-200"],
                ["All-rounder", myTeam.roleCounts["All-rounder"], "bg-emerald-50 text-emerald-700 border-emerald-200"],
                ["Bowler", myTeam.roleCounts.Bowler, "bg-amber-50 text-amber-800 border-amber-200"],
                ["Wicket-keeper", myTeam.roleCounts["Wicket-keeper"], "bg-slate-100 text-slate-700 border-slate-200"],
              ] as const
            ).map(([label, count, cls]) => (
              <span
                key={label}
                className={`px-3 py-1 rounded-full text-xs font-semibold border ${cls}`}
              >
                {label}s: {count}
              </span>
            ))}
          </div>
        </section>

        {/* Top KPI Cards */}
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-2">
            <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-500">
              <span>Batting Strength</span>
              <TrendingUp className="w-4 h-4 text-blue-600" />
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-3xl font-bold text-[#0F172A]">
                {myTeam.battingDepthScore > 0 ? myTeam.battingDepthScore : "—"}
              </span>
              {myTeam.battingDepthScore > 0 && (
                <span className="text-xs font-medium text-slate-500">/ 100 index</span>
              )}
            </div>
            <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
              <div
                className="h-full bg-blue-600 rounded-full transition-all"
                style={{ width: `${myTeam.battingDepthScore}%` }}
              />
            </div>
            <p className="text-[11px] text-slate-500">
              Aggregated from observed TCL runs &amp; imported career batting records.
            </p>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-2">
            <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-500">
              <span>Bowling Strength</span>
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-3xl font-bold text-[#0F172A]">
                {myTeam.bowlingDepthScore > 0 ? myTeam.bowlingDepthScore : "—"}
              </span>
              {myTeam.bowlingDepthScore > 0 && (
                <span className="text-xs font-medium text-slate-500">/ 100 index</span>
              )}
            </div>
            <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
              <div
                className="h-full bg-emerald-600 rounded-full transition-all"
                style={{ width: `${myTeam.bowlingDepthScore}%` }}
              />
            </div>
            <p className="text-[11px] text-slate-500">
              Aggregated from observed TCL wickets &amp; imported bowling economy/wickets.
            </p>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-2">
            <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-500">
              <span>Tournament Standing</span>
              <Award className="w-4 h-4 text-amber-600" />
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-3xl font-bold text-[#0F172A]">
                {standings ? `${standings.points} pts` : "0 pts"}
              </span>
              <span className="text-xs font-medium text-slate-500">
                {standings
                  ? `${standings.won}W - ${standings.lost}L`
                  : "0 completed matches"}
              </span>
            </div>
            <p className="text-xs text-slate-600">
              Net Run Rate:{" "}
              <span className="font-semibold text-[#0F172A]">
                {standings ? (standings.nrr >= 0 ? `+${standings.nrr.toFixed(3)}` : standings.nrr.toFixed(3)) : "0.000"}
              </span>
            </p>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-2">
            <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-500">
              <span>Squad Budget</span>
              <Wallet className="w-4 h-4 text-slate-600" />
            </div>
            <div className="text-3xl font-bold text-[#0F172A]">
              {formatPrice(myTeam.budgetRemaining)}
            </div>
            <p className="text-xs text-slate-600">
              Remaining out of {formatPrice(myTeam.team.budget)} total purse
            </p>
          </div>
        </section>

        {/* Key Performers + Match Activity */}
        <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Top Batters & Bowlers */}
          <div className="lg:col-span-2 grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-bold text-base text-[#0F172A]">
                  Key Batters
                </h2>
                <Link
                  href="/team/players"
                  className="text-xs font-semibold text-blue-600 hover:underline"
                >
                  Full Squad Stats
                </Link>
              </div>
              {topBatters.length === 0 ? (
                <EmptyAnalyticsCard
                  title="No Squad Batters"
                  description="No players are assigned to your squad yet."
                />
              ) : (
                <div className="space-y-2.5">
                  {topBatters.map((p) => {
                    const useLive = p.live.balls > 0;
                    const runs = useLive ? p.live.runs : p.imported.runs;
                    const sr = useLive ? p.live.strikeRate : p.imported.strikeRate;
                    return (
                      <div
                        key={p.id}
                        className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 border border-slate-100"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-sm text-[#0F172A] truncate">
                            {p.name}
                          </div>
                          <div className="flex items-center gap-2 mt-0.5">
                            <span className="text-[11px] text-slate-500">{p.role}</span>
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-white border border-slate-200 text-slate-600">
                              {useLive ? "TCL Live" : p.hasImportedStats ? "Career" : "No Stats"}
                            </span>
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-sm font-bold text-[#0F172A]">
                            {runs > 0 ? `${runs} runs` : "—"}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {sr > 0 ? `SR ${sr.toFixed(1)}` : "SR —"}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-bold text-base text-[#0F172A]">
                  Key Bowlers
                </h2>
                <Link
                  href="/team/players"
                  className="text-xs font-semibold text-blue-600 hover:underline"
                >
                  Compare Bowlers
                </Link>
              </div>
              {topBowlers.length === 0 ? (
                <EmptyAnalyticsCard
                  title="No Squad Bowlers"
                  description="No players are assigned to your squad yet."
                />
              ) : (
                <div className="space-y-2.5">
                  {topBowlers.map((p) => {
                    const useLive = p.live.legalBalls > 0;
                    const wkts = useLive ? p.live.wickets : p.imported.wickets;
                    const econ = useLive ? p.live.economy : p.imported.economy;
                    return (
                      <div
                        key={p.id}
                        className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 border border-slate-100"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-sm text-[#0F172A] truncate">
                            {p.name}
                          </div>
                          <div className="flex items-center gap-2 mt-0.5">
                            <span className="text-[11px] text-slate-500">{p.role}</span>
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-white border border-slate-200 text-slate-600">
                              {useLive ? "TCL Live" : p.hasImportedStats ? "Career" : "No Stats"}
                            </span>
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-sm font-bold text-[#0F172A]">
                            {wkts > 0 ? `${wkts} wkts` : "—"}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {econ > 0 ? `Econ ${econ.toFixed(2)}` : "Econ —"}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Matches & Recent Results */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-base text-[#0F172A] flex items-center gap-2">
                <CalendarDays className="w-4 h-4 text-blue-600" />
                Team Fixtures &amp; Results
              </h2>
            </div>

            {myTeam.recentMatches.length === 0 ? (
              <EmptyAnalyticsCard
                title="No Matches Recorded Yet"
                description="Once matches involving your team are scheduled or scored in TCL, match results and phase breakdowns will appear here automatically."
              />
            ) : (
              <div className="space-y-2.5">
                {myTeam.recentMatches.map(({ match, opponentName, resultLabel, scoreline }) => (
                  <div
                    key={match.id}
                    className="p-3.5 rounded-xl border border-slate-200 bg-slate-50 space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#0F172A]">
                        Match #{match.match_number} vs {opponentName}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                          resultLabel === "WON"
                            ? "bg-emerald-100 text-emerald-800"
                            : resultLabel === "LIVE"
                              ? "bg-amber-100 text-amber-800"
                              : "bg-slate-200 text-slate-700"
                        }`}
                      >
                        {resultLabel}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600">{scoreline}</p>
                    <p className="text-[11px] text-slate-400">{match.venue}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Full Squad Roster Table */}
        <section className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-bold text-base text-[#0F172A]">
                Squad Roster ({myTeam.squadCount})
              </h2>
              <p className="text-xs text-slate-500">
                Complete player list with observed TCL match totals and imported CricHeroes career baselines.
              </p>
            </div>
            <Link
              href="/team/players"
              className="text-xs font-semibold text-blue-600 hover:underline"
            >
              Inspect Players &amp; Compare →
            </Link>
          </div>

          {myTeam.players.length === 0 ? (
            <div className="p-6">
              <EmptyAnalyticsCard
                title="No Players Assigned"
                description="Your squad does not have any assigned players in the database yet."
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    <th className="py-3 px-4">Player</th>
                    <th className="py-3 px-3">Role</th>
                    <th className="py-3 px-3 text-right">TCL Runs</th>
                    <th className="py-3 px-3 text-right">TCL Wkts</th>
                    <th className="py-3 px-3 text-right">Career Matches</th>
                    <th className="py-3 px-3 text-right">Career Runs (SR)</th>
                    <th className="py-3 px-3 text-right">Career Wkts (Econ)</th>
                    <th className="py-3 px-4 text-right">Auction Value</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {myTeam.players.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4 font-semibold text-[#0F172A]">
                        {p.name}
                      </td>
                      <td className="py-3 px-3 text-xs text-slate-600">{p.role}</td>
                      <td className="py-3 px-3 text-right font-mono text-xs">
                        {p.live.balls > 0 ? `${p.live.runs} (${p.live.balls}b)` : "—"}
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-xs">
                        {p.live.legalBalls > 0 ? `${p.live.wickets} (${p.live.oversDisplay})` : "—"}
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-xs text-slate-600">
                        {p.imported.matches > 0 ? p.imported.matches : "—"}
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-xs text-slate-700">
                        {p.imported.runs > 0
                          ? `${p.imported.runs} (${p.imported.strikeRate.toFixed(1)})`
                          : "—"}
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-xs text-slate-700">
                        {p.imported.wickets > 0
                          ? `${p.imported.wickets} (${p.imported.economy.toFixed(2)})`
                          : "—"}
                      </td>
                      <td className="py-3 px-4 text-right text-xs font-semibold text-slate-700">
                        {formatPrice(p.soldPrice)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </TeamPortalShell>
  );
}
