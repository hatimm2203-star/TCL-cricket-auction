"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import clsx from "clsx";
import { toast } from "sonner";
import {
  Award,
  BarChart3,
  CalendarDays,
  ChevronRight,
  Download,
  Lock,
  LogOut,
  Radio,
  Search,
  Shield,
  Trophy,
  UserCircle,
  Users,
  X,
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useLiveMatches } from "@/lib/useLiveMatchData";
import {
  computeHistoricalPlayerStats,
  computePointsTable,
  computeRequiredRate,
  computeTournamentLeaders,
  computeTournamentMvp,
  computeTournamentRecords,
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
import {
  detectDeviceSummary,
  sendTeamOfflineBeacon,
  upsertTeamActivityRecord,
} from "@/lib/teamActivity";
import { formatPrice } from "@/lib/formatPrice";
import type { CricketMatch, Player, Team } from "@/types";

type TeamPortalTab = "my_team" | "all_players" | "fixtures" | "tcl_stats" | "teams_sheets";
type PlayerSortKey =
  | "tcl_runs"
  | "tcl_wickets"
  | "mvp"
  | "career_runs"
  | "career_wickets"
  | "career_sr"
  | "name";

const TEAM_PORTAL_SESSION_KEY = "tcl_dedicated_team_portal_v1";

interface TeamAuthState {
  teamId: string;
  teamName: string;
}

const TAB_META: { id: TeamPortalTab; label: string; icon: React.ElementType }[] = [
  { id: "my_team", label: "My Team & Squad", icon: Shield },
  { id: "all_players", label: "All Players Stats", icon: Users },
  { id: "fixtures", label: "Live & Fixtures", icon: CalendarDays },
  { id: "tcl_stats", label: "TCL Points & Leaders", icon: Trophy },
  { id: "teams_sheets", label: "All Teams & PDFs", icon: BarChart3 },
];

function TeamPortalInner() {
  const searchParams = useSearchParams();
  const teamParam = searchParams.get("team")?.trim() || "";

  const { matches, innings, balls, featuredMatch, loading: matchesLoading } = useLiveMatches(2500);
  const [teams, setTeams] = useState<Team[]>([]);
  const [players, setPlayers] = useState<Player[]>([]);
  const [savedSnapshot, setSavedSnapshot] = useState<SavedAuctionSnapshot | null>(null);
  const [dataLoading, setDataLoading] = useState(true);

  const [auth, setAuth] = useState<TeamAuthState | null>(null);
  const [selectedLoginTeamId, setSelectedLoginTeamId] = useState<string>("");
  const [passcodeInput, setPasscodeInput] = useState("");
  const [loginBusy, setLoginBusy] = useState(false);
  const [loginError, setLoginError] = useState("");

  const [tab, setTab] = useState<TeamPortalTab>("my_team");
  const [statusFilter, setStatusFilter] = useState<"all" | "live" | "scheduled" | "completed">("all");
  const [selectedMatchId, setSelectedMatchId] = useState<string | null>(null);
  const [selectedPlayerId, setSelectedPlayerId] = useState<string | null>(null);

  const [playerSearch, setPlayerSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<string>("all");
  const [teamFilter, setTeamFilter] = useState<string>("all");
  const [sortBy, setSortBy] = useState<PlayerSortKey>("tcl_runs");

  const {
    downloadingTeamId,
    isExporting,
    exportTeamSheet,
  } = useTeamSheetExport(savedSnapshot?.savedAt);

  const currentTabLabelRef = useRef("My Team & Squad");
  const currentViewLabelRef = useRef("Team Dashboard");
  const staticInFlightRef = useRef(false);

  const loadStaticData = useCallback(async () => {
    if (staticInFlightRef.current) return;
    staticInFlightRef.current = true;
    try {
      const [{ data: teamRows }, { data: playerRows }, snap] = await Promise.all([
        // Never select passcodes on the public Team Portal client
        supabase
          .from("teams")
          .select("id, name, primary_color, budget, budget_remaining, captain_name, logo_url, created_at")
          .order("name"),
        supabase.from("players").select("*").order("name"),
        fetchSavedAuctionSnapshot(),
      ]);

      if (teamRows) {
        setTeams(
          (teamRows as Omit<Team, "passcode">[]).map((t) => ({
            ...t,
            passcode: "",
          }))
        );
      }
      if (playerRows) setPlayers(playerRows as Player[]);
      setSavedSnapshot(snap);
      setDataLoading(false);
    } finally {
      staticInFlightRef.current = false;
    }
  }, []);

  useEffect(() => {
    loadStaticData();
    const interval = setInterval(() => {
      if (typeof document === "undefined" || !document.hidden) {
        loadStaticData();
      }
    }, 30000);
    const onVis = () => {
      if (typeof document !== "undefined" && !document.hidden) {
        loadStaticData();
      }
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [loadStaticData]);

  // Restore saved team portal session
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const raw = sessionStorage.getItem(TEAM_PORTAL_SESSION_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as TeamAuthState;
        if (parsed?.teamId && parsed?.teamName) {
          if (!teamParam || teamParam === parsed.teamId) {
            setAuth(parsed);
          }
        }
      }
    } catch {
      // Ignore storage errors
    }
  }, [teamParam]);

  useEffect(() => {
    if (teamParam && teams.some((t) => t.id === teamParam)) {
      setSelectedLoginTeamId(teamParam);
    } else if (!selectedLoginTeamId && teams.length > 0) {
      setSelectedLoginTeamId(teams[0].id);
    }
  }, [teamParam, teams, selectedLoginTeamId]);

  const trackActivity = useCallback(
    (
      nextTabLabel: string,
      nextView: string,
      action?: string,
      detail?: string
    ) => {
      currentTabLabelRef.current = nextTabLabel;
      currentViewLabelRef.current = nextView;
      if (!auth) return;
      upsertTeamActivityRecord({
        teamId: auth.teamId,
        teamName: auth.teamName,
        currentTab: nextTabLabel,
        currentView: nextView,
        action,
        detail,
        online: true,
        deviceLabel: detectDeviceSummary(),
      }).catch(() => {});
    },
    [auth]
  );

  // Heartbeat every 12s & offline beacon on tab close
  useEffect(() => {
    if (!auth) return;

    upsertTeamActivityRecord({
      teamId: auth.teamId,
      teamName: auth.teamName,
      currentTab: currentTabLabelRef.current,
      currentView: currentViewLabelRef.current,
      online: true,
      deviceLabel: detectDeviceSummary(),
    }).catch(() => {});

    const timer = setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      upsertTeamActivityRecord({
        teamId: auth.teamId,
        teamName: auth.teamName,
        currentTab: currentTabLabelRef.current,
        currentView: currentViewLabelRef.current,
        online: true,
        deviceLabel: detectDeviceSummary(),
      }).catch(() => {});
    }, 25000);

    const onHide = () => {
      sendTeamOfflineBeacon({
        teamId: auth.teamId,
        teamName: auth.teamName,
        currentTab: currentTabLabelRef.current,
        currentView: currentViewLabelRef.current,
      });
    };

    window.addEventListener("pagehide", onHide);
    return () => {
      clearInterval(timer);
      window.removeEventListener("pagehide", onHide);
    };
  }, [auth]);

  const handleTeamLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loginBusy || !selectedLoginTeamId || !passcodeInput.trim()) return;
    setLoginError("");
    setLoginBusy(true);
    try {
      const res = await fetch("/api/team-login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          teamId: selectedLoginTeamId,
          passcode: passcodeInput.trim(),
          deviceLabel: detectDeviceSummary(),
        }),
      });
      const json = (await res.json()) as {
        valid?: boolean;
        error?: string;
        team?: { id: string; name: string };
      };
      if (!res.ok || !json.valid || !json.team) {
        setLoginError(json.error || "Incorrect team passcode");
        setPasscodeInput("");
        return;
      }

      const nextAuth: TeamAuthState = { teamId: json.team.id, teamName: json.team.name };
      sessionStorage.setItem(TEAM_PORTAL_SESSION_KEY, JSON.stringify(nextAuth));
      setAuth(nextAuth);
      setPasscodeInput("");
      setTab("my_team");
      currentTabLabelRef.current = "My Team & Squad";
      currentViewLabelRef.current = `${json.team.name} Dashboard`;
      toast.success(`Welcome, ${json.team.name}!`);
    } catch {
      setLoginError("Network error while signing in");
    } finally {
      setLoginBusy(false);
    }
  };

  const handleSignOut = async () => {
    if (auth) {
      await upsertTeamActivityRecord({
        teamId: auth.teamId,
        teamName: auth.teamName,
        currentTab: currentTabLabelRef.current,
        currentView: "Signed out of Team Portal",
        action: "Signed out",
        online: false,
      }).catch(() => {});
    }
    sessionStorage.removeItem(TEAM_PORTAL_SESSION_KEY);
    setAuth(null);
  };

  const teamMap = useMemo(() => new Map(teams.map((t) => [t.id, t])), [teams]);
  const myTeam = auth ? teamMap.get(auth.teamId) ?? null : null;

  const { battingLeaders, bowlingLeaders } = useMemo(
    () => computeTournamentLeaders(balls, players, teams),
    [balls, players, teams]
  );

  const mvpLeaders = useMemo(
    () => computeTournamentMvp(balls, matches, players, teams),
    [balls, matches, players, teams]
  );

  const pointsRows = useMemo(
    () => computePointsTable(matches, innings, teams, players),
    [matches, innings, teams, players]
  );

  const historical = useMemo(
    () => computeHistoricalPlayerStats(players, teams),
    [players, teams]
  );

  const tournamentRecords = useMemo(
    () => computeTournamentRecords(matches, innings, balls, teams, players),
    [matches, innings, balls, teams, players]
  );

  const teamSheets = useMemo(
    () => resolveTeamSheetSources(teams, players, savedSnapshot),
    [teams, players, savedSnapshot]
  );

  const batMap = useMemo(
    () => new Map(battingLeaders.map((b) => [b.playerId, b])),
    [battingLeaders]
  );
  const bowlMap = useMemo(
    () => new Map(bowlingLeaders.map((b) => [b.playerId, b])),
    [bowlingLeaders]
  );
  const mvpMap = useMemo(
    () => new Map(mvpLeaders.map((m) => [m.playerId, m])),
    [mvpLeaders]
  );

  // Unified complete stats list for every TCL player
  const enrichedPlayers = useMemo(() => {
    return players.map((p) => {
      const bat = batMap.get(p.id);
      const bowl = bowlMap.get(p.id);
      const mvp = mvpMap.get(p.id);
      const career = historical.byPlayerId.get(p.id);
      const team = p.sold_to ? teamMap.get(p.sold_to) : undefined;
      return {
        player: p,
        team,
        teamName: team?.name ?? "Unassigned",
        tclRuns: bat?.runs ?? 0,
        tclBalls: bat?.balls ?? 0,
        tclFours: bat?.fours ?? 0,
        tclSixes: bat?.sixes ?? 0,
        tclHighest: bat?.highest ?? 0,
        tclInnings: bat?.innings ?? 0,
        tclSr: bat?.strikeRate ?? "0.0",
        tclWickets: bowl?.wickets ?? 0,
        tclOvers: bowl?.oversDisplay ?? "0.0",
        tclRunsConceded: bowl?.runsConceded ?? 0,
        tclEcon: bowl?.economy ?? "0.00",
        tclBestBowl: bowl && bowl.bestWickets > 0 ? `${bowl.bestWickets}/${bowl.bestRuns}` : "—",
        tclCatches: mvp?.fieldingActions ?? 0,
        mvpPoints: mvp?.mvpPoints ?? 0,
        career,
      };
    });
  }, [players, batMap, bowlMap, mvpMap, historical.byPlayerId, teamMap]);

  const mySquadPlayers = useMemo(() => {
    if (!auth) return [];
    const sheetMatch = teamSheets.find((s) => s.id === auth.teamId);
    const sheetIds = new Set((sheetMatch?.players ?? []).map((p) => p.id));
    return enrichedPlayers
      .filter((item) => item.player.sold_to === auth.teamId || sheetIds.has(item.player.id))
      .sort((a, b) => b.mvpPoints - a.mvpPoints || b.tclRuns - a.tclRuns || a.player.name.localeCompare(b.player.name));
  }, [auth, teamSheets, enrichedPlayers]);

  const filteredAllPlayers = useMemo(() => {
    const q = playerSearch.trim().toLowerCase();
    return enrichedPlayers
      .filter((item) => {
        if (q && !item.player.name.toLowerCase().includes(q)) return false;
        if (roleFilter !== "all" && item.player.role !== roleFilter) return false;
        if (teamFilter === "unassigned" && item.player.sold_to) return false;
        if (teamFilter !== "all" && teamFilter !== "unassigned" && item.player.sold_to !== teamFilter) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === "tcl_runs") return b.tclRuns - a.tclRuns || (b.career?.runs ?? 0) - (a.career?.runs ?? 0);
        if (sortBy === "tcl_wickets") return b.tclWickets - a.tclWickets || (b.career?.wickets ?? 0) - (a.career?.wickets ?? 0);
        if (sortBy === "mvp") return b.mvpPoints - a.mvpPoints || b.tclRuns - a.tclRuns;
        if (sortBy === "career_runs") return (b.career?.runs ?? 0) - (a.career?.runs ?? 0);
        if (sortBy === "career_wickets") return (b.career?.wickets ?? 0) - (a.career?.wickets ?? 0);
        if (sortBy === "career_sr") return (b.career?.strikeRate ?? 0) - (a.career?.strikeRate ?? 0);
        return a.player.name.localeCompare(b.player.name);
      });
  }, [enrichedPlayers, playerSearch, roleFilter, teamFilter, sortBy]);

  const filteredMatches = useMemo(() => {
    if (statusFilter === "all") return matches;
    if (statusFilter === "live") {
      return matches.filter((m) => m.status === "live" || m.status === "innings_break");
    }
    return matches.filter((m) => m.status === statusFilter);
  }, [matches, statusFilter]);

  const selectedMatch: CricketMatch | null = selectedMatchId
    ? matches.find((m) => m.id === selectedMatchId) ?? null
    : null;

  const selectedPlayerDetail = selectedPlayerId
    ? enrichedPlayers.find((e) => e.player.id === selectedPlayerId) ?? null
    : null;

  const myStanding = useMemo(() => {
    if (!auth) return null;
    const idx = pointsRows.findIndex((r) => r.team.id === auth.teamId);
    if (idx === -1) return null;
    return { rank: idx + 1, row: pointsRows[idx] };
  }, [auth, pointsRows]);

  const myTeamMatches = useMemo(() => {
    if (!auth) return [];
    return matches.filter((m) => m.team_a_id === auth.teamId || m.team_b_id === auth.teamId);
  }, [auth, matches]);

  const handleSelectTab = (nextTab: TeamPortalTab) => {
    setTab(nextTab);
    const meta = TAB_META.find((t) => t.id === nextTab);
    const label = meta?.label ?? nextTab;
    trackActivity(label, `Browsing ${label}`, `Opened ${label}`);
  };

  const handleOpenPlayerStats = (item: (typeof enrichedPlayers)[number]) => {
    setSelectedPlayerId(item.player.id);
    trackActivity(
      currentTabLabelRef.current,
      `Inspecting player: ${item.player.name}`,
      "Viewed Player Stats",
      `${item.player.name} (${item.teamName})`
    );
  };

  const handleOpenMatchCard = (m: CricketMatch) => {
    setSelectedMatchId(m.id);
    trackActivity(
      currentTabLabelRef.current,
      `Viewing Match #${m.match_number} Scorecard`,
      "Opened Scorecard",
      `Match #${m.match_number}: ${m.title}`
    );
  };

  if (dataLoading && teams.length === 0) {
    return (
      <div className="min-h-screen bg-surface-primary flex items-center justify-center p-6">
        <div className="skeleton w-96 h-52 rounded-2xl" />
      </div>
    );
  }

  // Team Sign-In Screen (Zero Admin Options or Links Anywhere)
  if (!auth) {
    const pickedTeam = teams.find((t) => t.id === selectedLoginTeamId);
    return (
      <div className="min-h-screen bg-surface-primary text-txt-primary flex flex-col">
        <header className="bg-[#009270] text-white border-b border-[#007458] shadow-sm">
          <div className="max-w-5xl mx-auto px-5 py-3.5 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <span className="font-display text-3xl tracking-wider text-white">TCL ALIRAJPUR</span>
              <span className="px-2.5 py-0.5 rounded-full bg-white/15 border border-white/25 text-[11px] font-mono uppercase tracking-wider text-white">
                TEAM PORTAL
              </span>
            </div>
            <span className="text-xs font-mono text-emerald-100">Official Stats &amp; Match Hub</span>
          </div>
        </header>

        <main className="flex-1 flex items-center justify-center px-4 py-10">
          <form
            onSubmit={handleTeamLogin}
            className="w-full max-w-md bg-surface-card border border-border rounded-2xl p-7 shadow-md space-y-5"
          >
            <div className="text-center space-y-2">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-[#009270]/10 border border-[#009270]/25 flex items-center justify-center text-[#007e60]">
                <Lock size={26} />
              </div>
              <h1 className="font-display text-3xl tracking-wider text-txt-primary">
                TEAM PORTAL SIGN IN
              </h1>
              <p className="text-xs text-txt-secondary leading-relaxed">
                Sign in with your team passcode to view complete TCL tournament &amp; career player stats, live scorecards, points table, and squad sheets.
              </p>
            </div>

            {pickedTeam && (
              <div className="rounded-xl bg-surface-secondary border border-border px-4 py-3 flex items-center gap-3">
                <TeamLogo
                  src={pickedTeam.logo_url}
                  name={pickedTeam.name}
                  color={pickedTeam.primary_color}
                  size="sm"
                />
                <div className="min-w-0">
                  <p className="font-semibold text-sm text-txt-primary truncate">{pickedTeam.name}</p>
                  {pickedTeam.captain_name && (
                    <p className="text-xs text-txt-secondary truncate">
                      Captain: {pickedTeam.captain_name}
                    </p>
                  )}
                </div>
              </div>
            )}

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-txt-secondary mb-1.5">
                  Select Your Team
                </label>
                <select
                  value={selectedLoginTeamId}
                  onChange={(e) => {
                    setSelectedLoginTeamId(e.target.value);
                    setLoginError("");
                  }}
                  className="w-full px-3.5 py-2.5 bg-surface-secondary border border-border rounded-xl text-sm text-txt-primary focus:outline-none focus:border-gold"
                >
                  {teams.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-txt-secondary mb-1.5">
                  Team Passcode
                </label>
                <input
                  type="password"
                  value={passcodeInput}
                  onChange={(e) => {
                    setPasscodeInput(e.target.value);
                    setLoginError("");
                  }}
                  placeholder="Enter your team passcode"
                  autoFocus
                  className="w-full px-3.5 py-2.5 bg-surface-secondary border border-border rounded-xl text-sm font-mono text-txt-primary focus:outline-none focus:border-gold"
                />
              </div>
            </div>

            {loginError && (
              <p className="text-xs text-accent-red font-medium text-center">{loginError}</p>
            )}

            <button
              type="submit"
              disabled={loginBusy || !selectedLoginTeamId || !passcodeInput.trim()}
              className="w-full py-3 rounded-xl bg-gold hover:bg-gold-dim text-white font-display text-xl tracking-wider transition-colors disabled:opacity-50"
            >
              {loginBusy ? "VERIFYING..." : "ENTER TEAM PORTAL"}
            </button>
          </form>
        </main>
      </div>
    );
  }

  const mySheetIndex = teamSheets.findIndex((s) => s.id === auth.teamId);
  const mySheet = mySheetIndex >= 0 ? teamSheets[mySheetIndex] : null;

  return (
    <div className="min-h-screen bg-surface-primary text-txt-primary relative z-10">
      {/* Dedicated Team Portal Header — Strict Zero Admin Navigation */}
      <header className="sticky top-0 z-40 bg-surface-card border-b border-border shadow-sm">
        <div className="bg-[#009270] text-white">
          <div className="max-w-7xl mx-auto px-5 py-3 flex items-center justify-between gap-4 flex-wrap">
            <div className="flex items-center gap-3 min-w-0">
              {myTeam && (
                <TeamLogo
                  src={myTeam.logo_url}
                  name={myTeam.name}
                  color={myTeam.primary_color}
                  size="sm"
                />
              )}
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h1 className="font-display text-2xl sm:text-3xl text-white tracking-wider truncate leading-none">
                    {myTeam?.name ?? auth.teamName}
                  </h1>
                  <span className="px-2 py-0.5 rounded-full bg-white/20 text-[10px] font-mono font-bold uppercase tracking-wider text-white">
                    TCL TEAM PORTAL
                  </span>
                </div>
                {myStanding && (
                  <p className="text-[11px] font-mono text-emerald-100 mt-0.5">
                    Standing: #{myStanding.rank} • {myStanding.row.points} PTS • NRR{" "}
                    {myStanding.row.nrr >= 0 ? "+" : ""}
                    {myStanding.row.nrr.toFixed(3)}
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              {mySheet && (
                <button
                  type="button"
                  disabled={isExporting}
                  onClick={() => {
                    exportTeamSheet(mySheet, mySheetIndex, teamSheets.length);
                    trackActivity(
                      currentTabLabelRef.current,
                      `Downloaded Squad PDF (${mySheet.name})`,
                      "Downloaded PDF",
                      mySheet.name
                    );
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white text-[#007e60] hover:bg-emerald-50 text-xs font-bold transition-colors disabled:opacity-50"
                >
                  <Download size={13} />
                  {downloadingTeamId === mySheet.id ? "PDF..." : "My Squad PDF"}
                </button>
              )}
              <button
                type="button"
                onClick={handleSignOut}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white text-xs font-semibold transition-colors"
              >
                <LogOut size={13} /> Switch Team
              </button>
            </div>
          </div>
        </div>

        {/* Cricbuzz Tab Strip */}
        <div className="max-w-7xl mx-auto px-5 flex gap-1 overflow-x-auto bg-surface-card">
          {TAB_META.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelectTab(item.id)}
              className={clsx(
                "flex items-center gap-2 px-4 py-3 text-sm font-medium border-b-2 transition-colors whitespace-nowrap",
                tab === item.id
                  ? "border-gold text-gold font-semibold"
                  : "border-transparent text-txt-secondary hover:text-txt-primary"
              )}
            >
              <item.icon size={15} />
              {item.label}
            </button>
          ))}
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-5 py-6 space-y-6">
        {/* Live Match Strip (shown across top on any tab when a match is active) */}
        {featuredMatch && (featuredMatch.status === "live" || featuredMatch.status === "innings_break") && (
          <div className="bg-surface-card border border-[#009270]/40 rounded-xl px-4 py-3 flex items-center justify-between gap-3 flex-wrap shadow-sm">
            <div className="flex items-center gap-2.5 flex-wrap">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-red-600 text-white text-[11px] font-bold">
                <Radio size={11} className="animate-pulse" /> LIVE
              </span>
              <span className="font-semibold text-sm text-txt-primary">
                Match #{featuredMatch.match_number}: {featuredMatch.title}
              </span>
              <span className="text-xs font-mono text-txt-secondary">
                {(() => {
                  const mInn = innings
                    .filter((i) => i.match_id === featuredMatch.id)
                    .sort((a, b) => a.innings_number - b.innings_number);
                  const active = mInn[mInn.length - 1];
                  if (!active) return featuredMatch.stage;
                  const bt = teamMap.get(active.batting_team_id);
                  return `${bt?.name ?? "Batting"} ${active.total_runs}/${active.wickets} (${formatOvers(active.legal_balls)}/${featuredMatch.overs_limit} ov)`;
                })()}
              </span>
            </div>
            <button
              type="button"
              onClick={() => handleOpenMatchCard(featuredMatch)}
              className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-[#009270] hover:bg-[#00775b] text-white text-xs font-semibold transition-colors"
            >
              Full Scorecard <ChevronRight size={13} />
            </button>
          </div>
        )}

        {/* TAB 1: MY TEAM & SQUAD COMPLETE STATS */}
        {tab === "my_team" && (
          <div className="space-y-6">
            {/* Summary KPI Cards */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div className="bg-surface-card border border-border rounded-xl p-4 shadow-sm">
                <p className="text-[11px] uppercase tracking-wider text-txt-secondary font-bold">
                  Points Table Rank
                </p>
                <p className="font-display text-3xl text-gold mt-1">
                  {myStanding ? `#${myStanding.rank}` : "—"}
                </p>
                <p className="text-xs font-mono text-txt-secondary mt-0.5">
                  {myStanding
                    ? `${myStanding.row.played}P • ${myStanding.row.won}W • ${myStanding.row.lost}L • ${myStanding.row.points} PTS`
                    : "No matches played yet"}
                </p>
              </div>

              <div className="bg-surface-card border border-border rounded-xl p-4 shadow-sm">
                <p className="text-[11px] uppercase tracking-wider text-txt-secondary font-bold">
                  Net Run Rate
                </p>
                <p
                  className={clsx(
                    "font-mono text-2xl font-bold mt-1",
                    (myStanding?.row.nrr ?? 0) >= 0 ? "text-accent-green" : "text-accent-red"
                  )}
                >
                  {myStanding
                    ? `${myStanding.row.nrr >= 0 ? "+" : ""}${myStanding.row.nrr.toFixed(3)}`
                    : "+0.000"}
                </p>
                <p className="text-xs text-txt-secondary mt-0.5">TCL Tournament NRR</p>
              </div>

              <div className="bg-surface-card border border-border rounded-xl p-4 shadow-sm">
                <p className="text-[11px] uppercase tracking-wider text-txt-secondary font-bold">
                  Squad Strength
                </p>
                <p className="font-mono text-2xl font-bold text-txt-primary mt-1">
                  {mySquadPlayers.length} Players
                </p>
                <p className="text-xs text-txt-secondary mt-0.5">
                  Capt: {myTeam?.captain_name || "TBD"}
                </p>
              </div>

              <div className="bg-surface-card border border-border rounded-xl p-4 shadow-sm">
                <p className="text-[11px] uppercase tracking-wider text-txt-secondary font-bold">
                  Team Top Scorer / Wicket
                </p>
                <p className="text-sm font-semibold text-txt-primary mt-1 truncate">
                  {(() => {
                    const topBat = [...mySquadPlayers].sort((a, b) => b.tclRuns - a.tclRuns)[0];
                    return topBat && topBat.tclRuns > 0
                      ? `${topBat.player.name} (${topBat.tclRuns}r)`
                      : "Pending TCL runs";
                  })()}
                </p>
                <p className="text-xs text-txt-secondary truncate mt-0.5">
                  {(() => {
                    const topBowl = [...mySquadPlayers].sort(
                      (a, b) => b.tclWickets - a.tclWickets
                    )[0];
                    return topBowl && topBowl.tclWickets > 0
                      ? `Bowl: ${topBowl.player.name} (${topBowl.tclWickets}w)`
                      : "Click any player for career stats";
                  })()}
                </p>
              </div>
            </div>

            {/* Squad Stats Table */}
            <div className="bg-surface-card border border-border rounded-2xl overflow-hidden shadow-sm">
              <div className="px-5 py-4 border-b border-border flex items-center justify-between gap-3 flex-wrap">
                <div>
                  <h2 className="font-display text-2xl tracking-wider text-gold">
                    {myTeam?.name ?? auth.teamName} — SQUAD STATS (TCL + CAREER)
                  </h2>
                  <p className="text-xs text-txt-secondary">
                    Click any player row to inspect their complete career &amp; TCL performance card.
                  </p>
                </div>
              </div>

              {mySquadPlayers.length === 0 ? (
                <p className="p-8 text-center text-sm text-txt-secondary">
                  No players assigned to this squad yet.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-surface-secondary text-txt-secondary text-[11px] uppercase font-bold">
                      <tr>
                        <th className="py-3 px-4 text-left">Player</th>
                        <th className="py-3 px-3 text-left">Role</th>
                        <th className="py-3 px-3 text-right">TCL Runs</th>
                        <th className="py-3 px-3 text-right">SR</th>
                        <th className="py-3 px-3 text-right">4s/6s</th>
                        <th className="py-3 px-3 text-right">TCL Wkts</th>
                        <th className="py-3 px-3 text-right">Econ</th>
                        <th className="py-3 px-3 text-right">MVP</th>
                        <th className="py-3 px-4 text-right">Career (Mat/R/W)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/60">
                      {mySquadPlayers.map((item) => (
                        <tr
                          key={item.player.id}
                          onClick={() => handleOpenPlayerStats(item)}
                          className="hover:bg-surface-secondary/70 cursor-pointer transition-colors"
                        >
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-2.5">
                              <PlayerPhoto
                                src={item.player.photo_url}
                                alt={item.player.name}
                                className="w-9 h-9 rounded-lg border border-border shrink-0"
                                iconSize={16}
                              />
                              <div>
                                <p className="font-semibold text-txt-primary">{item.player.name}</p>
                                <p className="text-[11px] text-txt-secondary">
                                  {item.player.batting_style || "Bat"} •{" "}
                                  {item.player.bowling_style || "Bowl"}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-3 text-xs text-txt-secondary">{item.player.role}</td>
                          <td className="py-3 px-3 text-right font-mono font-bold text-gold">
                            {item.tclRuns}
                            <span className="text-[11px] font-normal text-txt-secondary ml-1">
                              ({item.tclBalls})
                            </span>
                          </td>
                          <td className="py-3 px-3 text-right font-mono text-xs">{item.tclSr}</td>
                          <td className="py-3 px-3 text-right font-mono text-xs text-txt-secondary">
                            {item.tclFours}/{item.tclSixes}
                          </td>
                          <td className="py-3 px-3 text-right font-mono font-bold text-accent-green">
                            {item.tclWickets}
                          </td>
                          <td className="py-3 px-3 text-right font-mono text-xs">{item.tclEcon}</td>
                          <td className="py-3 px-3 text-right font-mono font-bold text-accent-blue">
                            {item.mvpPoints}
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-xs text-txt-secondary">
                            {item.career
                              ? `${item.career.matches}M • ${item.career.runs}R • ${item.career.wickets}W`
                              : "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* My Team Fixtures */}
            {myTeamMatches.length > 0 && (
              <div className="bg-surface-card border border-border rounded-2xl p-5 space-y-3 shadow-sm">
                <h3 className="font-display text-xl tracking-wider text-gold">
                  {myTeam?.name} SCHEDULE &amp; RESULTS
                </h3>
                <div className="grid gap-3 md:grid-cols-2">
                  {myTeamMatches.map((m) => {
                    const tA = teamMap.get(m.team_a_id);
                    const tB = teamMap.get(m.team_b_id);
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => handleOpenMatchCard(m)}
                        className="text-left rounded-xl border border-border bg-surface-secondary/50 hover:border-gold p-3.5 transition-colors"
                      >
                        <div className="flex items-center justify-between text-[11px] font-mono text-txt-secondary">
                          <span>
                            MATCH #{m.match_number} • {m.stage}
                          </span>
                          <span className="uppercase font-bold text-gold">{m.status}</span>
                        </div>
                        <p className="font-semibold text-sm text-txt-primary mt-1">
                          {tA?.name ?? "Team A"} vs {tB?.name ?? "Team B"}
                        </p>
                        {m.result_summary && (
                          <p className="text-xs text-accent-green font-medium mt-1">
                            {m.result_summary}
                          </p>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 2: ALL PLAYERS STATS (COMPLETE TCL + CAREER DIRECTORY) */}
        {tab === "all_players" && (
          <div className="space-y-4">
            <div className="bg-surface-card border border-border rounded-2xl p-4 sm:p-5 space-y-3 shadow-sm">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div>
                  <h2 className="font-display text-2xl tracking-wider text-gold">
                    ALL TCL PLAYERS STATISTICS ({filteredAllPlayers.length})
                  </h2>
                  <p className="text-xs text-txt-secondary">
                    Search, filter, and compare every player&apos;s live TCL tournament numbers and career stats.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                <div className="relative">
                  <Search
                    size={15}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-txt-secondary"
                  />
                  <input
                    type="text"
                    value={playerSearch}
                    onChange={(e) => setPlayerSearch(e.target.value)}
                    placeholder="Search player name..."
                    className="w-full pl-9 pr-3 py-2 rounded-lg bg-surface-secondary border border-border text-sm text-txt-primary focus:outline-none focus:border-gold"
                  />
                </div>

                <select
                  value={teamFilter}
                  onChange={(e) => {
                    setTeamFilter(e.target.value);
                    trackActivity(
                      "All Players Stats",
                      "Filtering Players by Team",
                      "Filtered Team Stats"
                    );
                  }}
                  className="px-3 py-2 rounded-lg bg-surface-secondary border border-border text-sm text-txt-primary focus:outline-none focus:border-gold"
                >
                  <option value="all">All Teams</option>
                  {teams.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                  <option value="unassigned">Unsold / Pool</option>
                </select>

                <select
                  value={roleFilter}
                  onChange={(e) => setRoleFilter(e.target.value)}
                  className="px-3 py-2 rounded-lg bg-surface-secondary border border-border text-sm text-txt-primary focus:outline-none focus:border-gold"
                >
                  <option value="all">All Roles</option>
                  <option value="Batsman">Batsman</option>
                  <option value="Bowler">Bowler</option>
                  <option value="All-rounder">All-rounder</option>
                  <option value="Wicket-keeper">Wicket-keeper</option>
                </select>

                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as PlayerSortKey)}
                  className="px-3 py-2 rounded-lg bg-surface-secondary border border-border text-sm text-txt-primary focus:outline-none focus:border-gold"
                >
                  <option value="tcl_runs">Sort: TCL Runs</option>
                  <option value="tcl_wickets">Sort: TCL Wickets</option>
                  <option value="mvp">Sort: TCL MVP Points</option>
                  <option value="career_runs">Sort: Career Runs</option>
                  <option value="career_wickets">Sort: Career Wickets</option>
                  <option value="career_sr">Sort: Career Strike Rate</option>
                  <option value="name">Sort: Name (A-Z)</option>
                </select>
              </div>
            </div>

            <div className="bg-surface-card border border-border rounded-2xl overflow-hidden shadow-sm">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-surface-secondary text-txt-secondary text-[11px] uppercase font-bold">
                    <tr>
                      <th className="py-3 px-4 text-left">#</th>
                      <th className="py-3 px-4 text-left">Player &amp; Team</th>
                      <th className="py-3 px-3 text-right">TCL R(B)</th>
                      <th className="py-3 px-3 text-right">TCL SR</th>
                      <th className="py-3 px-3 text-right">TCL W (Ov)</th>
                      <th className="py-3 px-3 text-right">TCL Econ</th>
                      <th className="py-3 px-3 text-right">MVP</th>
                      <th className="py-3 px-3 text-right">Career Runs (HS)</th>
                      <th className="py-3 px-4 text-right">Career Wkts (Best)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {filteredAllPlayers.map((item, idx) => (
                      <tr
                        key={item.player.id}
                        onClick={() => handleOpenPlayerStats(item)}
                        className={clsx(
                          "hover:bg-surface-secondary/70 cursor-pointer transition-colors",
                          item.player.sold_to === auth.teamId && "bg-emerald-50/40"
                        )}
                      >
                        <td className="py-3 px-4 font-mono text-xs text-txt-secondary">
                          {idx + 1}
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2.5">
                            <PlayerPhoto
                              src={item.player.photo_url}
                              alt={item.player.name}
                              className="w-9 h-9 rounded-lg border border-border shrink-0"
                              iconSize={16}
                            />
                            <div>
                              <p className="font-semibold text-txt-primary">
                                {item.player.name}
                              </p>
                              <p className="text-[11px] text-txt-secondary">
                                {item.teamName} • {item.player.role}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-3 text-right font-mono font-bold text-gold">
                          {item.tclRuns}
                          <span className="text-[11px] font-normal text-txt-secondary">
                            ({item.tclBalls})
                          </span>
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-xs">{item.tclSr}</td>
                        <td className="py-3 px-3 text-right font-mono font-bold text-accent-green">
                          {item.tclWickets}
                          <span className="text-[11px] font-normal text-txt-secondary ml-1">
                            ({item.tclOvers})
                          </span>
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-xs">{item.tclEcon}</td>
                        <td className="py-3 px-3 text-right font-mono font-bold text-accent-blue">
                          {item.mvpPoints}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-xs text-txt-primary">
                          {item.career
                            ? `${item.career.runs} (${item.career.highestScore})`
                            : "—"}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-xs text-txt-primary">
                          {item.career
                            ? `${item.career.wickets} (${item.career.bestBowling})`
                            : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: LIVE MATCHES, FIXTURES & SCORECARDS */}
        {tab === "fixtures" && (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <h2 className="font-display text-2xl tracking-wider text-gold">
                TCL MATCH FIXTURES &amp; SCORECARDS
              </h2>
              <div className="flex gap-2">
                {(["all", "live", "scheduled", "completed"] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setStatusFilter(f)}
                    className={clsx(
                      "px-3.5 py-1.5 rounded-full text-xs font-semibold uppercase tracking-wider border transition-colors",
                      statusFilter === f
                        ? "border-gold bg-gold/15 text-gold"
                        : "border-border bg-surface-card text-txt-secondary hover:border-txt-secondary"
                    )}
                  >
                    {f}
                  </button>
                ))}
              </div>
            </div>

            {matchesLoading ? (
              <div className="skeleton h-48 rounded-2xl" />
            ) : filteredMatches.length === 0 ? (
              <div className="bg-surface-card border border-border rounded-2xl p-10 text-center text-txt-secondary text-sm">
                No matches in this filter yet.
              </div>
            ) : (
              <div className="grid gap-4 md:grid-cols-2">
                {filteredMatches.map((m) => {
                  const teamA = teamMap.get(m.team_a_id);
                  const teamB = teamMap.get(m.team_b_id);
                  const mInn = innings
                    .filter((i) => i.match_id === m.id)
                    .sort((a, b) => a.innings_number - b.innings_number);
                  const innA = mInn.find((i) => i.batting_team_id === m.team_a_id);
                  const innB = mInn.find((i) => i.batting_team_id === m.team_b_id);
                  const activeInn = mInn.find((i) => i.innings_number === m.current_innings);
                  const chaseEq =
                    activeInn?.target_runs && m.status === "live"
                      ? computeRequiredRate(
                          activeInn.target_runs,
                          activeInn.total_runs,
                          activeInn.legal_balls,
                          m.overs_limit
                        )
                      : null;

                  return (
                    <div
                      key={m.id}
                      onClick={() => handleOpenMatchCard(m)}
                      className="bg-surface-card border border-border hover:border-gold rounded-2xl p-5 cursor-pointer transition-all space-y-3 shadow-sm"
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-mono text-txt-secondary">
                          MATCH #{m.match_number} · {m.stage}
                        </span>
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

                      <div className="space-y-2">
                        {[
                          { team: teamA, inn: innA, id: m.team_a_id },
                          { team: teamB, inn: innB, id: m.team_b_id },
                        ].map((side) => (
                          <div key={side.id} className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2.5 min-w-0">
                              {side.team && (
                                <TeamLogo
                                  src={side.team.logo_url}
                                  name={side.team.name}
                                  color={side.team.primary_color}
                                  size="sm"
                                />
                              )}
                              <span
                                className={clsx(
                                  "font-medium truncate",
                                  side.id === auth.teamId && "text-gold font-bold"
                                )}
                              >
                                {side.team?.name ?? "Team"}
                              </span>
                            </div>
                            {side.inn ? (
                              <span className="font-mono text-sm font-bold text-txt-primary shrink-0">
                                {side.inn.total_runs}/{side.inn.wickets}{" "}
                                <span className="text-xs font-normal text-txt-secondary">
                                  ({formatOvers(side.inn.legal_balls)} ov)
                                </span>
                              </span>
                            ) : (
                              <span className="text-xs text-txt-secondary">Yet to bat</span>
                            )}
                          </div>
                        ))}
                      </div>

                      <div className="pt-2 border-t border-border/60 flex items-center justify-between text-xs">
                        <span className="text-txt-secondary truncate">
                          {m.result_summary
                            ? m.result_summary
                            : chaseEq
                              ? `Need ${chaseEq.runsNeeded} runs off ${chaseEq.ballsRemaining} balls`
                              : `${m.overs_limit} overs · ${m.venue}`}
                        </span>
                        <span className="text-gold inline-flex items-center gap-1 font-semibold shrink-0 ml-2">
                          Scorecard <ChevronRight size={13} />
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB 4: TCL POINTS TABLE, LEADERS & RECORDS */}
        {tab === "tcl_stats" && (
          <div className="space-y-6">
            {/* Tournament Overview Numbers */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[
                ["Matches", `${tournamentRecords.totals.completedMatches}/${tournamentRecords.totals.totalMatches}`],
                ["Total Runs Scored", String(tournamentRecords.totals.totalRuns)],
                ["Wickets Fallen", String(tournamentRecords.totals.totalWickets)],
                ["Boundaries (4s / 6s)", `${tournamentRecords.totals.totalFours} / ${tournamentRecords.totals.totalSixes}`],
              ].map(([lbl, val]) => (
                <div
                  key={lbl}
                  className="bg-surface-card border border-border rounded-xl p-4 shadow-sm"
                >
                  <p className="text-[11px] uppercase tracking-wider text-txt-secondary font-bold">
                    {lbl}
                  </p>
                  <p className="font-mono text-2xl font-bold text-gold mt-1">{val}</p>
                </div>
              ))}
            </div>

            {/* Points Table */}
            <div className="bg-surface-card border border-border rounded-2xl overflow-hidden shadow-sm">
              <div className="px-5 py-4 border-b border-border flex items-center justify-between">
                <h2 className="font-display text-2xl tracking-wider text-gold">
                  TCL STANDINGS &amp; NET RUN RATE
                </h2>
                <span className="text-xs text-txt-secondary font-mono">Win = 2 · Tie/NR = 1</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-surface-secondary text-txt-secondary text-xs uppercase">
                    <tr>
                      <th className="py-3 px-4 text-left">#</th>
                      <th className="py-3 px-4 text-left">Team</th>
                      <th className="py-3 px-3 text-right">P</th>
                      <th className="py-3 px-3 text-right">W</th>
                      <th className="py-3 px-3 text-right">L</th>
                      <th className="py-3 px-3 text-right">NRR</th>
                      <th className="py-3 px-4 text-right">PTS</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/50">
                    {pointsRows.map((r, idx) => (
                      <tr
                        key={r.team.id}
                        className={clsx(
                          r.team.id === auth.teamId && "bg-emerald-50/70"
                        )}
                      >
                        <td className="py-3 px-4 font-mono text-txt-secondary">{idx + 1}</td>
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2.5">
                            <TeamLogo
                              src={r.team.logo_url}
                              name={r.team.name}
                              color={r.team.primary_color}
                              size="sm"
                            />
                            <span
                              className={clsx(
                                "font-medium",
                                r.team.id === auth.teamId && "text-gold font-bold"
                              )}
                            >
                              {r.team.name}
                            </span>
                          </div>
                        </td>
                        <td className="py-3 px-3 text-right font-mono">{r.played}</td>
                        <td className="py-3 px-3 text-right font-mono text-accent-green font-semibold">
                          {r.won}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-accent-red">{r.lost}</td>
                        <td
                          className={clsx(
                            "py-3 px-3 text-right font-mono",
                            r.nrr >= 0 ? "text-accent-green" : "text-accent-red"
                          )}
                        >
                          {r.nrr >= 0 ? "+" : ""}
                          {r.nrr.toFixed(3)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-bold text-gold">
                          {r.points}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Orange Cap, Purple Cap & MVP */}
            <div className="grid gap-5 lg:grid-cols-3">
              {/* Top Run Scorers */}
              <div className="bg-surface-card border border-border rounded-2xl overflow-hidden shadow-sm">
                <div className="px-4 py-3 border-b border-border flex items-center justify-between">
                  <h3 className="font-display text-xl tracking-wider text-gold">MOST RUNS</h3>
                  <Award size={16} className="text-gold" />
                </div>
                <div className="divide-y divide-border/40">
                  {battingLeaders.slice(0, 8).map((b, i) => (
                    <div
                      key={b.playerId}
                      onClick={() => {
                        const match = enrichedPlayers.find((x) => x.player.id === b.playerId);
                        if (match) handleOpenPlayerStats(match);
                      }}
                      className="flex items-center justify-between px-4 py-2.5 gap-2 hover:bg-surface-secondary/60 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium truncate">
                          {i + 1}. {b.name}
                        </p>
                        <p className="text-[11px] text-txt-secondary truncate">
                          {b.teamName} · HS {b.highest} · SR {b.strikeRate}
                        </p>
                      </div>
                      <span className="font-mono font-bold text-gold">{b.runs}</span>
                    </div>
                  ))}
                  {battingLeaders.length === 0 && (
                    <p className="p-6 text-center text-xs text-txt-secondary">No runs scored yet</p>
                  )}
                </div>
              </div>

              {/* Top Wicket Takers */}
              <div className="bg-surface-card border border-border rounded-2xl overflow-hidden shadow-sm">
                <div className="px-4 py-3 border-b border-border flex items-center justify-between">
                  <h3 className="font-display text-xl tracking-wider text-accent-green">
                    MOST WICKETS
                  </h3>
                  <Award size={16} className="text-accent-green" />
                </div>
                <div className="divide-y divide-border/40">
                  {bowlingLeaders.slice(0, 8).map((bw, i) => (
                    <div
                      key={bw.playerId}
                      onClick={() => {
                        const match = enrichedPlayers.find((x) => x.player.id === bw.playerId);
                        if (match) handleOpenPlayerStats(match);
                      }}
                      className="flex items-center justify-between px-4 py-2.5 gap-2 hover:bg-surface-secondary/60 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium truncate">
                          {i + 1}. {bw.name}
                        </p>
                        <p className="text-[11px] text-txt-secondary truncate">
                          {bw.teamName} · {bw.oversDisplay} ov · Econ {bw.economy}
                        </p>
                      </div>
                      <span className="font-mono font-bold text-accent-green">{bw.wickets}W</span>
                    </div>
                  ))}
                  {bowlingLeaders.length === 0 && (
                    <p className="p-6 text-center text-xs text-txt-secondary">No wickets taken yet</p>
                  )}
                </div>
              </div>

              {/* MVP Leaderboard */}
              <div className="bg-surface-card border border-border rounded-2xl overflow-hidden shadow-sm">
                <div className="px-4 py-3 border-b border-border flex items-center justify-between">
                  <h3 className="font-display text-xl tracking-wider text-accent-blue">
                    MVP RACE
                  </h3>
                  <Trophy size={16} className="text-accent-blue" />
                </div>
                <div className="divide-y divide-border/40">
                  {mvpLeaders.slice(0, 8).map((m, i) => (
                    <div
                      key={m.playerId}
                      onClick={() => {
                        const match = enrichedPlayers.find((x) => x.player.id === m.playerId);
                        if (match) handleOpenPlayerStats(match);
                      }}
                      className="flex items-center justify-between px-4 py-2.5 gap-2 hover:bg-surface-secondary/60 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium truncate">
                          {i + 1}. {m.name}
                        </p>
                        <p className="text-[11px] text-txt-secondary truncate">
                          {m.teamName} · {m.runs}R · {m.wickets}W
                        </p>
                      </div>
                      <span className="font-mono font-bold text-accent-blue">{m.mvpPoints}</span>
                    </div>
                  ))}
                  {mvpLeaders.length === 0 && (
                    <p className="p-6 text-center text-xs text-txt-secondary">MVP updates live</p>
                  )}
                </div>
              </div>
            </div>

            {/* Historical Career & TCL Records */}
            <div className="grid gap-5 lg:grid-cols-2">
              <div className="bg-surface-card border border-border rounded-2xl p-5 space-y-3 shadow-sm">
                <h3 className="font-display text-xl tracking-wider text-gold">
                  ALL-TIME CAREER RUN LEADERS
                </h3>
                <div className="divide-y divide-border/40 text-sm">
                  {historical.careerRunLeaders.slice(0, 8).map((r, i) => (
                    <div key={r.playerId} className="py-2 flex items-center justify-between gap-2">
                      <span className="truncate">
                        {i + 1}. <strong className="font-medium">{r.name}</strong>{" "}
                        <span className="text-xs text-txt-secondary">({r.teamName})</span>
                      </span>
                      <span className="font-mono font-bold text-gold shrink-0">
                        {r.runs} <span className="text-xs text-txt-secondary">(HS {r.highestScore})</span>
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="bg-surface-card border border-border rounded-2xl p-5 space-y-3 shadow-sm">
                <h3 className="font-display text-xl tracking-wider text-accent-green">
                  ALL-TIME CAREER WICKET LEADERS
                </h3>
                <div className="divide-y divide-border/40 text-sm">
                  {historical.careerWicketLeaders.slice(0, 8).map((r, i) => (
                    <div key={r.playerId} className="py-2 flex items-center justify-between gap-2">
                      <span className="truncate">
                        {i + 1}. <strong className="font-medium">{r.name}</strong>{" "}
                        <span className="text-xs text-txt-secondary">({r.teamName})</span>
                      </span>
                      <span className="font-mono font-bold text-accent-green shrink-0">
                        {r.wickets}W{" "}
                        <span className="text-xs text-txt-secondary">(Best {r.bestBowling})</span>
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 5: ALL TCL TEAMS & PDF SQUAD SHEETS */}
        {tab === "teams_sheets" && (
          <div className="grid gap-4 md:grid-cols-2">
            {teamSheets.map((sheet, idx) => (
              <div
                key={sheet.id}
                className={clsx(
                  "bg-surface-card border rounded-2xl p-5 space-y-3 shadow-sm",
                  sheet.id === auth.teamId ? "border-gold" : "border-border"
                )}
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
                    onClick={() => {
                      exportTeamSheet(sheet, idx, teamSheets.length);
                      trackActivity(
                        "All Teams & PDFs",
                        `Downloaded ${sheet.name} PDF`,
                        "Downloaded Squad PDF",
                        sheet.name
                      );
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border text-xs text-txt-secondary hover:border-gold hover:text-gold transition-colors shrink-0 disabled:opacity-50"
                  >
                    <Download size={13} />
                    {downloadingTeamId === sheet.id ? "PDF..." : "Sheet PDF"}
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-border/50">
                  {sheet.players.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        const match = enrichedPlayers.find((e) => e.player.id === p.id);
                        if (match) handleOpenPlayerStats(match);
                      }}
                      className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-surface-secondary/50 hover:bg-surface-secondary text-left text-xs transition-colors"
                    >
                      <PlayerPhoto
                        src={p.photo_url}
                        alt={p.name}
                        className="w-7 h-7 rounded-md border border-border/60 shrink-0"
                        iconSize={14}
                      />
                      <div className="min-w-0 flex-1">
                        <p className="font-medium truncate text-txt-primary">{p.name}</p>
                        <p className="text-[10px] text-txt-secondary">{p.role}</p>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </main>

      {/* Player Complete Stats Modal */}
      {selectedPlayerDetail && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 overflow-y-auto"
          onClick={() => setSelectedPlayerId(null)}
        >
          <div
            className="w-full max-w-2xl bg-surface-card border border-border rounded-2xl p-6 space-y-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b border-border pb-4">
              <div className="flex items-center gap-4 min-w-0">
                <PlayerPhoto
                  src={selectedPlayerDetail.player.photo_url}
                  alt={selectedPlayerDetail.player.name}
                  className="w-20 h-20 rounded-xl border border-border shrink-0"
                  iconSize={32}
                />
                <div className="min-w-0">
                  <h2 className="font-display text-3xl tracking-wider text-txt-primary truncate">
                    {selectedPlayerDetail.player.name}
                  </h2>
                  <p className="text-sm font-semibold text-gold">
                    {selectedPlayerDetail.teamName} • {selectedPlayerDetail.player.role}
                  </p>
                  <p className="text-xs text-txt-secondary mt-0.5">
                    Bat: {selectedPlayerDetail.player.batting_style || "—"} • Bowl:{" "}
                    {selectedPlayerDetail.player.bowling_style || "—"}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedPlayerId(null)}
                className="p-2 rounded-lg border border-border text-txt-secondary hover:text-txt-primary"
              >
                <X size={16} />
              </button>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-bold uppercase tracking-wider text-gold">
                TCL 2026 Live Tournament Stats
              </p>
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5 text-center">
                {[
                  ["Runs", `${selectedPlayerDetail.tclRuns}`],
                  ["Innings", `${selectedPlayerDetail.tclInnings}`],
                  ["Strike Rate", `${selectedPlayerDetail.tclSr}`],
                  ["Wickets", `${selectedPlayerDetail.tclWickets}`],
                  ["Economy", `${selectedPlayerDetail.tclEcon}`],
                  ["MVP Pts", `${selectedPlayerDetail.mvpPoints}`],
                ].map(([k, v]) => (
                  <div
                    key={k}
                    className="rounded-xl bg-surface-secondary border border-border p-2.5"
                  >
                    <p className="text-[10px] uppercase text-txt-secondary">{k}</p>
                    <p className="font-mono text-lg font-bold text-txt-primary mt-0.5">{v}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-bold uppercase tracking-wider text-accent-blue flex items-center gap-1.5">
                <UserCircle size={14} /> Complete Career / CricHeroes Stats
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-center">
                {[
                  ["Matches", `${selectedPlayerDetail.career?.matches ?? 0}`],
                  ["Career Runs", `${selectedPlayerDetail.career?.runs ?? 0}`],
                  ["High Score", `${selectedPlayerDetail.career?.highestScore ?? 0}`],
                  ["Bat Avg", `${selectedPlayerDetail.career?.battingAverage ?? 0}`],
                  ["Bat SR", `${selectedPlayerDetail.career?.strikeRate ?? 0}`],
                  ["50s", `${selectedPlayerDetail.career?.fifties ?? 0}`],
                  ["Wickets", `${selectedPlayerDetail.career?.wickets ?? 0}`],
                  ["Best Bowl", selectedPlayerDetail.career?.bestBowling ?? "—"],
                  ["Economy", `${selectedPlayerDetail.career?.economy ?? 0}`],
                  ["Catches", `${selectedPlayerDetail.career?.catches ?? 0}`],
                ].map(([k, v]) => (
                  <div
                    key={k}
                    className="rounded-xl bg-surface-secondary border border-border p-2.5"
                  >
                    <p className="text-[10px] uppercase text-txt-secondary">{k}</p>
                    <p className="font-mono text-base font-bold text-txt-primary mt-0.5">{v}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Match Scorecard Modal */}
      {selectedMatch && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4 overflow-y-auto"
          onClick={() => setSelectedMatchId(null)}
        >
          <div
            className="w-full max-w-4xl bg-surface-card border border-border rounded-2xl p-6 my-8 max-h-[90vh] overflow-y-auto space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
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

export default function DedicatedTeamPortalPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-surface-primary flex items-center justify-center p-6">
          <div className="skeleton w-96 h-48 rounded-2xl" />
        </div>
      }
    >
      <TeamPortalInner />
    </Suspense>
  );
}
