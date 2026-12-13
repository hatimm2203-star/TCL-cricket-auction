"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import { toast } from "sonner";
import {
  ArrowLeftRight,
  CalendarDays,
  CheckCircle2,
  ClipboardEdit,
  History,
  KeyRound,
  LogOut,
  Pencil,
  Play,
  Plus,
  Radio,
  RotateCcw,
  Settings,
  ShieldCheck,
  Sparkles,
  Trash2,
  Trophy,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import { clearSession, getSession, setSession } from "@/lib/session";
import { notifyLiveMatchSync, useLiveMatches } from "@/lib/useLiveMatchData";
import {
  buildAutoCommentary,
  classifyCricketShotZone,
  computeBattingCard,
  computeBowlingCard,
  computeRequiredRate,
  computeRunRate,
  computeSuggestedMatchResult,
  formatBallBadge,
  formatOvers,
  getThisOverBalls,
} from "@/lib/cricketScoring";
import PasscodeGate from "@/components/PasscodeGate";
import MatchScorecardView from "@/components/MatchScorecardView";
import WagonWheelGround from "@/components/WagonWheelGround";
import CricHeroesImportModal from "@/components/CricHeroesImportModal";
import BallAuditModal from "@/components/scoring/BallAuditModal";
import TclRulesSettingsCard from "@/components/scoring/TclRulesSettingsCard";
import TeamActivityMonitorPanel from "@/components/TeamActivityMonitorPanel";
import { TeamLogo } from "@/components/AvatarMedia";
import {
  DEFAULT_TCL_RULE_CONFIG,
  TCL_NO_BALL_REASONS,
  TCL_WICKET_TYPES,
  evaluateDeliveryOutcome,
  getBowlerMatchQuota,
  getPermittedDismissals,
} from "@/lib/tclRules";
import type {
  CricketMatch,
  ExtraType,
  MatchInnings,
  Player,
  TclNoBallReason,
  TclRuleConfig,
  TclSpecialRule,
  Team,
  TossDecision,
  WicketType,
} from "@/types";

type ScoringTab = "scorer" | "fixtures" | "teams" | "settings";

const STAGES = [
  "Group Stage",
  "Quarter-Final",
  "Qualifier",
  "Eliminator",
  "Semi-Final",
  "Final",
];

export default function ScoringAdminPage() {
  const router = useRouter();
  const { matches, innings, balls, loading, refetchMatches } = useLiveMatches(2000);

  const [checkingAuth, setCheckingAuth] = useState(true);
  const [authorized, setAuthorized] = useState(false);
  const [token, setToken] = useState("");
  const [scoringRole, setScoringRole] = useState<"admin" | "scorer">("scorer");

  const [teams, setTeams] = useState<Team[]>([]);
  const [players, setPlayers] = useState<Player[]>([]);
  const [tclConfig, setTclConfig] = useState<TclRuleConfig>(DEFAULT_TCL_RULE_CONFIG);
  const [tab, setTab] = useState<ScoringTab>("scorer");
  const [selectedMatchId, setSelectedMatchId] = useState<string>("");
  const [showCricHeroesImport, setShowCricHeroesImport] = useState(false);

  const loadTeamsAndPlayers = useCallback(async () => {
    const [{ data: tRows }, { data: pRows }, { data: cfgData }] = await Promise.all([
      supabase.from("teams").select("*").order("name"),
      supabase.from("players").select("*").order("name"),
      supabase.rpc("get_tcl_rule_config"),
    ]);
    if (tRows) setTeams(tRows as Team[]);
    if (pRows) setPlayers(pRows as Player[]);
    if (cfgData && typeof cfgData === "object") {
      setTclConfig({ ...DEFAULT_TCL_RULE_CONFIG, ...(cfgData as TclRuleConfig) });
    }
  }, []);

  useEffect(() => {
    let active = true;
    const check = async () => {
      const s = getSession();
      const candidate = s?.scoringToken || s?.adminToken || "";
      if (!candidate) {
        if (active) setCheckingAuth(false);
        return;
      }
      const { data } = await supabase.rpc("verify_scoring_session", {
        p_token: candidate,
      });
      if (!active) return;
      if (data?.valid) {
        setToken(candidate);
        setScoringRole(s?.role === "admin" || s?.scoringRole === "admin" ? "admin" : "scorer");
        setAuthorized(true);
      }
      setCheckingAuth(false);
    };
    check();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (authorized) loadTeamsAndPlayers();
  }, [authorized, loadTeamsAndPlayers]);

  // Auto-select first live or scheduled match
  useEffect(() => {
    if (selectedMatchId && matches.some((m) => m.id === selectedMatchId)) return;
    const preferred =
      matches.find((m) => m.is_broadcast_featured) ??
      matches.find((m) => m.status === "live" || m.status === "innings_break") ??
      matches.find((m) => m.status === "scheduled") ??
      matches[0];
    if (preferred) setSelectedMatchId(preferred.id);
  }, [matches, selectedMatchId]);

  const validateScoringLogin = async (passcode: string) => {
    const { data, error } = await supabase.rpc("verify_scoring_login", {
      p_passcode: passcode,
    });
    if (!error && data?.valid && data?.token) {
      setToken(data.token);
      const role = data.role === "admin" ? "admin" : "scorer";
      setScoringRole(role);
      const cur = getSession();
      setSession({
        ...(cur ?? { role: "scorer" }),
        role: cur?.role === "admin" ? "admin" : "scorer",
        scoringToken: data.token,
        scoringRole: role,
      });
      return true;
    }
    return false;
  };

  if (checkingAuth) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-surface-primary">
        <div className="skeleton w-96 h-48 rounded-2xl" />
      </div>
    );
  }

  if (!authorized) {
    return (
      <PasscodeGate
        title="SCORING ADMIN ACCESS"
        onSuccess={() => {
          setAuthorized(true);
        }}
        onCancel={() => router.push("/")}
        validatePasscode={validateScoringLogin}
      />
    );
  }

  return (
    <div className="min-h-screen bg-surface-primary text-txt-primary relative z-10">
      <header className="sticky top-0 z-40 bg-surface-card border-b border-border shadow-sm">
        <div className="bg-[#009270] text-white">
          <div className="max-w-7xl mx-auto px-5 py-3.5 flex items-center justify-between gap-4 flex-wrap">
            <div className="flex items-center gap-3">
              <ClipboardEdit size={22} className="text-white" />
              <h1 className="font-display text-3xl text-white tracking-wider">TCL SCORING ADMIN</h1>
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-mono font-bold uppercase bg-white/20 text-white">
                {scoringRole}
              </span>
            </div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <Link
                href="/fixtures"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-xs text-white font-semibold transition-colors"
              >
                <CalendarDays size={13} /> Public Fixtures
              </Link>
              <button
                type="button"
                onClick={() => setShowCricHeroesImport(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white text-xs font-semibold transition-colors"
              >
                <Sparkles size={13} /> CricHeroes Import
              </button>
              <Link
                href="/broadcast"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white text-[#007e60] hover:bg-emerald-50 text-xs font-bold transition-colors"
              >
                <Radio size={13} /> Broadcast Control
              </Link>
              <button
                onClick={() => {
                  clearSession();
                  router.push("/");
                }}
                className="inline-flex items-center gap-1.5 text-sm text-emerald-50 hover:text-white transition-colors"
              >
                <LogOut size={15} /> Exit
              </button>
            </div>
          </div>
        </div>

        <div className="max-w-7xl mx-auto px-5 flex gap-1 overflow-x-auto bg-surface-card">
          {[
            { id: "scorer" as const, label: "Live Ball-by-Ball Scorer", icon: Play },
            { id: "fixtures" as const, label: `Fixtures & Schedule (${matches.length})`, icon: CalendarDays },
            ...(scoringRole === "admin"
              ? [{ id: "teams" as const, label: "Team Portal & Live Activity", icon: Users }]
              : []),
            { id: "settings" as const, label: "Scorer Passcode & Settings", icon: Settings },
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

      <main className="max-w-7xl mx-auto px-5 py-7">
        {tab === "scorer" && (
          <LiveScorerPanel
            token={token}
            matches={matches}
            innings={innings}
            balls={balls}
            teams={teams}
            players={players}
            tclConfig={tclConfig}
            selectedMatchId={selectedMatchId}
            onSelectMatch={setSelectedMatchId}
            onGoFixtures={() => setTab("fixtures")}
            onRefresh={refetchMatches}
            onRefreshPlayers={loadTeamsAndPlayers}
            loading={loading}
          />
        )}

        {tab === "fixtures" && (
          <FixturesManagerTab
            token={token}
            matches={matches}
            teams={teams}
            defaultOvers={tclConfig.overs_per_innings}
            onScoreMatch={(matchId) => {
              setSelectedMatchId(matchId);
              setTab("scorer");
            }}
            onRefresh={refetchMatches}
          />
        )}

        {tab === "teams" && scoringRole === "admin" && (
          <TeamActivityMonitorPanel teams={teams} />
        )}

        {tab === "settings" && (
          <ScorerSettingsTab
            token={token}
            tclConfig={tclConfig}
            onUpdateTclConfig={setTclConfig}
          />
        )}
      </main>

      {showCricHeroesImport && (
        <CricHeroesImportModal
          existingPlayers={players}
          onClose={() => setShowCricHeroesImport(false)}
          onImported={loadTeamsAndPlayers}
        />
      )}
    </div>
  );
}

// ─── Live Ball-by-Ball Scorer Tab ───────────────────────────────────────────
function LiveScorerPanel({
  token,
  matches,
  innings,
  balls,
  teams,
  players,
  tclConfig,
  selectedMatchId,
  onSelectMatch,
  onGoFixtures,
  onRefresh,
  onRefreshPlayers,
  loading,
}: {
  token: string;
  matches: CricketMatch[];
  innings: MatchInnings[];
  balls: ReturnType<typeof useLiveMatches>["balls"];
  teams: Team[];
  players: Player[];
  tclConfig: TclRuleConfig;
  selectedMatchId: string;
  onSelectMatch: (id: string) => void;
  onGoFixtures: () => void;
  onRefresh: () => Promise<void>;
  onRefreshPlayers: () => Promise<void>;
  loading: boolean;
}) {
  const teamMap = useMemo(() => new Map(teams.map((t) => [t.id, t])), [teams]);
  const selectedMatch = matches.find((m) => m.id === selectedMatchId) ?? null;

  const inn1 = selectedMatch
    ? innings.find((i) => i.match_id === selectedMatch.id && i.innings_number === 1)
    : undefined;
  const inn2 = selectedMatch
    ? innings.find((i) => i.match_id === selectedMatch.id && i.innings_number === 2)
    : undefined;
  const activeInnings = selectedMatch
    ? selectedMatch.current_innings === 2
      ? inn2
      : inn1
    : undefined;

  const [busy, setBusy] = useState(false);

  // Start / setup innings state
  const [tossWinnerId, setTossWinnerId] = useState("");
  const [tossDecision, setTossDecision] = useState<TossDecision>("bat");
  const [oversInput, setOversInput] = useState(tclConfig.overs_per_innings || 6);
  const [openStrikerId, setOpenStrikerId] = useState("");
  const [openNonStrikerId, setOpenNonStrikerId] = useState("");
  const [openBowlerId, setOpenBowlerId] = useState("");

  // Quick-add player modal
  const [quickPlayerTeamId, setQuickPlayerTeamId] = useState<string | null>(null);
  const [quickPlayerName, setQuickPlayerName] = useState("");
  const [quickPlayerRole, setQuickPlayerRole] = useState("Batsman");

  // Extra runs mode (Wide / No Ball / Bye / Leg Bye / Dead Ball / Penalty / Curtain Bye / Special No-Ball)
  const [extraMenu, setExtraMenu] = useState<
    | ExtraType
    | "curtain_bye"
    | "no_ball_running_line"
    | "no_ball_third_bounce"
    | "no_ball_outside_pitch"
    | "dead_ball"
    | null
  >(null);
  const [noBallReasonDraft, setNoBallReasonDraft] = useState<TclNoBallReason>("front_foot");
  const [auditInningsId, setAuditInningsId] = useState<string | null>(null);

  // Staged score selection awaiting explicit Confirm
  const [pendingBall, setPendingBall] = useState<{
    key: string;
    label: string;
    runsBat?: number;
    runsExtras?: number;
    extraType?: ExtraType | null;
    specialRule?: TclSpecialRule | null;
    noBallReason?: TclNoBallReason | null;
  } | null>(null);
  const [selectedShot, setSelectedShot] = useState<{
    x: number;
    y: number;
    zone: string;
  } | null>(null);
  const [leftHanded, setLeftHanded] = useState(false);
  const [commentaryDraft, setCommentaryDraft] = useState("");
  const [commentaryEdited, setCommentaryEdited] = useState(false);

  // Wicket modal
  const [wicketModalOpen, setWicketModalOpen] = useState(false);
  const [wicketType, setWicketType] = useState<WicketType>("bowled");
  const [dismissedId, setDismissedId] = useState("");
  const [fielderId, setFielderId] = useState("");
  const [nextBatsmanId, setNextBatsmanId] = useState("");
  const [wicketRunsBat, setWicketRunsBat] = useState(0);
  const [wicketExtraType, setWicketExtraType] = useState<ExtraType | null>(null);
  const [wicketSpecialRule, setWicketSpecialRule] = useState<TclSpecialRule | null>(null);
  const [wicketExtraRuns, setWicketExtraRuns] = useState(0);

  // Finish match modal
  const [finishModalOpen, setFinishModalOpen] = useState(false);
  const [winnerTeamId, setWinnerTeamId] = useState("");
  const [resultSummary, setResultSummary] = useState("");
  const [motmPlayerId, setMotmPlayerId] = useState("");

  const targetInningsNumber: 1 | 2 = useMemo(() => {
    if (!selectedMatch) return 1;
    if (selectedMatch.status === "innings_break") return 2;
    if (inn1?.is_completed && !inn2) return 2;
    return selectedMatch.current_innings === 2 ? 2 : 1;
  }, [selectedMatch, inn1, inn2]);

  const setupKey = selectedMatch ? `${selectedMatch.id}:${targetInningsNumber}` : "";
  const lastSetupKeyRef = useRef<string>("");

  // Sync setup defaults only when switching matches or transitioning innings
  useEffect(() => {
    if (!selectedMatch || !setupKey || lastSetupKeyRef.current === setupKey) return;
    lastSetupKeyRef.current = setupKey;
    setTossWinnerId(selectedMatch.toss_winner_id || selectedMatch.team_a_id);
    setTossDecision(selectedMatch.toss_decision || "bat");
    setOversInput(selectedMatch.overs_limit || tclConfig.overs_per_innings || 6);
    setOpenStrikerId("");
    setOpenNonStrikerId("");
    setOpenBowlerId("");
    setPendingBall(null);
    setExtraMenu(null);
    setSelectedShot(null);
    setCommentaryDraft("");
    setCommentaryEdited(false);
  }, [selectedMatch, setupKey, tclConfig.overs_per_innings]);

  // Auto-generate live commentary whenever pending delivery or ground shot direction updates
  useEffect(() => {
    if (commentaryEdited) return;
    if (!pendingBall) {
      setCommentaryDraft("");
      return;
    }
    const strikerName =
      players.find((p) => p.id === activeInnings?.striker_player_id)?.name ?? "Batter";
    const bowlerName =
      players.find((p) => p.id === activeInnings?.current_bowler_id)?.name ?? "Bowler";
    setCommentaryDraft(
      buildAutoCommentary({
        batterName: strikerName,
        bowlerName,
        runsBat: pendingBall.runsBat ?? 0,
        runsExtras: pendingBall.runsExtras ?? 0,
        extraType: pendingBall.extraType ?? null,
        shotZone: selectedShot?.zone ?? null,
        specialRule: pendingBall.specialRule ?? null,
        noBallReason: pendingBall.noBallReason ?? null,
      })
    );
  }, [
    pendingBall,
    selectedShot,
    commentaryEdited,
    players,
    activeInnings?.striker_player_id,
    activeInnings?.current_bowler_id,
  ]);

  const plannedTeams = useMemo(() => {
    if (!selectedMatch) return { batTeamId: "", bowlTeamId: "" };
    if (targetInningsNumber === 2 && inn1) {
      return {
        batTeamId: inn1.bowling_team_id,
        bowlTeamId: inn1.batting_team_id,
      };
    }
    const tw = tossWinnerId || selectedMatch.team_a_id;
    const other = tw === selectedMatch.team_a_id ? selectedMatch.team_b_id : selectedMatch.team_a_id;
    if (tossDecision === "bat") {
      return { batTeamId: tw, bowlTeamId: other };
    }
    return { batTeamId: other, bowlTeamId: tw };
  }, [selectedMatch, targetInningsNumber, inn1, tossWinnerId, tossDecision]);

  const playersForTeam = useCallback(
    (teamId?: string | null) => {
      if (!teamId) return [];
      const squad = players.filter((p) => p.sold_to === teamId);
      return squad.length > 0 ? squad : players;
    },
    [players]
  );

  if (loading) {
    return <div className="skeleton h-64 rounded-2xl" />;
  }

  if (matches.length === 0) {
    return (
      <div className="bg-surface-card border border-border rounded-2xl p-12 text-center space-y-4">
        <CalendarDays size={44} className="mx-auto text-gold opacity-50" />
        <h2 className="font-display text-3xl tracking-wider text-gold">
          CREATE A MATCH FIXTURE TO START SCORING
        </h2>
        <p className="text-sm text-txt-secondary max-w-md mx-auto">
          No matches have been scheduled yet. Create your first match or generate fixtures across all 8 teams.
        </p>
        <button
          type="button"
          onClick={onGoFixtures}
          className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-gold hover:bg-gold-dim text-surface-primary font-display tracking-wider"
        >
          <Plus size={16} /> GO TO FIXTURES &amp; SCHEDULE
        </button>
      </div>
    );
  }

  const handleFeatureBroadcast = async () => {
    if (!selectedMatch || busy) return;
    setBusy(true);
    try {
      const { data, error } = await supabase.rpc("scoring_set_broadcast_match", {
        p_token: token,
        p_match_id: selectedMatch.id,
        p_switch_broadcast_mode: true,
      });
      if (error || data?.error) {
        toast.error(data?.error || error?.message || "Failed to send match to Broadcast");
        return;
      }
      toast.success(
        `Match #${selectedMatch.match_number} is now LIVE on Broadcast Control & OBS Final Output!`
      );
      await onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const handleStartInnings = async () => {
    if (!selectedMatch || busy) return;
    if (!plannedTeams.batTeamId || !plannedTeams.bowlTeamId) {
      toast.error("Select batting and bowling teams");
      return;
    }
    if (!openStrikerId || !openNonStrikerId || !openBowlerId) {
      toast.error("Select Striker, Non-Striker, and Opening Bowler");
      return;
    }
    if (openStrikerId === openNonStrikerId) {
      toast.error("Striker and Non-Striker must be different players");
      return;
    }

    setBusy(true);
    try {
      const { data, error } = await supabase.rpc("scoring_start_match_innings", {
        p_token: token,
        p_match_id: selectedMatch.id,
        p_innings_number: targetInningsNumber,
        p_batting_team_id: plannedTeams.batTeamId,
        p_bowling_team_id: plannedTeams.bowlTeamId,
        p_toss_winner_id: tossWinnerId || selectedMatch.team_a_id,
        p_toss_decision: tossDecision,
        p_overs_limit: oversInput,
        p_striker_id: openStrikerId,
        p_non_striker_id: openNonStrikerId,
        p_bowler_id: openBowlerId,
      });
      if (error || data?.error) {
        toast.error(data?.error || error?.message || "Failed to start innings");
        return;
      }
      toast.success(`Innings ${targetInningsNumber} started!`);
      notifyLiveMatchSync("innings_started");
      await onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const handleQuickAddPlayer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickPlayerTeamId || !quickPlayerName.trim() || busy) return;
    setBusy(true);
    try {
      const { data, error } = await supabase.rpc("scoring_quick_add_player", {
        p_token: token,
        p_name: quickPlayerName.trim(),
        p_role: quickPlayerRole,
        p_team_id: quickPlayerTeamId,
      });
      if (error || data?.error) {
        toast.error(data?.error || error?.message || "Failed to add player");
        return;
      }
      toast.success(`Added ${quickPlayerName.trim()} to team squad`);
      setQuickPlayerName("");
      setQuickPlayerTeamId(null);
      await Promise.all([onRefresh(), onRefreshPlayers()]);
    } finally {
      setBusy(false);
    }
  };

  const resolveActiveDeliveryModifier = (): {
    extraType: ExtraType | null;
    specialRule: TclSpecialRule | null;
  } => {
    if (pendingBall?.specialRule === "dead_ball" || extraMenu === "dead_ball") {
      return { extraType: null, specialRule: "dead_ball" };
    }
    const extraType: ExtraType | null =
      pendingBall?.extraType ??
      (extraMenu === "wide" ||
      extraMenu === "noball" ||
      extraMenu === "bye" ||
      extraMenu === "legbye"
        ? extraMenu
        : extraMenu === "no_ball_running_line" ||
            extraMenu === "no_ball_third_bounce" ||
            extraMenu === "no_ball_outside_pitch"
          ? "noball"
          : extraMenu === "curtain_bye"
            ? "bye"
            : null);
    return { extraType, specialRule: pendingBall?.specialRule ?? null };
  };

  const openWicketModalForDelivery = (
    preExtra: ExtraType | null,
    preSpecialRule: TclSpecialRule | null = null,
    preferRunOut = false
  ) => {
    const isDeadBall = preSpecialRule === "dead_ball";
    const effExtra = isDeadBall ? null : preExtra;
    const effSpecial: TclSpecialRule | null = isDeadBall ? "dead_ball" : null;
    const permitted = getPermittedDismissals({
      extraType: effExtra,
      specialRule: effSpecial,
      isFreeHit: Boolean(activeInnings?.is_free_hit),
    });
    const defaultWicket: WicketType =
      preferRunOut || effExtra || isDeadBall
        ? permitted.allowed.includes("run_out")
          ? "run_out"
          : permitted.allowed[0] ?? "run_out"
        : permitted.allowed[0] ?? "run_out";
    const initialExtraRuns =
      effExtra === "wide"
        ? Math.max(
            0,
            pendingBall?.extraType === "wide" ? (pendingBall.runsExtras ?? 1) - 1 : 0
          )
        : effExtra === "bye" || effExtra === "legbye"
          ? Math.max(
              1,
              pendingBall?.extraType === effExtra ? pendingBall.runsExtras ?? 1 : 1
            )
          : 0;
    const initialBatRuns =
      effExtra === "noball" && pendingBall?.extraType === "noball"
        ? Math.max(0, pendingBall.runsBat ?? 0)
        : 0;

    setPendingBall(null);
    setExtraMenu(null);
    setWicketExtraType(effExtra);
    setWicketSpecialRule(effSpecial);
    setWicketExtraRuns(initialExtraRuns);
    setDismissedId(activeInnings?.striker_player_id || "");
    setWicketType(defaultWicket);
    setFielderId("");
    setNextBatsmanId(availableNextBatters[0]?.id ?? "");
    setWicketRunsBat(initialBatRuns);
    setWicketModalOpen(true);
  };

  const handleRecordBall = async (payload: {
    runsBat?: number;
    runsExtras?: number;
    extraType?: ExtraType | null;
    isWicket?: boolean;
    wicketType?: WicketType | null;
    dismissedId?: string | null;
    fielderId?: string | null;
    nextBatsmanId?: string | null;
    commentary?: string | null;
    shotX?: number | null;
    shotY?: number | null;
    shotZone?: string | null;
    specialRule?: TclSpecialRule | null;
    noBallReason?: TclNoBallReason | null;
  }) => {
    if (!activeInnings || busy) return;
    setBusy(true);
    try {
      const { data, error } = await supabase.rpc("scoring_record_ball", {
        p_token: token,
        p_innings_id: activeInnings.id,
        p_runs_bat: payload.runsBat ?? 0,
        p_runs_extras: payload.runsExtras ?? 0,
        p_extra_type: payload.extraType ?? null,
        p_is_wicket: payload.isWicket ?? false,
        p_wicket_type: payload.wicketType ?? null,
        p_dismissed_player_id: payload.dismissedId ?? null,
        p_fielder_id: payload.fielderId ?? null,
        p_next_batsman_id: payload.nextBatsmanId ?? null,
        p_commentary: payload.commentary ?? null,
        p_shot_x: payload.shotX ?? null,
        p_shot_y: payload.shotY ?? null,
        p_shot_zone: payload.shotZone ?? null,
        p_special_rule: payload.specialRule ?? null,
        p_no_ball_reason: payload.noBallReason ?? null,
      });
      if (error || data?.error) {
        toast.error(data?.error || error?.message || "Failed to record ball");
        return;
      }
      setPendingBall(null);
      setExtraMenu(null);
      setSelectedShot(null);
      setCommentaryDraft("");
      setCommentaryEdited(false);
      if (data?.over_finished) {
        toast.info("Over complete! Select the next bowler.");
      }
      notifyLiveMatchSync("ball_recorded");
      await onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const handleUndoLastBall = async () => {
    if (!activeInnings || busy) return;
    setBusy(true);
    try {
      const { data, error } = await supabase.rpc("scoring_undo_last_ball", {
        p_token: token,
        p_innings_id: activeInnings.id,
      });
      if (error || data?.error) {
        toast.error(data?.error || error?.message || "Failed to undo ball");
        return;
      }
      toast.info("Last ball undone");
      notifyLiveMatchSync("ball_undone");
      await onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const handleResetMatch = async () => {
    if (!selectedMatch || busy) return;
    if (
      !confirm(
        `Clear ALL recorded balls, innings, and scores for Match #${selectedMatch.match_number}? The fixture stays ready to start fresh.`
      )
    ) {
      return;
    }
    setBusy(true);
    try {
      const { data, error } = await supabase.rpc("scoring_reset_match", {
        p_token: token,
        p_match_id: selectedMatch.id,
      });
      if (error || data?.error) {
        toast.error(data?.error || error?.message || "Failed to clear match");
        return;
      }
      lastSetupKeyRef.current = "";
      setPendingBall(null);
      setExtraMenu(null);
      setSelectedShot(null);
      setCommentaryDraft("");
      setCommentaryEdited(false);
      toast.success(`Match #${selectedMatch.match_number} cleared & reset!`);
      notifyLiveMatchSync("match_reset");
      await onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const handleUpdatePlayers = async (opts: {
    strikerId?: string | null;
    nonStrikerId?: string | null;
    bowlerId?: string | null;
    swap?: boolean;
  }) => {
    if (!activeInnings || busy) return;
    setBusy(true);
    try {
      const { data, error } = await supabase.rpc("scoring_set_active_players", {
        p_token: token,
        p_innings_id: activeInnings.id,
        p_striker_id: opts.strikerId ?? null,
        p_non_striker_id: opts.nonStrikerId ?? null,
        p_bowler_id: opts.bowlerId ?? null,
        p_swap_strike: Boolean(opts.swap),
      });
      if (error || data?.error) {
        toast.error(data?.error || error?.message || "Update failed");
        return;
      }
      notifyLiveMatchSync("players_updated");
      await onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const handleEndInnings = async () => {
    if (!activeInnings || busy) return;
    if (
      !confirm(
        `End Innings ${activeInnings.innings_number} (${activeInnings.total_runs}/${activeInnings.wickets})?`
      )
    ) {
      return;
    }
    setBusy(true);
    try {
      const { data, error } = await supabase.rpc("scoring_end_innings", {
        p_token: token,
        p_innings_id: activeInnings.id,
      });
      if (error || data?.error) {
        toast.error(data?.error || error?.message || "Failed to end innings");
        return;
      }
      toast.success("Innings completed!");
      notifyLiveMatchSync("innings_ended");
      await onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const openFinishModal = () => {
    if (!selectedMatch) return;
    const batSquadSize = Math.min(
      tclConfig.players_per_team || 8,
      inn2 ? playersForTeam(inn2.batting_team_id).length : 8
    );
    const suggested = computeSuggestedMatchResult(
      selectedMatch,
      inn1,
      inn2,
      teams,
      batSquadSize
    );
    setWinnerTeamId(suggested?.winnerTeamId ?? selectedMatch.team_a_id);
    setResultSummary(suggested?.summary ?? "");
    setMotmPlayerId(selectedMatch.man_of_the_match_player_id ?? "");
    setFinishModalOpen(true);
  };

  const handleQuickCompleteMatch = async () => {
    if (!selectedMatch || busy) return;
    const batSquadSize = Math.min(
      tclConfig.players_per_team || 8,
      inn2 ? playersForTeam(inn2.batting_team_id).length : 8
    );
    const suggested = computeSuggestedMatchResult(
      selectedMatch,
      inn1,
      inn2,
      teams,
      batSquadSize
    );
    setBusy(true);
    try {
      const { data, error } = await supabase.rpc("scoring_complete_match", {
        p_token: token,
        p_match_id: selectedMatch.id,
        p_winner_team_id: suggested?.winnerTeamId ?? null,
        p_result_summary: suggested?.summary?.trim() || "Match Completed",
        p_man_of_match_id: selectedMatch.man_of_the_match_player_id ?? null,
      });
      if (error || data?.error) {
        toast.error(data?.error || error?.message || "Failed to complete match");
        return;
      }
      toast.success(
        suggested?.summary
          ? `Match completed: ${suggested.summary}`
          : "Match completed & Points Table updated!"
      );
      notifyLiveMatchSync("match_completed");
      await onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const handleCompleteMatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedMatch || busy) return;
    setBusy(true);
    try {
      const { data, error } = await supabase.rpc("scoring_complete_match", {
        p_token: token,
        p_match_id: selectedMatch.id,
        p_winner_team_id: winnerTeamId || null,
        p_result_summary: resultSummary.trim() || null,
        p_man_of_match_id: motmPlayerId || null,
      });
      if (error || data?.error) {
        toast.error(data?.error || error?.message || "Failed to finish match");
        return;
      }
      setFinishModalOpen(false);
      toast.success("Match finished & Points Table updated!");
      notifyLiveMatchSync("match_completed");
      await onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const matchBalls = selectedMatch
    ? balls.filter((b) => b.match_id === selectedMatch.id)
    : [];

  const innBalls = activeInnings
    ? balls
        .filter((b) => b.innings_id === activeInnings.id)
        .sort((a, b) => a.sequence_number - b.sequence_number)
    : [];

  const battingSquad = activeInnings ? playersForTeam(activeInnings.batting_team_id) : [];
  const bowlingSquad = activeInnings ? playersForTeam(activeInnings.bowling_team_id) : [];

  const battingCard = activeInnings
    ? computeBattingCard(
        innBalls,
        players,
        activeInnings.striker_player_id,
        activeInnings.non_striker_player_id
      )
    : [];
  const bowlingCard = activeInnings
    ? computeBowlingCard(innBalls, players, activeInnings.current_bowler_id)
    : [];

  const strikerStat = battingCard.find(
    (b) => b.playerId === activeInnings?.striker_player_id
  );
  const nonStrikerStat = battingCard.find(
    (b) => b.playerId === activeInnings?.non_striker_player_id
  );
  const bowlerStat = bowlingCard.find(
    (bw) => bw.playerId === activeInnings?.current_bowler_id
  );

  const dismissedIds = new Set(battingCard.filter((b) => b.isOut).map((b) => b.playerId));
  const availableNextBatters = battingSquad.filter(
    (p) =>
      !dismissedIds.has(p.id) &&
      p.id !== activeInnings?.striker_player_id &&
      p.id !== activeInnings?.non_striker_player_id
  );

  const thisOver = activeInnings
    ? getThisOverBalls(innBalls, activeInnings.legal_balls)
    : { overNumber: 0, balls: [] };

  const bothInningsCompleted = Boolean(inn1?.is_completed && inn2?.is_completed);

  const needsInningsSetup = Boolean(
    selectedMatch &&
      selectedMatch.status !== "completed" &&
      !bothInningsCompleted &&
      (!activeInnings || activeInnings.is_completed || selectedMatch.status === "innings_break")
  );

  const batTeam = activeInnings ? teamMap.get(activeInnings.batting_team_id) : undefined;
  const bowlTeam = activeInnings ? teamMap.get(activeInnings.bowling_team_id) : undefined;
  const overCompletedNeedBowler = Boolean(
    activeInnings &&
      !activeInnings.is_completed &&
      !activeInnings.current_bowler_id &&
      activeInnings.legal_balls > 0
  );

  return (
    <div className="space-y-6">
      {/* Match Selector + Broadcast Link Bar */}
      <div className="bg-surface-card border border-border rounded-2xl p-5 flex items-center justify-between gap-4 flex-wrap">
        <div className="flex-1 min-w-[260px]">
          <label className="block text-[11px] font-mono uppercase tracking-wider text-txt-secondary mb-1.5">
            Select Match to Score
          </label>
          <select
            value={selectedMatchId}
            onChange={(e) => onSelectMatch(e.target.value)}
            className="w-full px-3.5 py-2.5 bg-surface-secondary border border-border rounded-xl text-sm text-txt-primary focus:outline-none focus:border-gold"
          >
            {matches.map((m) => {
              const tA = teamMap.get(m.team_a_id)?.name ?? "Team A";
              const tB = teamMap.get(m.team_b_id)?.name ?? "Team B";
              return (
                <option key={m.id} value={m.id}>
                  #{m.match_number} · {tA} vs {tB} ({m.stage} · {m.status.toUpperCase()})
                  {m.is_broadcast_featured ? " [ON AIR]" : ""}
                </option>
              );
            })}
          </select>
        </div>

        {selectedMatch && (
          <div className="flex items-center gap-2.5 flex-wrap">
            <button
              type="button"
              disabled={busy}
              onClick={handleFeatureBroadcast}
              className={clsx(
                "inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold transition-colors",
                selectedMatch.is_broadcast_featured
                  ? "bg-accent-green/15 border border-accent-green/40 text-accent-green"
                  : "bg-accent-blue hover:bg-accent-blue/85 text-white"
              )}
            >
              <Radio size={14} />
              {selectedMatch.is_broadcast_featured
                ? "ON AIR IN BROADCAST ✓"
                : "SEND LIVE TO BROADCAST & OBS"}
            </button>
            {selectedMatch.status !== "completed" && (bothInningsCompleted || inn2) && (
              <button
                type="button"
                disabled={busy}
                onClick={openFinishModal}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-accent-green hover:bg-accent-green/85 text-white text-xs font-bold tracking-wide shadow transition-colors disabled:opacity-40"
              >
                <Trophy size={14} /> Complete Match
              </button>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={handleResetMatch}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-accent-red/40 bg-accent-red/10 text-accent-red hover:bg-accent-red/20 text-xs font-semibold transition-colors disabled:opacity-40"
              title="Clear all balls and innings for this test match"
            >
              <RotateCcw size={13} /> Clear / Reset Match
            </button>
          </div>
        )}
      </div>

      {selectedMatch && selectedMatch.status !== "completed" && bothInningsCompleted && (
        <div className="bg-surface-card border-2 border-accent-green/60 rounded-2xl p-6 space-y-4 shadow-md">
          <div className="flex items-center justify-between flex-wrap gap-4">
            <div className="space-y-1">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-accent-green/15 text-accent-green text-[11px] font-mono font-bold uppercase tracking-wider">
                <CheckCircle2 size={12} /> 2 Innings Completed
              </span>
              <h2 className="font-display text-2xl sm:text-3xl tracking-wider text-txt-primary">
                READY TO COMPLETE MATCH #{selectedMatch.match_number}
              </h2>
              {inn1 && inn2 && (
                <p className="text-sm text-txt-secondary font-mono">
                  {teamMap.get(inn1.batting_team_id)?.name ?? "1st Inn"}:{" "}
                  <strong className="text-txt-primary">
                    {inn1.total_runs}/{inn1.wickets}
                  </strong>{" "}
                  ({formatOvers(inn1.legal_balls)} ov) &nbsp;vs&nbsp;{" "}
                  {teamMap.get(inn2.batting_team_id)?.name ?? "2nd Inn"}:{" "}
                  <strong className="text-txt-primary">
                    {inn2.total_runs}/{inn2.wickets}
                  </strong>{" "}
                  ({formatOvers(inn2.legal_balls)} ov)
                </p>
              )}
              {(() => {
                const batSquadSize = Math.min(
                  tclConfig.players_per_team || 8,
                  inn2 ? playersForTeam(inn2.batting_team_id).length : 8
                );
                const suggested = computeSuggestedMatchResult(
                  selectedMatch,
                  inn1,
                  inn2,
                  teams,
                  batSquadSize
                );
                return suggested?.summary ? (
                  <p className="text-sm font-bold text-accent-green pt-1">
                    Result: {suggested.summary}
                  </p>
                ) : null;
              })()}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={busy}
                onClick={handleQuickCompleteMatch}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-accent-green hover:bg-accent-green/85 text-white font-display text-lg tracking-wider shadow-lg transition-colors disabled:opacity-50"
              >
                <Trophy size={18} /> {busy ? "COMPLETING..." : "COMPLETE MATCH"}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={openFinishModal}
                className="inline-flex items-center gap-1.5 px-4 py-3 rounded-xl border border-gold/60 text-gold hover:bg-gold/10 text-xs font-semibold transition-colors disabled:opacity-50"
              >
                Choose MOM / Edit Result
              </button>
            </div>
          </div>
        </div>
      )}

      {selectedMatch && needsInningsSetup && (
        <div className="bg-surface-card border border-gold/40 rounded-2xl p-6 space-y-5">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div>
              <h2 className="font-display text-2xl tracking-wider text-gold">
                SETUP INNINGS {targetInningsNumber}
              </h2>
              <p className="text-xs text-txt-secondary">
                {targetInningsNumber === 2 && inn1
                  ? `1st Innings finished: ${teamMap.get(inn1.batting_team_id)?.name} scored ${inn1.total_runs}/${inn1.wickets}. Target is ${inn1.total_runs + 1} runs.`
                  : "Confirm toss decision, overs limit, opening batters, and opening bowler."}
              </p>
            </div>
          </div>

          {targetInningsNumber === 1 && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs text-txt-secondary mb-1.5">Toss Won By</label>
                <select
                  value={tossWinnerId}
                  onChange={(e) => setTossWinnerId(e.target.value)}
                  className="w-full px-3 py-2.5 bg-surface-secondary border border-border rounded-lg text-sm"
                >
                  <option value={selectedMatch.team_a_id}>
                    {teamMap.get(selectedMatch.team_a_id)?.name ?? "Team A"}
                  </option>
                  <option value={selectedMatch.team_b_id}>
                    {teamMap.get(selectedMatch.team_b_id)?.name ?? "Team B"}
                  </option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-txt-secondary mb-1.5">Toss Decision</label>
                <select
                  value={tossDecision}
                  onChange={(e) => setTossDecision(e.target.value as TossDecision)}
                  className="w-full px-3 py-2.5 bg-surface-secondary border border-border rounded-lg text-sm"
                >
                  <option value="bat">Elected to Bat</option>
                  <option value="bowl">Elected to Bowl</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-txt-secondary mb-1.5">Overs Per Innings</label>
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={oversInput}
                  onChange={(e) => setOversInput(Math.max(1, Number(e.target.value)))}
                  className="w-full px-3 py-2.5 bg-surface-secondary border border-border rounded-lg text-sm font-mono"
                />
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
            <div className="p-4 rounded-xl bg-surface-secondary/50 border border-border space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-gold">
                  Batting: {teamMap.get(plannedTeams.batTeamId)?.name ?? "Team"}
                </span>
                <button
                  type="button"
                  onClick={() => setQuickPlayerTeamId(plannedTeams.batTeamId)}
                  className="inline-flex items-center gap-1 text-[11px] text-txt-secondary hover:text-gold"
                >
                  <UserPlus size={12} /> + Add Player
                </button>
              </div>
              <div>
                <label className="block text-xs text-txt-secondary mb-1">Striker *</label>
                <select
                  value={openStrikerId}
                  onChange={(e) => setOpenStrikerId(e.target.value)}
                  className="w-full px-3 py-2 bg-surface-card border border-border rounded-lg text-sm"
                >
                  <option value="">Select Striker...</option>
                  {playersForTeam(plannedTeams.batTeamId).map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.role})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-txt-secondary mb-1">Non-Striker *</label>
                <select
                  value={openNonStrikerId}
                  onChange={(e) => setOpenNonStrikerId(e.target.value)}
                  className="w-full px-3 py-2 bg-surface-card border border-border rounded-lg text-sm"
                >
                  <option value="">Select Non-Striker...</option>
                  {playersForTeam(plannedTeams.batTeamId).map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.role})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-surface-secondary/50 border border-border space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-accent-green">
                  Bowling: {teamMap.get(plannedTeams.bowlTeamId)?.name ?? "Team"}
                </span>
                <button
                  type="button"
                  onClick={() => setQuickPlayerTeamId(plannedTeams.bowlTeamId)}
                  className="inline-flex items-center gap-1 text-[11px] text-txt-secondary hover:text-gold"
                >
                  <UserPlus size={12} /> + Add Player
                </button>
              </div>
              <div>
                <label className="block text-xs text-txt-secondary mb-1">Opening Bowler *</label>
                <select
                  value={openBowlerId}
                  onChange={(e) => setOpenBowlerId(e.target.value)}
                  className="w-full px-3 py-2 bg-surface-card border border-border rounded-lg text-sm"
                >
                  <option value="">Select Bowler...</option>
                  {playersForTeam(plannedTeams.bowlTeamId).map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.role})
                    </option>
                  ))}
                </select>
              </div>
              <div className="pt-4">
                <button
                  type="button"
                  disabled={busy || !openStrikerId || !openNonStrikerId || !openBowlerId}
                  onClick={handleStartInnings}
                  className="w-full py-3 rounded-xl bg-gold hover:bg-gold-dim text-surface-primary font-display text-xl tracking-wider transition-colors disabled:opacity-40"
                >
                  START INNINGS {targetInningsNumber}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {selectedMatch && activeInnings && !activeInnings.is_completed && selectedMatch.status === "live" && (
        <div className="space-y-6">
          {/* Live Scoreboard Hero */}
          <div className="bg-surface-card border border-gold/45 rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-4 flex-wrap">
              <div className="flex items-center gap-3.5">
                {batTeam && (
                  <TeamLogo
                    src={batTeam.logo_url}
                    name={batTeam.name}
                    color={batTeam.primary_color}
                    size="lg"
                  />
                )}
                <div>
                  <p className="text-xs font-mono uppercase tracking-wider text-gold">
                    INNINGS {activeInnings.innings_number} • VS {bowlTeam?.name ?? "BOWLING"}
                  </p>
                  <h2 className="font-display text-3xl sm:text-4xl tracking-wider">
                    {batTeam?.name ?? "BATTING TEAM"}
                  </h2>
                </div>
              </div>

              <div className="text-right">
                <p className="font-mono text-4xl sm:text-5xl font-extrabold text-gold leading-none">
                  {activeInnings.total_runs}/{activeInnings.wickets}
                </p>
                <p className="font-mono text-sm text-txt-secondary mt-1">
                  Overs: <strong className="text-txt-primary">{formatOvers(activeInnings.legal_balls)}</strong> / {selectedMatch.overs_limit} · CRR{" "}
                  <strong className="text-txt-primary">
                    {computeRunRate(activeInnings.total_runs, activeInnings.legal_balls)}
                  </strong>
                </p>
              </div>
            </div>

            {activeInnings.target_runs && (
              (() => {
                const eq = computeRequiredRate(
                  activeInnings.target_runs,
                  activeInnings.total_runs,
                  activeInnings.legal_balls,
                  selectedMatch.overs_limit
                );
                return (
                  <div className="px-4 py-2.5 rounded-xl bg-gold/10 border border-gold/30 flex items-center justify-between flex-wrap gap-2 text-xs">
                    <span className="font-semibold text-gold">
                      Target: {activeInnings.target_runs} ·{" "}
                      {eq.runsNeeded === 0
                        ? "Target Achieved!"
                        : `Need ${eq.runsNeeded} runs off ${eq.ballsRemaining} balls`}
                    </span>
                    <span className="font-mono text-txt-primary">RRR {eq.requiredRate}</span>
                  </div>
                );
              })()
            )}

            {overCompletedNeedBowler && (
              <div className="px-4 py-3 rounded-xl bg-amber-100 border border-amber-400 text-amber-950 text-sm font-semibold">
                Over {Math.floor(activeInnings.legal_balls / 6)} complete! Select the next bowler below before scoring the next delivery.
              </div>
            )}

            {activeInnings.is_free_hit && (
              <div className="px-4 py-2.5 rounded-xl bg-amber-100 border-2 border-amber-500 text-amber-950 text-xs font-mono font-bold uppercase tracking-wider flex items-center justify-between flex-wrap gap-2 animate-pulse">
                <span>★ FREE HIT ACTIVE ON NEXT DELIVERY</span>
                <span className="text-[11px] text-amber-900 font-sans normal-case font-medium">
                  Bowled / Caught / Hit Wicket disabled (Run Out, Hit Twice, Obstructing Field still apply)
                </span>
              </div>
            )}

            {/* Active Crease & Bowler Controls */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 pt-2">
              {/* Striker */}
              <div className="p-3.5 rounded-xl bg-surface-secondary/60 border border-gold/40 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-gold">
                    Striker *
                  </span>
                  <span className="font-mono text-xs text-txt-primary">
                    {strikerStat ? `${strikerStat.runs} (${strikerStat.balls}) · ${strikerStat.fours}x4 ${strikerStat.sixes}x6` : "0 (0)"}
                  </span>
                </div>
                <select
                  value={activeInnings.striker_player_id ?? ""}
                  onChange={(e) => handleUpdatePlayers({ strikerId: e.target.value || null })}
                  className="w-full px-2.5 py-2 bg-surface-card border border-border rounded-lg text-xs"
                >
                  <option value="">Select Striker...</option>
                  {battingSquad.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* Non-Striker */}
              <div className="p-3.5 rounded-xl bg-surface-secondary/60 border border-border space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-txt-secondary">
                    Non-Striker
                  </span>
                  <span className="font-mono text-xs text-txt-primary">
                    {nonStrikerStat ? `${nonStrikerStat.runs} (${nonStrikerStat.balls})` : "0 (0)"}
                  </span>
                </div>
                <div className="flex gap-2">
                  <select
                    value={activeInnings.non_striker_player_id ?? ""}
                    onChange={(e) => handleUpdatePlayers({ nonStrikerId: e.target.value || null })}
                    className="flex-1 px-2.5 py-2 bg-surface-card border border-border rounded-lg text-xs"
                  >
                    <option value="">Select Non-Striker...</option>
                    {battingSquad.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleUpdatePlayers({ swap: true })}
                    className="px-2.5 py-2 rounded-lg border border-border text-txt-secondary hover:text-gold hover:border-gold transition-colors"
                    title="Swap Strike"
                  >
                    <ArrowLeftRight size={14} />
                  </button>
                </div>
              </div>

              {/* Current Bowler */}
              <div
                className={clsx(
                  "p-3.5 rounded-xl bg-surface-secondary/60 border space-y-2",
                  overCompletedNeedBowler ? "border-yellow-400" : "border-accent-green/40"
                )}
              >
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-accent-green">
                    Bowler
                  </span>
                  <span className="font-mono text-xs text-txt-primary">
                    {bowlerStat
                      ? `${bowlerStat.oversDisplay}-${bowlerStat.maidens}-${bowlerStat.runsConceded}-${bowlerStat.wickets}`
                      : "0.0-0-0-0"}
                  </span>
                </div>
                <select
                  value={activeInnings.current_bowler_id ?? ""}
                  onChange={(e) => handleUpdatePlayers({ bowlerId: e.target.value || null })}
                  className="w-full px-2.5 py-2 bg-surface-card border border-border rounded-lg text-xs"
                >
                  <option value="">Select Bowler...</option>
                  {bowlingSquad.map((p) => {
                    const quota = getBowlerMatchQuota(p.id, matchBalls, activeInnings, tclConfig);
                    const isCurrent = activeInnings.current_bowler_id === p.id;
                    const disabled = !isCurrent && Boolean(quota.blockedReason);
                    return (
                      <option key={p.id} value={p.id} disabled={disabled}>
                        {p.name} ({quota.oversText}
                        {quota.blockedReason ? ` — ${quota.blockedReason}` : ""})
                      </option>
                    );
                  })}
                </select>
              </div>
            </div>

            {/* This Over Strip */}
            <div className="flex items-center justify-between flex-wrap gap-3 px-4 py-3 rounded-xl bg-surface-secondary/50 border border-border">
              <div className="flex items-center gap-2.5 flex-wrap">
                <span className="text-xs font-mono uppercase text-txt-secondary">
                  Over {thisOver.overNumber + 1}:
                </span>
                {thisOver.balls.length === 0 ? (
                  <span className="text-xs text-txt-secondary">Ready for first ball</span>
                ) : (
                  thisOver.balls.map((b) => (
                    <span
                      key={b.id}
                      className={clsx(
                        "min-w-[30px] h-7 px-2 inline-flex items-center justify-center rounded-md font-mono text-xs font-bold",
                        b.is_wicket
                          ? "bg-accent-red text-white"
                          : b.is_six
                            ? "bg-purple-600 text-white"
                            : b.is_four
                              ? "bg-accent-blue text-white"
                              : b.extra_type
                                ? "bg-amber-100 text-amber-900 border border-amber-400"
                                : "bg-surface-card text-txt-primary border border-border"
                      )}
                    >
                      {formatBallBadge(b)}
                    </span>
                  ))
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setAuditInningsId(activeInnings.id)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border text-xs text-txt-secondary hover:border-gold hover:text-gold transition-colors disabled:opacity-40"
                >
                  <History size={13} /> Edit / Audit ({innBalls.length})
                </button>
                <button
                  type="button"
                  disabled={busy || innBalls.length === 0}
                  onClick={handleUndoLastBall}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border text-xs text-txt-secondary hover:border-accent-red hover:text-accent-red transition-colors disabled:opacity-40"
                >
                  <RotateCcw size={13} /> Undo Last Ball
                </button>
              </div>
            </div>

            {/* Ball-by-Ball Scoring Pad + Shot Direction Ground */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 pt-1 items-start">
              <div className="lg:col-span-7 space-y-3">
              {/* Active Modifier Banner when Wide / No-Ball / Dead Ball / Bye / Leg-Bye is toggled */}
              {extraMenu && (
                <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-amber-100 border border-amber-400 text-amber-950 text-xs font-bold">
                  <span>
                    {extraMenu === "wide"
                      ? "WIDE active — tap 0–4 runs OR tap RUN OUT / WICKET"
                      : extraMenu === "dead_ball"
                        ? "DEAD BALL active — confirm 0r dead ball OR tap RUN OUT"
                        : extraMenu === "noball" || extraMenu.startsWith("no_ball_")
                          ? "NO-BALL active — tap 0–6 bat runs OR tap RUN OUT"
                          : `${extraMenu.toUpperCase()} active — tap runs OR tap RUN OUT`}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setExtraMenu(null);
                      setPendingBall(null);
                    }}
                    className="px-2 py-0.5 rounded bg-white/80 hover:bg-white text-amber-950 text-[11px]"
                  >
                    Clear
                  </button>
                </div>
              )}

              {/* Normal Scoring (auto-combines when Wide / No-Ball / Bye / Leg-Bye is active!) */}
              <div className="grid grid-cols-4 sm:grid-cols-7 gap-2">
                {[
                  { runs: 0, label: "0", sub: "DOT", cls: "bg-surface-secondary hover:border-txt-secondary" },
                  { runs: 1, label: "1", sub: "RUN", cls: "bg-surface-secondary hover:border-gold" },
                  { runs: 2, label: "2", sub: "RUNS", cls: "bg-surface-secondary hover:border-gold" },
                  { runs: 3, label: "3", sub: "RUNS", cls: "bg-surface-secondary hover:border-gold" },
                  { runs: 4, label: "4", sub: "FOUR", cls: "bg-accent-blue/20 border-accent-blue/50 text-accent-blue hover:bg-accent-blue/30" },
                  { runs: 5, label: "5", sub: "RUNS", cls: "bg-surface-secondary hover:border-gold" },
                  { runs: 6, label: "6", sub: "SIX", cls: "bg-purple-100 border-purple-400 text-purple-800 hover:bg-purple-200" },
                ].map((btn) => {
                  const isWideActive = extraMenu === "wide";
                  const isNbActive =
                    extraMenu === "noball" ||
                    extraMenu === "no_ball_running_line" ||
                    extraMenu === "no_ball_third_bounce" ||
                    extraMenu === "no_ball_outside_pitch";
                  const isByeActive =
                    extraMenu === "bye" || extraMenu === "legbye" || extraMenu === "curtain_bye";
                  const disabledRun =
                    busy ||
                    !activeInnings.current_bowler_id ||
                    !activeInnings.striker_player_id ||
                    (isWideActive && btn.runs > 4) ||
                    (isByeActive && (btn.runs < 1 || btn.runs > 4)) ||
                    extraMenu === "dead_ball";

                  const selKey = isWideActive
                    ? `wide:${btn.runs}`
                    : isNbActive
                      ? `nb:${
                          extraMenu === "no_ball_running_line"
                            ? "running_line_violation"
                            : extraMenu === "no_ball_third_bounce"
                              ? "third_bounce"
                              : extraMenu === "no_ball_outside_pitch"
                                ? "outside_pitch_area"
                                : noBallReasonDraft
                        }:${btn.runs}`
                      : isByeActive
                        ? `${extraMenu}:${btn.runs}`
                        : `bat:${btn.runs}`;
                  const isSelected = pendingBall?.key === selKey;

                  return (
                    <button
                      key={btn.runs}
                      type="button"
                      disabled={disabledRun}
                      onClick={() => {
                        if (isWideActive) {
                          setPendingBall({
                            key: selKey,
                            label: `Wide + ${btn.runs} (${1 + btn.runs} run${1 + btn.runs === 1 ? "" : "s"})`,
                            extraType: "wide",
                            runsBat: 0,
                            runsExtras: 1 + btn.runs,
                          });
                          return;
                        }
                        if (isNbActive) {
                          const effReason: TclNoBallReason =
                            extraMenu === "no_ball_running_line"
                              ? "running_line_violation"
                              : extraMenu === "no_ball_third_bounce"
                                ? "third_bounce"
                                : extraMenu === "no_ball_outside_pitch"
                                  ? "outside_pitch_area"
                                  : noBallReasonDraft;
                          const effSpecial: TclSpecialRule | null =
                            extraMenu === "noball" ? null : (extraMenu as TclSpecialRule);
                          setPendingBall({
                            key: selKey,
                            label: `No Ball (${TCL_NO_BALL_REASONS.find((x) => x.id === effReason)?.shortLabel ?? effReason}) + ${btn.runs} (${1 + btn.runs}r)`,
                            extraType: "noball",
                            specialRule: effSpecial,
                            noBallReason: effReason,
                            runsBat: btn.runs,
                            runsExtras: 1,
                          });
                          return;
                        }
                        if (isByeActive) {
                          const isCurtain = extraMenu === "curtain_bye";
                          const effExtra: ExtraType = isCurtain
                            ? "bye"
                            : (extraMenu as "bye" | "legbye");
                          setPendingBall({
                            key: selKey,
                            label: isCurtain
                              ? `Behind Curtain – Bye +${btn.runs}`
                              : `${effExtra === "bye" ? "Bye" : "Leg Bye"} +${btn.runs}`,
                            extraType: effExtra,
                            specialRule: isCurtain ? "behind_curtain_bye" : null,
                            runsBat: 0,
                            runsExtras: btn.runs,
                          });
                          return;
                        }
                        setExtraMenu(null);
                        setPendingBall({
                          key: selKey,
                          label: `${btn.label} (${btn.sub})`,
                          runsBat: btn.runs,
                          runsExtras: 0,
                          extraType: null,
                          specialRule: null,
                          noBallReason: null,
                        });
                      }}
                      className={clsx(
                        "py-3.5 rounded-xl border flex flex-col items-center justify-center transition-all active:scale-95 disabled:opacity-35",
                        isSelected
                          ? "border-gold ring-2 ring-gold bg-gold/15 text-gold shadow-lg"
                          : clsx("border-border", btn.cls)
                      )}
                    >
                      <span className="font-mono text-2xl font-extrabold leading-none">
                        {isWideActive ? `W+${btn.runs}` : isNbActive ? `NB+${btn.runs}` : btn.label}
                      </span>
                      <span className="text-[10px] font-bold tracking-wider mt-1 opacity-80">
                        {isWideActive
                          ? `${1 + btn.runs} EXT`
                          : isNbActive
                            ? `${1 + btn.runs} RUNS`
                            : btn.sub}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Extras (Combinable Modifiers), Dead Ball, Quick Run Out & Wicket */}
              <div className="grid grid-cols-4 sm:grid-cols-8 gap-2">
                {(
                  [
                    { id: "wide" as const, label: "WIDE" },
                    { id: "noball" as const, label: "NO BALL" },
                    { id: "bye" as const, label: "BYE" },
                    { id: "legbye" as const, label: "LEG BYE" },
                    { id: "dead_ball" as const, label: "DEAD BALL" },
                    { id: "penalty" as const, label: "PENALTY" },
                  ] as const
                ).map((ext) => {
                  const isActive =
                    extraMenu === ext.id ||
                    (ext.id === "dead_ball"
                      ? pendingBall?.specialRule === "dead_ball"
                      : pendingBall?.extraType === ext.id);
                  return (
                    <button
                      key={ext.id}
                      type="button"
                      disabled={busy || !activeInnings.current_bowler_id || !activeInnings.striker_player_id}
                      onClick={() => {
                        const nextMenu = extraMenu === ext.id ? null : ext.id;
                        setExtraMenu(nextMenu);
                        if (nextMenu === "wide") {
                          setPendingBall({
                            key: "wide:0",
                            label: "Wide + 0 (1 run)",
                            extraType: "wide",
                            runsBat: 0,
                            runsExtras: 1,
                          });
                        } else if (nextMenu === "dead_ball") {
                          setPendingBall({
                            key: "tcl:dead_ball",
                            label: "Dead Ball (0 runs, not counted)",
                            extraType: null,
                            specialRule: "dead_ball",
                            runsBat: 0,
                            runsExtras: 0,
                          });
                        } else if (nextMenu === null) {
                          setPendingBall(null);
                        }
                      }}
                      className={clsx(
                        "py-2.5 px-1.5 rounded-xl border text-[11px] font-bold tracking-wider transition-colors disabled:opacity-40",
                        isActive
                          ? "border-amber-600 bg-amber-100 text-amber-950 ring-2 ring-amber-500"
                          : "border-amber-400 bg-amber-50 text-amber-900 hover:bg-amber-100"
                      )}
                    >
                      {ext.label}
                    </button>
                  );
                })}

                <button
                  type="button"
                  disabled={busy || !activeInnings.current_bowler_id || !activeInnings.striker_player_id}
                  onClick={() => {
                    const mod = resolveActiveDeliveryModifier();
                    openWicketModalForDelivery(mod.extraType, mod.specialRule, true);
                  }}
                  className="py-2.5 px-1.5 rounded-xl bg-rose-700 hover:bg-rose-600 text-white font-display text-base tracking-wider transition-colors disabled:opacity-40"
                  title="Record Run Out (combines automatically with active Wide, No-Ball, Bye or Dead Ball)"
                >
                  RUN OUT
                </button>

                <button
                  type="button"
                  disabled={busy || !activeInnings.current_bowler_id || !activeInnings.striker_player_id}
                  onClick={() => {
                    const mod = resolveActiveDeliveryModifier();
                    openWicketModalForDelivery(mod.extraType, mod.specialRule, false);
                  }}
                  className="py-2.5 px-1.5 rounded-xl bg-accent-red hover:bg-accent-red/85 text-white font-display text-base tracking-wider transition-colors disabled:opacity-40"
                >
                  WICKET
                </button>
              </div>

              {/* Special TCL Rules Panel (Section 18) */}
              <div className="p-3 rounded-xl bg-surface-secondary/70 border border-gold/30 space-y-2">
                <p className="text-[10px] font-mono font-bold uppercase tracking-wider text-gold">
                  Special TCL Scoring Rules
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  <button
                    type="button"
                    disabled={busy || !activeInnings.current_bowler_id || !activeInnings.striker_player_id}
                    onClick={() => {
                      setExtraMenu(null);
                      const runs = tclConfig.behind_curtain_bat_runs || 1;
                      setPendingBall({
                        key: "tcl:curtain_bat",
                        label: `Behind Curtain – Bat (${runs}r to batter, Strike stays)`,
                        runsBat: runs,
                        runsExtras: 0,
                        extraType: null,
                        specialRule: "behind_curtain_bat",
                        noBallReason: null,
                      });
                    }}
                    className={clsx(
                      "px-3 py-2 rounded-lg border text-left text-[11px] font-bold transition-colors disabled:opacity-40",
                      pendingBall?.key === "tcl:curtain_bat"
                        ? "border-gold bg-gold/20 text-gold ring-1 ring-gold"
                        : "border-gold/40 bg-gold/5 text-gold hover:bg-gold/15"
                    )}
                  >
                    BEHIND CURTAIN – BAT (1R)
                  </button>

                  <button
                    type="button"
                    disabled={busy || !activeInnings.current_bowler_id || !activeInnings.striker_player_id}
                    onClick={() =>
                      setExtraMenu(extraMenu === "curtain_bye" ? null : "curtain_bye")
                    }
                    className={clsx(
                      "px-3 py-2 rounded-lg border text-left text-[11px] font-bold transition-colors disabled:opacity-40",
                      extraMenu === "curtain_bye" || pendingBall?.specialRule === "behind_curtain_bye"
                        ? "border-amber-600 bg-amber-100 text-amber-950 ring-1 ring-amber-500"
                        : "border-amber-400 bg-amber-50 text-amber-900 hover:bg-amber-100"
                    )}
                  >
                    BEHIND CURTAIN – BYE
                  </button>

                  <button
                    type="button"
                    disabled={busy || !activeInnings.current_bowler_id || !activeInnings.striker_player_id}
                    onClick={() => {
                      setExtraMenu(
                        extraMenu === "no_ball_running_line" ? null : "no_ball_running_line"
                      );
                      setPendingBall({
                        key: "nb_special:running_line_violation:0",
                        label: "No-Ball – Running Line Violation (1r)",
                        extraType: "noball",
                        specialRule: "no_ball_running_line",
                        noBallReason: "running_line_violation",
                        runsBat: 0,
                        runsExtras: 1,
                      });
                    }}
                    className={clsx(
                      "px-3 py-2 rounded-lg border text-left text-[11px] font-bold transition-colors disabled:opacity-40",
                      extraMenu === "no_ball_running_line" ||
                        pendingBall?.specialRule === "no_ball_running_line"
                        ? "border-amber-600 bg-amber-100 text-amber-950 ring-1 ring-amber-500"
                        : "border-border bg-surface-card text-txt-primary hover:border-amber-500"
                    )}
                  >
                    NB – RUNNING LINE
                  </button>

                  <button
                    type="button"
                    disabled={busy || !activeInnings.current_bowler_id || !activeInnings.striker_player_id}
                    onClick={() => {
                      setExtraMenu(
                        extraMenu === "no_ball_third_bounce" ? null : "no_ball_third_bounce"
                      );
                      setPendingBall({
                        key: "nb_special:third_bounce:0",
                        label: "No-Ball – Third Bounce (1r)",
                        extraType: "noball",
                        specialRule: "no_ball_third_bounce",
                        noBallReason: "third_bounce",
                        runsBat: 0,
                        runsExtras: 1,
                      });
                    }}
                    className={clsx(
                      "px-3 py-2 rounded-lg border text-left text-[11px] font-bold transition-colors disabled:opacity-40",
                      extraMenu === "no_ball_third_bounce" ||
                        pendingBall?.specialRule === "no_ball_third_bounce"
                        ? "border-amber-600 bg-amber-100 text-amber-950 ring-1 ring-amber-500"
                        : "border-border bg-surface-card text-txt-primary hover:border-amber-500"
                    )}
                  >
                    NB – THIRD BOUNCE
                  </button>

                  <button
                    type="button"
                    disabled={busy || !activeInnings.current_bowler_id || !activeInnings.striker_player_id}
                    onClick={() => {
                      setExtraMenu(
                        extraMenu === "no_ball_outside_pitch" ? null : "no_ball_outside_pitch"
                      );
                      setPendingBall({
                        key: "nb_special:outside_pitch_area:0",
                        label: "No-Ball – Outside Pitch Area (1r)",
                        extraType: "noball",
                        specialRule: "no_ball_outside_pitch",
                        noBallReason: "outside_pitch_area",
                        runsBat: 0,
                        runsExtras: 1,
                      });
                    }}
                    className={clsx(
                      "px-3 py-2 rounded-lg border text-left text-[11px] font-bold transition-colors disabled:opacity-40",
                      extraMenu === "no_ball_outside_pitch" ||
                        pendingBall?.specialRule === "no_ball_outside_pitch"
                        ? "border-amber-600 bg-amber-100 text-amber-950 ring-1 ring-amber-500"
                        : "border-border bg-surface-card text-txt-primary hover:border-amber-500"
                    )}
                  >
                    NB – OUTSIDE PITCH
                  </button>
                </div>
              </div>

              {/* Extra Sub-Options */}
              {extraMenu && (
                <div className="p-3.5 rounded-xl bg-surface-secondary border border-yellow-500/40 space-y-2.5">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <span className="text-xs font-bold uppercase text-amber-900">
                      {extraMenu === "wide"
                        ? "Wide + Extra Runs:"
                        : extraMenu === "noball"
                          ? "No Ball Reason & Bat Runs:"
                          : extraMenu === "curtain_bye"
                            ? "Behind Curtain – Bye Completed Runs:"
                            : extraMenu === "penalty"
                              ? "Penalty Runs Awarded:"
                              : extraMenu === "no_ball_running_line"
                                ? "No-Ball (Running Line Violation) + Bat Runs:"
                                : extraMenu === "no_ball_third_bounce"
                                  ? "No-Ball (Third Bounce) + Bat Runs:"
                                  : extraMenu === "no_ball_outside_pitch"
                                    ? "No-Ball (Outside Pitch Area) + Bat Runs:"
                                    : extraMenu === "dead_ball"
                                      ? "Dead Ball (0 runs, not counted in over):"
                                      : `${extraMenu.toUpperCase()} Runs:`}
                    </span>
                    <button
                      type="button"
                      onClick={() => setExtraMenu(null)}
                      className="px-2.5 py-1 text-xs text-txt-secondary hover:text-txt-primary"
                    >
                      Close
                    </button>
                  </div>

                  {extraMenu === "noball" && (
                    <select
                      value={noBallReasonDraft}
                      onChange={(e) => setNoBallReasonDraft(e.target.value as TclNoBallReason)}
                      className="w-full px-3 py-1.5 rounded-lg bg-surface-card border border-border text-xs text-txt-primary"
                    >
                      {TCL_NO_BALL_REASONS.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.label}
                        </option>
                      ))}
                    </select>
                  )}

                  <div className="flex items-center gap-2 flex-wrap">
                    {extraMenu === "wide" &&
                      [0, 1, 2, 3, 4].map((r) => {
                        const selKey = `wide:${r}`;
                        const isSelected = pendingBall?.key === selKey;
                        return (
                          <button
                            key={r}
                            type="button"
                            onClick={() =>
                              setPendingBall({
                                key: selKey,
                                label: `Wide + ${r} (${1 + r} run${1 + r === 1 ? "" : "s"})`,
                                extraType: "wide",
                                runsBat: 0,
                                runsExtras: 1 + r,
                              })
                            }
                            className={clsx(
                              "px-3 py-1.5 rounded-lg border text-xs font-mono font-bold transition-colors",
                              isSelected
                                ? "bg-amber-100 border-amber-500 text-amber-950 ring-1 ring-amber-500"
                                : "bg-surface-card border-border hover:border-yellow-400"
                            )}
                          >
                            Wd + {r} ({1 + r}r)
                          </button>
                        );
                      })}
                    {extraMenu === "wide" && (
                      <button
                        type="button"
                        onClick={() => openWicketModalForDelivery("wide", null, true)}
                        className="px-3 py-1.5 rounded-lg bg-accent-red hover:bg-accent-red/85 text-white text-xs font-bold tracking-wide transition-colors"
                      >
                        Wd + Run Out / Stumped
                      </button>
                    )}
                    {(extraMenu === "noball" ||
                      extraMenu === "no_ball_running_line" ||
                      extraMenu === "no_ball_third_bounce" ||
                      extraMenu === "no_ball_outside_pitch") &&
                      [0, 1, 2, 3, 4, 5, 6].map((r) => {
                        const effReason: TclNoBallReason =
                          extraMenu === "no_ball_running_line"
                            ? "running_line_violation"
                            : extraMenu === "no_ball_third_bounce"
                              ? "third_bounce"
                              : extraMenu === "no_ball_outside_pitch"
                                ? "outside_pitch_area"
                                : noBallReasonDraft;
                        const effSpecial: TclSpecialRule | null =
                          extraMenu === "noball" ? null : extraMenu;
                        const selKey = `nb:${effReason}:${r}`;
                        const isSelected = pendingBall?.key === selKey;
                        return (
                          <button
                            key={r}
                            type="button"
                            onClick={() =>
                              setPendingBall({
                                key: selKey,
                                label: `No Ball (${TCL_NO_BALL_REASONS.find((x) => x.id === effReason)?.shortLabel ?? effReason}) + ${r} (${1 + r}r)`,
                                extraType: "noball",
                                specialRule: effSpecial,
                                noBallReason: effReason,
                                runsBat: r,
                                runsExtras: 1,
                              })
                            }
                            className={clsx(
                              "px-3 py-1.5 rounded-lg border text-xs font-mono font-bold transition-colors",
                              isSelected
                                ? "bg-amber-100 border-amber-500 text-amber-950 ring-1 ring-amber-500"
                                : "bg-surface-card border-border hover:border-yellow-400"
                            )}
                          >
                            Nb + {r} ({1 + r}r)
                          </button>
                        );
                      })}
                    {(extraMenu === "noball" ||
                      extraMenu === "no_ball_running_line" ||
                      extraMenu === "no_ball_third_bounce" ||
                      extraMenu === "no_ball_outside_pitch") && (
                      <button
                        type="button"
                        onClick={() => openWicketModalForDelivery("noball")}
                        className="px-3 py-1.5 rounded-lg bg-accent-red hover:bg-accent-red/85 text-white text-xs font-bold tracking-wide transition-colors"
                      >
                        Nb + Run Out
                      </button>
                    )}
                    {(extraMenu === "bye" ||
                      extraMenu === "legbye" ||
                      extraMenu === "curtain_bye") &&
                      [1, 2, 3, 4].map((r) => {
                        const isCurtain = extraMenu === "curtain_bye";
                        const effExtra: ExtraType = isCurtain ? "bye" : extraMenu;
                        const selKey = `${extraMenu}:${r}`;
                        const isSelected = pendingBall?.key === selKey;
                        return (
                          <button
                            key={r}
                            type="button"
                            onClick={() =>
                              setPendingBall({
                                key: selKey,
                                label: isCurtain
                                  ? `Behind Curtain – Bye +${r}`
                                  : `${extraMenu === "bye" ? "Bye" : "Leg Bye"} +${r}`,
                                extraType: effExtra,
                                specialRule: isCurtain ? "behind_curtain_bye" : null,
                                runsBat: 0,
                                runsExtras: r,
                              })
                            }
                            className={clsx(
                              "px-3 py-1.5 rounded-lg border text-xs font-mono font-bold transition-colors",
                              isSelected
                                ? "bg-amber-100 border-amber-500 text-amber-950 ring-1 ring-amber-500"
                                : "bg-surface-card border-border hover:border-yellow-400"
                            )}
                          >
                            +{r}
                          </button>
                        );
                      })}
                    {(extraMenu === "bye" || extraMenu === "legbye") && (
                      <button
                        type="button"
                        onClick={() =>
                          openWicketModalForDelivery(extraMenu === "bye" ? "bye" : "legbye")
                        }
                        className="px-3 py-1.5 rounded-lg bg-accent-red hover:bg-accent-red/85 text-white text-xs font-bold tracking-wide transition-colors"
                      >
                        {extraMenu === "bye" ? "Bye" : "Leg Bye"} + Run Out
                      </button>
                    )}
                    {extraMenu === "dead_ball" && (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            setPendingBall({
                              key: "tcl:dead_ball",
                              label: "Dead Ball (0 runs, not counted)",
                              extraType: null,
                              specialRule: "dead_ball",
                              runsBat: 0,
                              runsExtras: 0,
                            })
                          }
                          className={clsx(
                            "px-3 py-1.5 rounded-lg border text-xs font-mono font-bold transition-colors",
                            pendingBall?.key === "tcl:dead_ball"
                              ? "bg-amber-100 border-amber-500 text-amber-950 ring-1 ring-amber-500"
                              : "bg-surface-card border-border hover:border-yellow-400"
                          )}
                        >
                          Dead Ball (0r)
                        </button>
                        <button
                          type="button"
                          onClick={() => openWicketModalForDelivery(null, "dead_ball", true)}
                          className="px-3 py-1.5 rounded-lg bg-accent-red hover:bg-accent-red/85 text-white text-xs font-bold tracking-wide transition-colors"
                        >
                          Dead Ball + Run Out
                        </button>
                      </>
                    )}
                    {extraMenu === "penalty" &&
                      [1, 2, 5].map((r) => {
                        const selKey = `penalty:${r}`;
                        const isSelected = pendingBall?.key === selKey;
                        return (
                          <button
                            key={r}
                            type="button"
                            onClick={() =>
                              setPendingBall({
                                key: selKey,
                                label: `Penalty Runs +${r}`,
                                extraType: "penalty",
                                specialRule: "penalty_runs",
                                runsBat: 0,
                                runsExtras: r,
                              })
                            }
                            className={clsx(
                              "px-3 py-1.5 rounded-lg border text-xs font-mono font-bold transition-colors",
                              isSelected
                                ? "bg-amber-100 border-amber-500 text-amber-950 ring-1 ring-amber-500"
                                : "bg-surface-card border-border hover:border-yellow-400"
                            )}
                          >
                            Penalty +{r}
                          </button>
                        );
                      })}
                  </div>
                </div>
              )}

              {/* Live Commentary Input + Explicit Confirmation Bar */}
              <div className="space-y-2.5">
                {pendingBall && (
                  <div>
                    <label className="block text-[11px] font-mono uppercase tracking-wider text-txt-secondary mb-1">
                      Live Commentary (auto-generated from shot direction — editable)
                    </label>
                    <input
                      type="text"
                      value={commentaryDraft}
                      onChange={(e) => {
                        setCommentaryEdited(true);
                        setCommentaryDraft(e.target.value);
                      }}
                      placeholder="Enter or edit live ball commentary..."
                      className="w-full px-3 py-2 bg-surface-secondary border border-border rounded-lg text-xs text-txt-primary focus:outline-none focus:border-gold"
                    />
                  </div>
                )}

                <div
                  className={clsx(
                    "p-4 rounded-xl border flex items-center justify-between flex-wrap gap-3 transition-all",
                    pendingBall
                      ? "bg-accent-green/10 border-accent-green/50"
                      : "bg-surface-secondary/40 border-border/70"
                  )}
                >
                  {pendingBall ? (
                    <>
                      <div className="space-y-0.5">
                        <p className="text-[11px] font-mono uppercase tracking-wider text-accent-green">
                          Selected Score — Ready to Confirm
                        </p>
                        <p className="text-base font-bold text-txt-primary">
                          {pendingBall.label}
                          {selectedShot ? (
                            <span className="ml-2 px-2 py-0.5 rounded-full text-xs bg-gold/20 text-gold font-semibold">
                              {selectedShot.zone}
                            </span>
                          ) : null}
                          <span className="text-xs font-normal text-txt-secondary ml-2">
                            ({strikerStat?.name ?? "Striker"} vs {bowlerStat?.name ?? "Bowler"})
                          </span>
                        </p>
                        {(() => {
                          const preview = evaluateDeliveryOutcome({
                            config: tclConfig,
                            runsBat: pendingBall.runsBat,
                            runsExtras: pendingBall.runsExtras,
                            extraType: pendingBall.extraType,
                            specialRule: pendingBall.specialRule,
                            noBallReason: pendingBall.noBallReason,
                            isFreeHit: Boolean(activeInnings.is_free_hit),
                            legalBallsSoFar: activeInnings.legal_balls,
                            oversLimit: selectedMatch.overs_limit,
                          });
                          return (
                            <p className="text-[11px] font-mono text-txt-secondary flex flex-wrap gap-2">
                              <span>{preview.isLegalDelivery ? "Legal Ball" : "Extra Ball (Not Legal)"}</span>
                              <span>• {preview.strikeRotates ? "Ends Change" : "Strike Stays"}</span>
                              {preview.nextIsFreeHit && (
                                <span className="text-amber-700 font-bold">• Next Ball FREE HIT</span>
                              )}
                            </p>
                          );
                        })()}
                      </div>
                      <div className="flex items-center gap-2.5">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            setPendingBall(null);
                            setSelectedShot(null);
                            setCommentaryDraft("");
                            setCommentaryEdited(false);
                          }}
                          className="px-4 py-2.5 rounded-xl border border-border text-xs font-medium text-txt-secondary hover:text-txt-primary transition-colors"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            handleRecordBall({
                              runsBat: pendingBall.runsBat ?? 0,
                              runsExtras: pendingBall.runsExtras ?? 0,
                              extraType: pendingBall.extraType ?? null,
                              specialRule: pendingBall.specialRule ?? null,
                              noBallReason: pendingBall.noBallReason ?? null,
                              commentary: commentaryDraft.trim() || null,
                              shotX: selectedShot?.x ?? null,
                              shotY: selectedShot?.y ?? null,
                              shotZone: selectedShot?.zone ?? null,
                            })
                          }
                          className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-accent-green hover:bg-accent-green/85 text-white font-display text-lg tracking-wider shadow-lg transition-colors disabled:opacity-50"
                        >
                          <CheckCircle2 size={18} />
                          {busy ? "UPDATING..." : "CONFIRM SCORE"}
                        </button>
                      </div>
                    </>
                  ) : (
                    <p className="text-xs text-txt-secondary">
                      Select any run (`0–6`) or extra, tap the ground for shot direction, then press{" "}
                      <strong className="text-txt-primary">CONFIRM SCORE</strong> to update broadcast overlays and all live scorecards.
                    </p>
                  )}
                </div>
              </div>
              </div>

              {/* Ground Shot Direction Picker */}
              <div className="lg:col-span-5 rounded-xl bg-surface-secondary/50 border border-border p-4 flex flex-col items-center gap-2.5">
                <div className="w-full flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-gold">
                    Shot Direction Ground
                  </span>
                  <div className="inline-flex rounded-lg border border-border overflow-hidden text-[11px]">
                    <button
                      type="button"
                      onClick={() => {
                        const next = false;
                        setLeftHanded(next);
                        if (selectedShot) {
                          setSelectedShot({
                            ...selectedShot,
                            zone: classifyCricketShotZone(selectedShot.x, selectedShot.y, next),
                          });
                        }
                      }}
                      className={clsx(
                        "px-2.5 py-1 font-semibold transition-colors",
                        !leftHanded
                          ? "bg-gold text-surface-primary"
                          : "bg-surface-card text-txt-secondary hover:text-txt-primary"
                      )}
                    >
                      RHB
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const next = true;
                        setLeftHanded(next);
                        if (selectedShot) {
                          setSelectedShot({
                            ...selectedShot,
                            zone: classifyCricketShotZone(selectedShot.x, selectedShot.y, next),
                          });
                        }
                      }}
                      className={clsx(
                        "px-2.5 py-1 font-semibold transition-colors",
                        leftHanded
                          ? "bg-gold text-surface-primary"
                          : "bg-surface-card text-txt-secondary hover:text-txt-primary"
                      )}
                    >
                      LHB
                    </button>
                  </div>
                </div>

                <WagonWheelGround
                  interactive
                  selectedShot={selectedShot}
                  onSelectShot={setSelectedShot}
                  leftHanded={leftHanded}
                  sizeClassName="w-full max-w-[260px]"
                />
              </div>
            </div>

            {/* Innings / Match Completion Controls */}
            <div className="pt-3 border-t border-border flex items-center justify-between flex-wrap gap-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setQuickPlayerTeamId(activeInnings.batting_team_id)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-border text-xs text-txt-secondary hover:text-gold"
                >
                  <UserPlus size={12} /> + Add Batting Player
                </button>
                <button
                  type="button"
                  onClick={() => setQuickPlayerTeamId(activeInnings.bowling_team_id)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-border text-xs text-txt-secondary hover:text-gold"
                >
                  <UserPlus size={12} /> + Add Bowling Player
                </button>
              </div>
              <div className="flex items-center gap-2.5">
                {activeInnings.innings_number === 1 && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleEndInnings}
                    className="px-4 py-2 rounded-lg border border-gold/50 text-gold hover:bg-gold/10 text-xs font-semibold transition-colors"
                  >
                    End 1st Innings &amp; Start Chase
                  </button>
                )}
                <button
                  type="button"
                  disabled={busy}
                  onClick={openFinishModal}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-accent-green hover:bg-accent-green/85 text-white text-xs font-semibold transition-colors"
                >
                  <CheckCircle2 size={14} /> Finish Match &amp; Save Result
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Full Live Scorecard */}
      {selectedMatch && (
        <div className="bg-surface-card border border-border rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <h3 className="font-display text-xl tracking-wider text-gold">
              LIVE SCORECARD PREVIEW
            </h3>
            <div className="flex items-center gap-2 flex-wrap">
              {inn1 && (
                <button
                  type="button"
                  onClick={() => setAuditInningsId(inn1.id)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border text-xs font-semibold text-txt-secondary hover:border-gold hover:text-gold transition-colors"
                >
                  <History size={13} /> Edit 1st Innings Balls
                </button>
              )}
              {inn2 && (
                <button
                  type="button"
                  onClick={() => setAuditInningsId(inn2.id)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border text-xs font-semibold text-txt-secondary hover:border-gold hover:text-gold transition-colors"
                >
                  <History size={13} /> Edit 2nd Innings Balls
                </button>
              )}
              {selectedMatch.status === "completed" && (
                <button
                  type="button"
                  onClick={openFinishModal}
                  className="text-xs text-txt-secondary hover:text-gold underline ml-1"
                >
                  Edit Match Result / MOM
                </button>
              )}
            </div>
          </div>
          <MatchScorecardView
            match={selectedMatch}
            innings={innings}
            balls={balls}
            teams={teams}
            players={players}
          />
        </div>
      )}

      {/* Wicket Modal */}
      {wicketModalOpen && activeInnings && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <div className="w-full max-w-md bg-surface-card border border-border rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-2xl tracking-wider text-accent-red">
                RECORD WICKET
              </h3>
              <button
                type="button"
                onClick={() => setWicketModalOpen(false)}
                className="text-txt-secondary hover:text-txt-primary"
              >
                <X size={18} />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs text-txt-secondary mb-1">
                  Delivery Type (Combine Wide / No-Ball / Dead Ball with Run Out)
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { extra: null, special: null, label: "Normal Ball" },
                      { extra: "wide" as const, special: null, label: "Wide (+1r)" },
                      { extra: "noball" as const, special: null, label: "No-Ball (+1r)" },
                      { extra: "bye" as const, special: null, label: "Bye" },
                      { extra: "legbye" as const, special: null, label: "Leg Bye" },
                      { extra: null, special: "dead_ball" as const, label: "Dead Ball (0r)" },
                    ] as const
                  ).map((opt) => {
                    const active =
                      opt.special === "dead_ball"
                        ? wicketSpecialRule === "dead_ball"
                        : wicketSpecialRule !== "dead_ball" && wicketExtraType === opt.extra;
                    return (
                      <button
                        key={opt.special ?? opt.extra ?? "normal"}
                        type="button"
                        onClick={() => {
                          const nextExtra = opt.extra;
                          const nextSpecial = opt.special;
                          setWicketExtraType(nextExtra);
                          setWicketSpecialRule(nextSpecial);
                          if (nextExtra === "wide") {
                            setWicketExtraRuns(0);
                          } else if (nextExtra === "bye" || nextExtra === "legbye") {
                            setWicketExtraRuns(1);
                          } else {
                            setWicketExtraRuns(0);
                          }
                          const nextPerm = getPermittedDismissals({
                            extraType: nextExtra,
                            specialRule: nextSpecial,
                            isFreeHit: Boolean(activeInnings.is_free_hit),
                          });
                          if (!nextPerm.allowed.includes(wicketType)) {
                            setWicketType(
                              nextPerm.allowed.includes("run_out")
                                ? "run_out"
                                : nextPerm.allowed[0] ?? "run_out"
                            );
                          } else if ((nextExtra || nextSpecial) && wicketType === "bowled") {
                            setWicketType("run_out");
                          }
                        }}
                        className={clsx(
                          "px-2 py-1.5 rounded-lg border text-[11px] font-bold transition-colors",
                          active
                            ? "bg-amber-100 border-amber-500 text-amber-950 ring-1 ring-amber-500"
                            : "bg-surface-secondary border-border text-txt-secondary hover:text-txt-primary"
                        )}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {(() => {
                const perm = getPermittedDismissals({
                  extraType: wicketExtraType,
                  specialRule: wicketSpecialRule,
                  isFreeHit: Boolean(activeInnings.is_free_hit),
                });
                return (
                  <div>
                    <label className="block text-xs text-txt-secondary mb-1">
                      Dismissal Type (LBW Disabled in TCL)
                    </label>
                    {perm.blockedReason && (
                      <p className="text-[11px] text-amber-800 mb-1.5 font-mono font-semibold">
                        {perm.blockedReason}
                      </p>
                    )}
                    <select
                      value={wicketType}
                      onChange={(e) => setWicketType(e.target.value as WicketType)}
                      className="w-full px-3 py-2 bg-surface-secondary border border-border rounded-lg text-sm"
                    >
                      {TCL_WICKET_TYPES.map((w) => {
                        const allowed = perm.allowed.includes(w.id);
                        return (
                          <option key={w.id} value={w.id} disabled={!allowed}>
                            {w.label}
                            {!allowed
                              ? wicketSpecialRule === "dead_ball"
                                ? " (Not on Dead Ball)"
                                : wicketExtraType
                                  ? ` (Not on ${wicketExtraType === "wide" ? "Wide" : "No-Ball"})`
                                  : " (Blocked on Free Hit)"
                              : ""}
                          </option>
                        );
                      })}
                    </select>
                  </div>
                );
              })()}

              <div>
                <label className="block text-xs text-txt-secondary mb-1">Dismissed Batter</label>
                <select
                  value={dismissedId}
                  onChange={(e) => setDismissedId(e.target.value)}
                  className="w-full px-3 py-2 bg-surface-secondary border border-border rounded-lg text-sm"
                >
                  {activeInnings.striker_player_id && (
                    <option value={activeInnings.striker_player_id}>
                      Striker: {players.find((p) => p.id === activeInnings.striker_player_id)?.name}
                    </option>
                  )}
                  {activeInnings.non_striker_player_id && (
                    <option value={activeInnings.non_striker_player_id}>
                      Non-Striker: {players.find((p) => p.id === activeInnings.non_striker_player_id)?.name}
                    </option>
                  )}
                </select>
              </div>

              {(wicketType === "caught" || wicketType === "run_out" || wicketType === "stumped") && (
                <div>
                  <label className="block text-xs text-txt-secondary mb-1">Fielder (Optional)</label>
                  <select
                    value={fielderId}
                    onChange={(e) => setFielderId(e.target.value)}
                    className="w-full px-3 py-2 bg-surface-secondary border border-border rounded-lg text-sm"
                  >
                    <option value="">None / Skip</option>
                    {bowlingSquad.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {wicketExtraType === "wide" && (
                <div>
                  <label className="block text-xs text-txt-secondary mb-1">
                    Completed Runs Running on Wide (1 Wide Penalty + Runs)
                  </label>
                  <select
                    value={wicketExtraRuns}
                    onChange={(e) => setWicketExtraRuns(Number(e.target.value))}
                    className="w-full px-3 py-2 bg-surface-secondary border border-border rounded-lg text-sm"
                  >
                    {[0, 1, 2, 3].map((r) => (
                      <option key={r} value={r}>
                        Wide + {r} completed run{r === 1 ? "" : "s"} ({1 + r} extra{1 + r === 1 ? "" : "s"} total)
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {(wicketExtraType === "bye" || wicketExtraType === "legbye") && (
                <div>
                  <label className="block text-xs text-txt-secondary mb-1">
                    Completed {wicketExtraType === "bye" ? "Bye" : "Leg Bye"} Runs Before Run Out
                  </label>
                  <select
                    value={Math.max(1, wicketExtraRuns)}
                    onChange={(e) => setWicketExtraRuns(Number(e.target.value))}
                    className="w-full px-3 py-2 bg-surface-secondary border border-border rounded-lg text-sm"
                  >
                    {[1, 2, 3].map((r) => (
                      <option key={r} value={r}>
                        {r} {wicketExtraType === "bye" ? "bye" : "leg bye"} run{r === 1 ? "" : "s"}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {wicketType === "run_out" &&
                wicketSpecialRule !== "dead_ball" &&
                (wicketExtraType === null || wicketExtraType === "noball") && (
                  <div>
                    <label className="block text-xs text-txt-secondary mb-1">
                      Completed Runs Before Run Out
                    </label>
                    <select
                      value={wicketRunsBat}
                      onChange={(e) => setWicketRunsBat(Number(e.target.value))}
                      className="w-full px-3 py-2 bg-surface-secondary border border-border rounded-lg text-sm"
                    >
                      {[0, 1, 2, 3].map((r) => (
                        <option key={r} value={r}>
                          {r} run{r === 1 ? "" : "s"}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

              <div>
                <label className="block text-xs text-txt-secondary mb-1">
                  Next Incoming Batter (leave blank if All Out)
                </label>
                <select
                  value={nextBatsmanId}
                  onChange={(e) => setNextBatsmanId(e.target.value)}
                  className="w-full px-3 py-2 bg-surface-secondary border border-border rounded-lg text-sm"
                >
                  <option value="">None / End of Innings</option>
                  {availableNextBatters.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.role})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex gap-3 pt-2">
              <button
                type="button"
                onClick={() => setWicketModalOpen(false)}
                className="flex-1 py-2.5 rounded-lg border border-border text-sm text-txt-secondary"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  const wicketBatter =
                    players.find((p) => p.id === (dismissedId || activeInnings.striker_player_id))
                      ?.name ?? "Batter";
                  const wicketBowler =
                    players.find((p) => p.id === activeInnings.current_bowler_id)?.name ??
                    "Bowler";
                  const effRunsBat =
                    wicketSpecialRule === "dead_ball" ||
                    wicketExtraType === "wide" ||
                    wicketExtraType === "bye" ||
                    wicketExtraType === "legbye"
                      ? 0
                      : wicketType === "run_out"
                        ? wicketRunsBat
                        : 0;
                  const effRunsExtras =
                    wicketSpecialRule === "dead_ball"
                      ? 0
                      : wicketExtraType === "wide"
                        ? 1 + wicketExtraRuns
                        : wicketExtraType === "noball"
                          ? 1
                          : wicketExtraType === "bye" || wicketExtraType === "legbye"
                            ? Math.max(1, wicketExtraRuns)
                            : 0;
                  const autoComm = buildAutoCommentary({
                    batterName: wicketBatter,
                    bowlerName: wicketBowler,
                    runsBat: effRunsBat,
                    runsExtras: effRunsExtras,
                    extraType: wicketSpecialRule === "dead_ball" ? null : wicketExtraType,
                    specialRule: wicketSpecialRule,
                    isWicket: true,
                    wicketType,
                    shotZone: selectedShot?.zone ?? null,
                  });
                  setWicketModalOpen(false);
                  await handleRecordBall({
                    runsBat: effRunsBat,
                    runsExtras: effRunsExtras,
                    extraType: wicketSpecialRule === "dead_ball" ? null : wicketExtraType,
                    specialRule: wicketSpecialRule,
                    isWicket: true,
                    wicketType,
                    dismissedId: dismissedId || activeInnings.striker_player_id,
                    fielderId: fielderId || null,
                    nextBatsmanId: nextBatsmanId || null,
                    commentary: autoComm,
                    shotX: selectedShot?.x ?? null,
                    shotY: selectedShot?.y ?? null,
                    shotZone: selectedShot?.zone ?? null,
                  });
                }}
                className="flex-1 py-2.5 rounded-lg bg-accent-red hover:bg-accent-red/85 text-white font-display tracking-wider"
              >
                CONFIRM WICKET
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delivery Audit & Correction Modal */}
      {auditInningsId && (
        <BallAuditModal
          token={token}
          inningsId={auditInningsId}
          balls={balls
            .filter((b) => b.innings_id === auditInningsId)
            .sort((a, b) => a.sequence_number - b.sequence_number)}
          players={players}
          onClose={() => setAuditInningsId(null)}
          onRefresh={async () => {
            notifyLiveMatchSync("ball_edited");
            await onRefresh();
          }}
        />
      )}

      {/* Quick Add Player Modal */}
      {quickPlayerTeamId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <form
            onSubmit={handleQuickAddPlayer}
            className="w-full max-w-sm bg-surface-card border border-border rounded-2xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-xl tracking-wider text-gold">
                ADD SQUAD PLAYER
              </h3>
              <button
                type="button"
                onClick={() => setQuickPlayerTeamId(null)}
                className="text-txt-secondary hover:text-txt-primary"
              >
                <X size={16} />
              </button>
            </div>
            <p className="text-xs text-txt-secondary">
              Team: {teamMap.get(quickPlayerTeamId)?.name}
            </p>
            <div>
              <label className="block text-xs text-txt-secondary mb-1">Player Name *</label>
              <input
                required
                value={quickPlayerName}
                onChange={(e) => setQuickPlayerName(e.target.value)}
                placeholder="Enter full name"
                className="w-full px-3 py-2 bg-surface-secondary border border-border rounded-lg text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-txt-secondary mb-1">Role</label>
              <select
                value={quickPlayerRole}
                onChange={(e) => setQuickPlayerRole(e.target.value)}
                className="w-full px-3 py-2 bg-surface-secondary border border-border rounded-lg text-sm"
              >
                <option value="Batsman">Batsman</option>
                <option value="Bowler">Bowler</option>
                <option value="All-rounder">All-rounder</option>
                <option value="Wicket-keeper">Wicket-keeper</option>
              </select>
            </div>
            <button
              type="submit"
              disabled={busy || !quickPlayerName.trim()}
              className="w-full py-2.5 rounded-lg bg-gold hover:bg-gold-dim text-surface-primary font-display tracking-wider"
            >
              ADD PLAYER
            </button>
          </form>
        </div>
      )}

      {/* Finish Match Modal */}
      {finishModalOpen && selectedMatch && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <form
            onSubmit={handleCompleteMatch}
            className="w-full max-w-md bg-surface-card border border-border rounded-2xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-2xl tracking-wider text-accent-green flex items-center gap-2">
                <Trophy size={20} /> FINISH MATCH
              </h3>
              <button
                type="button"
                onClick={() => setFinishModalOpen(false)}
                className="text-txt-secondary hover:text-txt-primary"
              >
                <X size={18} />
              </button>
            </div>

            <div>
              <label className="block text-xs text-txt-secondary mb-1">Winning Team</label>
              <select
                value={winnerTeamId}
                onChange={(e) => setWinnerTeamId(e.target.value)}
                className="w-full px-3 py-2 bg-surface-secondary border border-border rounded-lg text-sm"
              >
                <option value="">Match Tied / No Result</option>
                <option value={selectedMatch.team_a_id}>
                  {teamMap.get(selectedMatch.team_a_id)?.name}
                </option>
                <option value={selectedMatch.team_b_id}>
                  {teamMap.get(selectedMatch.team_b_id)?.name}
                </option>
              </select>
            </div>

            <div>
              <label className="block text-xs text-txt-secondary mb-1">Result Summary *</label>
              <input
                required
                value={resultSummary}
                onChange={(e) => setResultSummary(e.target.value)}
                placeholder="e.g. Raj Royals won by 14 runs"
                className="w-full px-3 py-2 bg-surface-secondary border border-border rounded-lg text-sm"
              />
            </div>

            <div>
              <label className="block text-xs text-txt-secondary mb-1">
                Man of the Match (Optional)
              </label>
              <select
                value={motmPlayerId}
                onChange={(e) => setMotmPlayerId(e.target.value)}
                className="w-full px-3 py-2 bg-surface-secondary border border-border rounded-lg text-sm"
              >
                <option value="">None</option>
                {[
                  ...playersForTeam(selectedMatch.team_a_id),
                  ...playersForTeam(selectedMatch.team_b_id),
                ].map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({teamMap.get(p.sold_to ?? "")?.name ?? "TCL"})
                  </option>
                ))}
              </select>
            </div>

            <div className="flex gap-3 pt-2">
              <button
                type="button"
                onClick={() => setFinishModalOpen(false)}
                className="flex-1 py-2.5 rounded-lg border border-border text-sm text-txt-secondary"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="flex-1 py-2.5 rounded-lg bg-accent-green hover:bg-accent-green/85 text-white font-display tracking-wider"
              >
                SAVE RESULT
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

// ─── Fixtures & Schedule Manager Tab ────────────────────────────────────────
function FixturesManagerTab({
  token,
  matches,
  teams,
  defaultOvers,
  onScoreMatch,
  onRefresh,
}: {
  token: string;
  matches: CricketMatch[];
  teams: Team[];
  defaultOvers: number;
  onScoreMatch: (matchId: string) => void;
  onRefresh: () => Promise<void>;
}) {
  const teamMap = useMemo(() => new Map(teams.map((t) => [t.id, t])), [teams]);
  const nextMatchNumber = useMemo(
    () => matches.reduce((max, m) => Math.max(max, m.match_number), 0) + 1,
    [matches]
  );

  const [editId, setEditId] = useState<string | null>(null);
  const [matchNumber, setMatchNumber] = useState(nextMatchNumber);
  const [title, setTitle] = useState("League Match");
  const [stage, setStage] = useState("Group Stage");
  const [venue, setVenue] = useState("TCL Ground, Alirajpur");
  const [oversLimit, setOversLimit] = useState(defaultOvers || 6);
  const [scheduledAt, setScheduledAt] = useState("");
  const [teamAId, setTeamAId] = useState("");
  const [teamBId, setTeamBId] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!editId) {
      setMatchNumber(nextMatchNumber);
      if (!teamAId && teams[0]) setTeamAId(teams[0].id);
      if (!teamBId && teams[1]) setTeamBId(teams[1].id);
    }
  }, [editId, nextMatchNumber, teams, teamAId, teamBId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!teamAId || !teamBId || teamAId === teamBId || saving) {
      toast.error("Please select two different teams");
      return;
    }
    setSaving(true);
    try {
      const { data, error } = await supabase.rpc("scoring_upsert_fixture", {
        p_token: token,
        p_match_id: editId,
        p_match_number: matchNumber,
        p_title: title.trim() || `Match ${matchNumber}`,
        p_stage: stage,
        p_venue: venue.trim() || "TCL Ground, Alirajpur",
        p_scheduled_at: scheduledAt ? new Date(scheduledAt).toISOString() : null,
        p_overs_limit: oversLimit,
        p_team_a_id: teamAId,
        p_team_b_id: teamBId,
      });
      if (error || data?.error) {
        toast.error(data?.error || error?.message || "Failed to save fixture");
        return;
      }
      toast.success(editId ? "Fixture updated" : "Match fixture created!");
      setEditId(null);
      setTitle("League Match");
      setScheduledAt("");
      await onRefresh();
    } finally {
      setSaving(false);
    }
  };

  const handleGenerateRoundRobin = async () => {
    if (teams.length < 2 || saving) return;
    const totalPairs = (teams.length * (teams.length - 1)) / 2;
    if (
      !confirm(
        `Generate ${totalPairs} single round-robin fixtures across all ${teams.length} teams (${oversLimit} overs each)?`
      )
    ) {
      return;
    }

    setSaving(true);
    try {
      let num = nextMatchNumber;
      let created = 0;
      for (let i = 0; i < teams.length; i++) {
        for (let j = i + 1; j < teams.length; j++) {
          const { data, error } = await supabase.rpc("scoring_upsert_fixture", {
            p_token: token,
            p_match_id: null,
            p_match_number: num,
            p_title: `Match ${num}`,
            p_stage: "Group Stage",
            p_venue: venue.trim() || "TCL Ground, Alirajpur",
            p_scheduled_at: null,
            p_overs_limit: oversLimit,
            p_team_a_id: teams[i].id,
            p_team_b_id: teams[j].id,
          });
          if (!error && data?.success) {
            num += 1;
            created += 1;
          }
        }
      }
      toast.success(`Generated ${created} league fixtures!`);
      await onRefresh();
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (m: CricketMatch) => {
    if (!confirm(`Delete Match #${m.match_number} (${m.title})?`)) return;
    const { data, error } = await supabase.rpc("scoring_delete_fixture", {
      p_token: token,
      p_match_id: m.id,
    });
    if (error || data?.error) {
      toast.error(data?.error || error?.message || "Failed to delete fixture");
      return;
    }
    toast.success("Fixture deleted");
    await onRefresh();
  };

  const startEdit = (m: CricketMatch) => {
    setEditId(m.id);
    setMatchNumber(m.match_number);
    setTitle(m.title);
    setStage(m.stage);
    setVenue(m.venue);
    setOversLimit(m.overs_limit);
    setTeamAId(m.team_a_id);
    setTeamBId(m.team_b_id);
    setScheduledAt(m.scheduled_at ? new Date(m.scheduled_at).toISOString().slice(0, 16) : "");
  };

  return (
    <div className="space-y-6">
      <form
        onSubmit={handleSubmit}
        className="bg-surface-card border border-border rounded-2xl p-6 space-y-4"
      >
        <div className="flex items-center justify-between flex-wrap gap-3">
          <h2 className="font-display text-2xl tracking-wider text-gold">
            {editId ? `EDIT MATCH #${matchNumber}` : "CREATE MATCH FIXTURE"}
          </h2>
          <button
            type="button"
            disabled={saving || teams.length < 2}
            onClick={handleGenerateRoundRobin}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-gold/50 text-gold hover:bg-gold/10 text-xs font-semibold transition-colors disabled:opacity-50"
          >
            <Sparkles size={13} /> Auto-Generate Round-Robin Schedule
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div>
            <label className="block text-xs text-txt-secondary mb-1">Match #</label>
            <input
              type="number"
              min={1}
              value={matchNumber}
              onChange={(e) => setMatchNumber(Number(e.target.value))}
              className="w-full px-3 py-2 bg-surface-secondary border border-border rounded-lg text-sm font-mono"
            />
          </div>
          <div>
            <label className="block text-xs text-txt-secondary mb-1">Title</label>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Match 1 / Semi-Final"
              className="w-full px-3 py-2 bg-surface-secondary border border-border rounded-lg text-sm"
            />
          </div>
          <div>
            <label className="block text-xs text-txt-secondary mb-1">Stage</label>
            <select
              value={stage}
              onChange={(e) => setStage(e.target.value)}
              className="w-full px-3 py-2 bg-surface-secondary border border-border rounded-lg text-sm"
            >
              {STAGES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs text-txt-secondary mb-1">Overs</label>
            <input
              type="number"
              min={1}
              max={50}
              value={oversLimit}
              onChange={(e) => setOversLimit(Number(e.target.value))}
              className="w-full px-3 py-2 bg-surface-secondary border border-border rounded-lg text-sm font-mono"
            />
          </div>
          <div>
            <label className="block text-xs text-txt-secondary mb-1">Team A *</label>
            <select
              value={teamAId}
              onChange={(e) => setTeamAId(e.target.value)}
              className="w-full px-3 py-2 bg-surface-secondary border border-border rounded-lg text-sm"
            >
              {teams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs text-txt-secondary mb-1">Team B *</label>
            <select
              value={teamBId}
              onChange={(e) => setTeamBId(e.target.value)}
              className="w-full px-3 py-2 bg-surface-secondary border border-border rounded-lg text-sm"
            >
              {teams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs text-txt-secondary mb-1">Venue</label>
            <input
              value={venue}
              onChange={(e) => setVenue(e.target.value)}
              className="w-full px-3 py-2 bg-surface-secondary border border-border rounded-lg text-sm"
            />
          </div>
          <div>
            <label className="block text-xs text-txt-secondary mb-1">Date &amp; Time</label>
            <input
              type="datetime-local"
              value={scheduledAt}
              onChange={(e) => setScheduledAt(e.target.value)}
              className="w-full px-3 py-2 bg-surface-secondary border border-border rounded-lg text-sm"
            />
          </div>
        </div>

        <div className="flex gap-2.5">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-gold hover:bg-gold-dim text-surface-primary font-display tracking-wider"
          >
            <Plus size={15} /> {saving ? "SAVING..." : editId ? "UPDATE FIXTURE" : "ADD FIXTURE"}
          </button>
          {editId && (
            <button
              type="button"
              onClick={() => setEditId(null)}
              className="px-4 py-2.5 rounded-lg border border-border text-sm text-txt-secondary"
            >
              Cancel Edit
            </button>
          )}
        </div>
      </form>

      {/* Existing Fixtures */}
      <div className="space-y-3">
        {matches.map((m) => {
          const teamA = teamMap.get(m.team_a_id);
          const teamB = teamMap.get(m.team_b_id);
          return (
            <div
              key={m.id}
              className="bg-surface-card border border-border rounded-xl p-4 flex items-center justify-between gap-4 flex-wrap"
            >
              <div className="flex items-center gap-4 min-w-0">
                <span className="font-mono text-xs px-2.5 py-1 rounded-lg bg-surface-secondary border border-border text-gold shrink-0">
                  #{m.match_number}
                </span>
                <div className="min-w-0">
                  <div className="flex items-center gap-2.5 flex-wrap font-medium">
                    <span className="flex items-center gap-1.5">
                      {teamA && (
                        <TeamLogo
                          src={teamA.logo_url}
                          name={teamA.name}
                          color={teamA.primary_color}
                          size="sm"
                        />
                      )}
                      {teamA?.name ?? "Team A"}
                    </span>
                    <span className="text-xs text-txt-secondary">vs</span>
                    <span className="flex items-center gap-1.5">
                      {teamB && (
                        <TeamLogo
                          src={teamB.logo_url}
                          name={teamB.name}
                          color={teamB.primary_color}
                          size="sm"
                        />
                      )}
                      {teamB?.name ?? "Team B"}
                    </span>
                  </div>
                  <p className="text-xs text-txt-secondary mt-1">
                    {m.title} · {m.stage} · {m.overs_limit} ov · {m.venue}
                    {m.result_summary ? ` · ${m.result_summary}` : ""}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold uppercase bg-surface-secondary text-txt-secondary">
                  {m.status}
                </span>
                <button
                  type="button"
                  onClick={() => onScoreMatch(m.id)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-gold hover:bg-gold-dim text-surface-primary text-xs font-semibold"
                >
                  <Play size={12} /> Score Match
                </button>
                {m.status !== "scheduled" && (
                  <button
                    type="button"
                    onClick={async () => {
                      if (
                        !confirm(
                          `Clear ALL scores, innings, and balls for Match #${m.match_number}?`
                        )
                      ) {
                        return;
                      }
                      const { data, error } = await supabase.rpc("scoring_reset_match", {
                        p_token: token,
                        p_match_id: m.id,
                      });
                      if (error || data?.error) {
                        toast.error(data?.error || error?.message || "Failed to clear match");
                        return;
                      }
                      toast.success(`Match #${m.match_number} cleared!`);
                      await onRefresh();
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-accent-red/40 text-accent-red hover:bg-accent-red/10 text-xs font-semibold"
                    title="Clear test match score"
                  >
                    <RotateCcw size={12} /> Clear
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => startEdit(m)}
                  className="p-2 text-txt-secondary hover:text-gold"
                  title="Edit fixture"
                >
                  <Pencil size={14} />
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(m)}
                  className="p-2 text-txt-secondary hover:text-accent-red"
                  title="Delete fixture"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ─── Scorer Settings Tab ────────────────────────────────────────────────────
function ScorerSettingsTab({
  token,
  tclConfig,
  onUpdateTclConfig,
}: {
  token: string;
  tclConfig: TclRuleConfig;
  onUpdateTclConfig: (next: TclRuleConfig) => void;
}) {
  const [newPass, setNewPass] = useState("");
  const [saving, setSaving] = useState(false);

  const handleSavePasscode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPass.trim().length < 4 || saving) {
      toast.error("Scorer passcode must be at least 4 characters");
      return;
    }
    setSaving(true);
    try {
      const { data, error } = await supabase.rpc("update_scorer_passcode", {
        p_token: token,
        p_new_passcode: newPass.trim(),
      });
      if (error || data?.error) {
        toast.error(data?.error || error?.message || "Failed to update passcode");
        return;
      }
      setNewPass("");
      toast.success("Dedicated Scorer passcode updated!");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-3xl space-y-6">
      <TclRulesSettingsCard
        token={token}
        config={tclConfig}
        onUpdated={onUpdateTclConfig}
      />

      <div className="bg-surface-card border border-border rounded-2xl p-6 space-y-4">
        <div className="flex items-center gap-2 text-gold">
          <ShieldCheck size={20} />
          <h2 className="font-display text-2xl tracking-wider">SCORING ADMIN ACCESS</h2>
        </div>
        <p className="text-xs text-txt-secondary leading-relaxed">
          Scoring Admin accepts both your main <strong>Admin passcode</strong> and a dedicated{" "}
          <strong>Scorer passcode</strong> (default initial code: <code className="text-gold">score2026</code>). Update the Scorer passcode below anytime for match-day ground scorers.
        </p>

        <form onSubmit={handleSavePasscode} className="space-y-3 pt-2">
          <div>
            <label className="block text-xs text-txt-secondary mb-1.5">
              New Dedicated Scorer Passcode
            </label>
            <input
              type="text"
              value={newPass}
              onChange={(e) => setNewPass(e.target.value)}
              placeholder="Enter at least 4 characters"
              className="w-full px-3.5 py-2.5 bg-surface-secondary border border-border rounded-xl text-sm font-mono focus:outline-none focus:border-gold"
            />
          </div>
          <button
            type="submit"
            disabled={saving || newPass.trim().length < 4}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gold hover:bg-gold-dim text-surface-primary font-display tracking-wider disabled:opacity-40"
          >
            <KeyRound size={15} /> {saving ? "SAVING..." : "UPDATE SCORER PASSCODE"}
          </button>
        </form>
      </div>
    </div>
  );
}
