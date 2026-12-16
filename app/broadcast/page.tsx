"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import clsx from "clsx";
import { toast } from "sonner";
import {
  ExternalLink,
  Eye,
  Lock,
  LogOut,
  MonitorPlay,
  Radio,
  Save,
  ShieldCheck,
  Sliders,
  Sparkles,
  Tv,
  Upload,
  Video,
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import { clearSession, getSession, setSession } from "@/lib/session";
import { useAuctionState } from "@/lib/useAuctionState";
import { useAuctionOutcome } from "@/lib/useAuctionOutcome";
import { CAMERA_SLOTS, getEffectiveIceServers } from "@/lib/cameraLayouts";
import { useCameraViewer } from "@/lib/cameraWebRTC";
import { useLiveMatches } from "@/lib/useLiveMatchData";
import { useRealtime } from "@/lib/useRealtime";
import {
  DEFAULT_GROUND_STUDIO_STATE,
  fetchGroundStudioLiveState,
  type GroundStudioLiveState,
} from "@/lib/groundStudio";
import CombinedBroadcastStage from "@/components/CombinedBroadcastStage";
import GroundPresetStage from "@/components/ground-studio/GroundPresetStage";
import LiveCameraControlPanel from "@/components/LiveCameraControlPanel";
import AiWindowGeneratorPanel from "@/components/broadcast/AiWindowGeneratorPanel";
import GroundDisplayControlPanel from "@/components/broadcast/GroundDisplayControlPanel";
import type {
  BroadcastMode,
  BroadcastSettings,
  CameraBroadcastConfig,
  CameraLayoutId,
  CameraSlotNumber,
  CameraSlotState,
  OverlayTheme,
  Player,
} from "@/types";

const BROADCAST_MODES: { id: BroadcastMode; label: string; desc: string }[] = [
  { id: "live_scoring", label: "Live Cricket Scorebug", desc: "Live score, batters, bowler, this over & alerts" },
  { id: "knockout_banner", label: "Semi-Final / Final Showtime", desc: "Animated knockout matchup intro & championship trophy card" },
  { id: "player_card", label: "Player Card Spotlight", desc: "Incoming & spotlight player card with photo & career stats" },
  { id: "match_scorecard", label: "Full Match Scorecard", desc: "1st & 2nd innings batting, bowling & FoW" },
  { id: "batting_stats", label: "Batting Statistics", desc: "Dedicated batting card, dismissals & strike rates" },
  { id: "bowling_stats", label: "Bowling Statistics", desc: "Dedicated bowling figures, maidens & economy" },
  { id: "commentary_feed", label: "Ball-by-Ball Commentary", desc: "Live delivery-by-delivery commentary & shot zones" },
  { id: "player_records", label: "Player Performance", desc: "Crease players live vs career performance cards" },
  { id: "points_table", label: "Points Table & NRR", desc: "Tournament standings, P/W/L, Net Run Rate & points" },
  { id: "most_runs", label: "Most Runs Leaderboard", desc: "Orange Cap batters ranked by tournament runs" },
  { id: "most_wickets", label: "Most Wickets Leaderboard", desc: "Purple Cap bowlers ranked by wickets & econ" },
  { id: "mvp_leaderboard", label: "MVP Leaderboard", desc: "Tournament MVP standings (bat, bowl, field & MOM)" },
  { id: "match_results", label: "Match Results & Fixtures", desc: "Completed match results, margins & schedule" },
  { id: "historical_stats", label: "Historical Statistics", desc: "All-time TCL career records & season totals" },
  { id: "wagon_wheel", label: "Wagon Wheel", desc: "Square ground shot direction map & zone runs" },
  { id: "manhattan_graph", label: "Manhattan Graph", desc: "Over-by-over runs bar chart & wickets" },
  { id: "worm_graph", label: "Worm Graph", desc: "Cumulative run progression line comparison" },
  { id: "match_summary", label: "Match Summary / Break", desc: "Innings break totals & top performers card" },
  { id: "standby", label: "Standby Slate", desc: "Pre-show / pause title card" },
];

const OVERLAY_THEMES: { id: OverlayTheme; label: string; desc: string }[] = [
  { id: "broadcast_gold", label: "Broadcast Gold", desc: "Full sports TV scoreboard HUD" },
  { id: "minimal_bar", label: "Minimal Lower-Third", desc: "Compact transparent overlay over camera" },
  { id: "full_card", label: "Full Screen Card", desc: "High-emphasis studio display card" },
];

export default function LiveBroadcastControlPage() {
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [authorized, setAuthorized] = useState(false);
  const [protectionEnabled, setProtectionEnabled] = useState(true);
  const [passwordConfigured, setPasswordConfigured] = useState(false);

  const [passwordInput, setPasswordInput] = useState("");
  const [authError, setAuthError] = useState("");
  const [verifying, setVerifying] = useState(false);

  const [sessionToken, setSessionToken] = useState<string>("");
  const [broadcastSettings, setBroadcastSettings] = useState<BroadcastSettings | null>(
    null
  );
  const [draft, setDraft] = useState<BroadcastSettings | null>(null);
  const [obsStatus, setObsStatus] = useState<{
    enabled: boolean;
    hasToken: boolean;
    hint: string | null;
  }>({ enabled: false, hasToken: false, hint: null });

  const [allPlayers, setAllPlayers] = useState<Player[]>([]);
  const [cameraSlots, setCameraSlots] = useState<CameraSlotState[]>([]);
  const [cameraConfig, setCameraConfig] = useState<CameraBroadcastConfig | null>(null);
  const [savingCamera, setSavingCamera] = useState(false);
  const controlInFlightRef = useRef(false);

  const effMode = draft?.broadcast_mode ?? broadcastSettings?.broadcast_mode;
  const isAuctionMode =
    effMode === "live_auction" ||
    effMode === "intermission" ||
    effMode === "squad_showcase" ||
    effMode === "round_summary";

  const { auctionState, settings: auctionSettings, currentPlayer, bids, teams } =
    useAuctionState({ auctionActive: isAuctionMode });
  const { outcome } = useAuctionOutcome(
    isAuctionMode ? auctionState?.current_player_id : null,
    teams
  );
  const [groundStudioState, setGroundStudioState] = useState<GroundStudioLiveState>(
    DEFAULT_GROUND_STUDIO_STATE
  );

  const syncGroundStudio = useCallback(async () => {
    const state = await fetchGroundStudioLiveState();
    setGroundStudioState(state);
  }, []);

  useEffect(() => {
    if (!authorized) return;
    syncGroundStudio();
  }, [authorized, syncGroundStudio]);

  useRealtime("app_config", syncGroundStudio);
  const [saving, setSaving] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const { matches, innings, balls, featuredMatch } = useLiveMatches(2000);
  const [previewBg, setPreviewBg] = useState<"checkerboard" | "dark">("checkerboard");
  const [previewMode, setPreviewMode] = useState<"combined" | "overlay_only" | "ground_led">("combined");
  const [spotlightPlayerId, setSpotlightPlayerId] = useState<string>("");
  const [bandwidthSaver, setBandwidthSaver] = useState<boolean>(false);

  const iceServers = useMemo(
    () => getEffectiveIceServers(cameraConfig?.ice_servers_json ?? null),
    [cameraConfig?.ice_servers_json]
  );

  const { streams: cameraStreams } = useCameraViewer({
    slots: cameraSlots,
    enabled: Boolean(authorized && sessionToken && cameraConfig && !bandwidthSaver),
    iceServers,
    viewerPrefix: "broadcast",
  });

  const lockControlRoom = useCallback((message?: string) => {
    const existing = getSession();
    if (existing?.role === "broadcast") {
      clearSession();
    } else if (existing?.broadcastToken) {
      setSession({ ...existing, broadcastToken: undefined });
    }
    setSessionToken("");
    setAuthorized(false);
    setBroadcastSettings(null);
    setDraft(null);
    setCameraSlots([]);
    setCameraConfig(null);
    if (message) setAuthError(message);
  }, []);

  const fetchCameraControl = useCallback(async (token: string) => {
    if (!token) return;
    const { data, error } = await supabase.rpc("get_live_camera_control_state", {
      p_session_token: token,
    });
    if (!error && data?.authorized && data?.config) {
      setCameraSlots((data.slots ?? []) as CameraSlotState[]);
      setCameraConfig(data.config as CameraBroadcastConfig);
    }
  }, []);

  const fetchControlRoomData = useCallback(
    async (token: string, syncDraft = false) => {
      if (controlInFlightRef.current && !syncDraft) return true;
      controlInFlightRef.current = true;
      try {
        const { data, error } = await supabase.rpc("get_broadcast_control_settings", {
          p_session_token: token,
        });

        if (error || !data?.authorized || !data?.settings) {
          lockControlRoom(
            data?.error || "Broadcast session expired or password was changed. Please sign in again."
          );
          return false;
        }

        const loaded = data.settings as BroadcastSettings;
        setBroadcastSettings(loaded);
        setObsStatus({
          enabled: Boolean(data.obs_access_enabled),
          hasToken: Boolean(data.has_obs_token),
          hint: data.obs_token_hint ?? null,
        });
        setProtectionEnabled(Boolean(data.protection_enabled));
        if (syncDraft) {
          setDraft(loaded);
        }
        await fetchCameraControl(token);
        return true;
      } finally {
        controlInFlightRef.current = false;
      }
    },
    [lockControlRoom, fetchCameraControl]
  );

  const handleCameraControlUpdate = useCallback(
    async (payload: Record<string, unknown>, message?: string) => {
      if (!sessionToken) return;
      if (savingCamera && payload.control_slot === undefined) return;
      setSavingCamera(true);
      try {
        const { data, error } = await supabase.rpc("update_live_camera_control", {
          p_session_token: sessionToken,
          p_payload: payload,
        });
        if (error || !data?.authorized) {
          toast.error(data?.error || error?.message || "Failed to switch camera");
          return;
        }
        if (message) toast.success(message);
        await fetchCameraControl(sessionToken);
      } finally {
        setSavingCamera(false);
      }
    },
    [sessionToken, savingCamera, fetchCameraControl]
  );

  const handleQuickSwitchCamera = async (num: CameraSlotNumber) => {
    if (!cameraConfig) return;
    const keepMultiView =
      cameraConfig.active_layout === "pip" ||
      cameraConfig.active_layout === "auction_plus_main" ||
      cameraConfig.active_layout === "grid_3" ||
      cameraConfig.active_layout === "grid_4" ||
      cameraConfig.active_layout === "grid_5" ||
      cameraConfig.active_layout === "main1_pip4";
    const nextLayout = keepMultiView
      ? cameraConfig.active_layout
      : (`cam${num}_full` as CameraLayoutId);
    await handleCameraControlUpdate(
      { main_slot: num, active_layout: nextLayout },
      `Camera 0${num} active`
    );
  };

  // Initial auth check
  useEffect(() => {
    let active = true;
    const init = async () => {
      setCheckingAuth(true);
      const existingToken = getSession()?.broadcastToken ?? "";
      const { data, error } = await supabase.rpc("verify_broadcast_session", {
        p_session_token: existingToken,
      });

      if (!active) return;

      if (error) {
        setAuthError("Unable to verify broadcast security status");
        setCheckingAuth(false);
        return;
      }

      const isProtected = Boolean(data?.protection_enabled);
      setProtectionEnabled(isProtected);
      setPasswordConfigured(Boolean(data?.password_configured));

      if (data?.valid) {
        let tokenToUse = existingToken;
        if (!tokenToUse && !isProtected) {
          const { data: unlocked } = await supabase.rpc("verify_broadcast_password", {
            p_password: null,
          });
          if (unlocked?.unlocked && unlocked?.session_token) {
            tokenToUse = unlocked.session_token;
            const cur = getSession();
            setSession({
              ...(cur ?? { role: "broadcast" }),
              broadcastToken: tokenToUse,
            });
          }
        }
        if (tokenToUse) {
          setSessionToken(tokenToUse);
          const ok = await fetchControlRoomData(tokenToUse, true);
          if (active && ok) setAuthorized(true);
        }
      } else {
        lockControlRoom();
      }
      if (active) setCheckingAuth(false);
    };

    init();
    return () => {
      active = false;
    };
  }, [fetchControlRoomData, lockControlRoom]);

  // Periodically re-verify session + refresh live player state when unlocked
  useEffect(() => {
    if (!authorized || !sessionToken) return;

    const loadPlayers = async () => {
      const { data } = await supabase
        .from("players")
        .select("id, name, role, status, sold_to, sold_price, auction_round, photo_url, batting_style, bowling_style, stats");
      if (data) setAllPlayers(data as Player[]);
    };

    loadPlayers();
    const controlTimer = setInterval(() => {
      if (typeof document === "undefined" || !document.hidden) {
        fetchControlRoomData(sessionToken, false);
      }
    }, 10000);
    const playersTimer = setInterval(() => {
      if (typeof document === "undefined" || !document.hidden) {
        loadPlayers();
      }
    }, 30000);

    return () => {
      clearInterval(controlTimer);
      clearInterval(playersTimer);
    };
  }, [authorized, sessionToken, fetchControlRoomData]);

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (verifying) return;
    setAuthError("");
    setVerifying(true);
    try {
      const { data, error } = await supabase.rpc("verify_broadcast_password", {
        p_password: passwordInput,
      });

      if (error || !data?.unlocked || !data?.session_token) {
        setAuthError(data?.error || error?.message || "Invalid broadcast password");
        setPasswordInput("");
        return;
      }

      const token = data.session_token as string;
      const existing = getSession();
      setSession({
        ...(existing ?? { role: "broadcast" }),
        broadcastToken: token,
      });
      setSessionToken(token);
      setPasswordInput("");

      const ok = await fetchControlRoomData(token, true);
      if (ok) {
        setAuthorized(true);
        toast.success("Broadcast Control Room unlocked");
      }
    } finally {
      setVerifying(false);
    }
  };

  const persistSettings = async (patch: Partial<BroadcastSettings>, silent = false) => {
    if (!sessionToken || !draft) return;
    const nextDraft = { ...draft, ...patch };
    setDraft(nextDraft);
    setBroadcastSettings(nextDraft);
    setSaving(true);
    try {
      const { data, error } = await supabase.rpc("update_broadcast_settings", {
        p_session_token: sessionToken,
        p_payload: patch,
      });

      if (error || !data?.authorized) {
        lockControlRoom(
          data?.error || error?.message || "Session invalid. Please unlock again."
        );
        toast.error("Broadcast session locked — please sign in again");
        return;
      }

      if (data.settings) {
        setBroadcastSettings(data.settings as BroadcastSettings);
        setDraft(data.settings as BroadcastSettings);
      }
      if (!silent) toast.success("Broadcast settings saved");
    } finally {
      setSaving(false);
    }
  };

  const handleSponsorLogoUpload = async (file: File) => {
    if (!draft || !sessionToken) return;
    setUploadingLogo(true);
    try {
      const ext = file.name.split(".").pop() || "png";
      const filePath = `broadcast-sponsor-${Date.now()}.${ext}`;
      const { error: uploadError } = await supabase.storage
        .from("tcl player photos")
        .upload(filePath, file, { upsert: true });

      if (uploadError) {
        toast.error(`Sponsor logo upload failed: ${uploadError.message}`);
        return;
      }

      const { data } = supabase.storage
        .from("tcl player photos")
        .getPublicUrl(filePath);

      const url = `${data.publicUrl}?v=${Date.now()}`;
      setDraft({ ...draft, sponsor_logo_url: url });
      toast.success("Sponsor logo uploaded — click Save Settings to publish");
    } finally {
      setUploadingLogo(false);
    }
  };

  if (checkingAuth) {
    return (
      <div className="min-h-screen bg-surface-primary flex items-center justify-center text-txt-secondary">
        <div className="flex items-center gap-3 font-mono text-sm">
          <Radio size={18} className="text-gold animate-pulse" />
          Checking Broadcast Security...
        </div>
      </div>
    );
  }

  // Protected Password Gate: blocks Control Room, Settings, Overlay Config, Modes, Sponsor Settings, and Preview
  if (!authorized || !draft || !broadcastSettings) {
    return (
      <div className="min-h-screen bg-surface-primary flex items-center justify-center p-5 text-txt-primary relative z-10">
        <div className="w-full max-w-md bg-surface-card border border-border border-t-4 border-t-gold rounded-2xl p-8 space-y-6 shadow-2xl">
          <div className="text-center space-y-3">
            <div className="w-16 h-16 mx-auto rounded-full bg-gold/10 border border-gold/30 flex items-center justify-center">
              <Lock size={28} className="text-gold" />
            </div>
            <h1 className="font-display text-3xl tracking-wider text-gold">
              LIVE BROADCAST CONTROL ROOM
            </h1>
            <p className="text-xs text-txt-secondary leading-relaxed">
              Enter the Broadcast Password configured in Admin Settings to access live broadcast controls, overlay configuration, sponsor settings, and preview.
            </p>
          </div>

          {!passwordConfigured && protectionEnabled ? (
            <div className="rounded-xl bg-accent-red/10 border border-accent-red/40 p-4 text-xs text-red-300 space-y-1">
              <p className="font-semibold text-accent-red">
                Broadcast Password Not Set Yet
              </p>
              <p>
                An administrator must set a Live Broadcast Password inside{" "}
                <strong>Admin → Settings → Live Broadcast Security</strong> before anyone can unlock this control room.
              </p>
            </div>
          ) : (
            <form onSubmit={handlePasswordSubmit} className="space-y-4">
              <div>
                <label className="block text-xs text-txt-secondary mb-1.5 uppercase tracking-wider">
                  Broadcast Password
                </label>
                <input
                  type="password"
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  placeholder="Enter broadcast password"
                  autoFocus
                  className={clsx(
                    "w-full px-4 py-3 bg-surface-secondary border rounded-lg text-txt-primary placeholder:text-txt-secondary/50 focus:outline-none focus:border-gold font-mono text-center tracking-wider",
                    authError ? "border-accent-red" : "border-border"
                  )}
                />
              </div>

              {authError && (
                <p className="text-accent-red text-xs text-center font-medium">
                  {authError}
                </p>
              )}

              <button
                type="submit"
                disabled={!passwordInput || verifying}
                className="w-full py-3 bg-gold hover:bg-gold-dim text-surface-primary font-display text-xl tracking-wider rounded-lg transition-colors disabled:opacity-50"
              >
                {verifying ? "VERIFYING..." : "UNLOCK BROADCAST STUDIO"}
              </button>
            </form>
          )}

          <div className="text-center pt-2 border-t border-border/60">
            <Link
              href="/"
              className="text-xs text-txt-secondary hover:text-gold transition-colors"
            >
              ← Back to TCL Home
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-surface-primary text-txt-primary relative z-10">
      {/* Control Room Header — Cricbuzz Emerald + Championship Gold Trim */}
      <header className="sticky top-0 z-40 bg-surface-card border-b-4 border-amber-400 shadow-md">
        <div className="bg-gradient-to-r from-[#007e60] via-[#009270] to-[#007e60] text-white">
          <div className="max-w-[1600px] mx-auto px-6 py-3 flex items-center justify-between gap-4 flex-wrap">
            <div className="flex items-center gap-3 flex-wrap">
              <h1 className="font-display text-2xl sm:text-3xl text-amber-200 tracking-wider flex items-center gap-2 drop-shadow-sm">
                <Radio size={22} className="text-amber-300 animate-pulse" /> LIVE BROADCAST CONTROL ROOM
              </h1>
              <span
                className={clsx(
                  "px-2.5 py-0.5 rounded-full text-xs font-semibold flex items-center gap-1",
                  protectionEnabled
                    ? "bg-white/20 text-white border border-white/30"
                    : "bg-amber-400 text-slate-950 font-bold"
                )}
              >
                <ShieldCheck size={13} />
                {protectionEnabled ? "Password Protected" : "Protection OFF"}
              </span>
              <span
                className={clsx(
                  "px-2.5 py-0.5 rounded-full text-xs font-semibold",
                  obsStatus.enabled && obsStatus.hasToken
                    ? "bg-white text-[#007e60] font-bold"
                    : "bg-rose-600 text-white"
                )}
              >
                OBS Overlay:{" "}
                {obsStatus.enabled && obsStatus.hasToken
                  ? `Enabled (...${obsStatus.hint ?? ""})`
                  : "Disabled / No Token"}
              </span>
            </div>

            <div className="flex items-center gap-2.5 flex-wrap">
              <Link
                href="/ground-studio"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-extrabold transition-colors shadow-sm"
              >
                <Sparkles size={13} /> Ground Display Studio
              </Link>
              <Link
                href="/ground"
                target="_blank"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white text-[#007e60] hover:bg-emerald-50 text-xs font-bold transition-colors"
              >
                Ground Display ({draft?.ground_width ?? 800}×{draft?.ground_height ?? 600})
              </Link>
              <Link
                href="/scoring"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white text-xs font-semibold transition-colors"
              >
                Scoring Admin
              </Link>
              <Link
                href="/camera-studio"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white text-xs font-semibold transition-colors"
              >
                Camera Studio
              </Link>
              {protectionEnabled && (
                <button
                  type="button"
                  onClick={() => lockControlRoom()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/15 hover:bg-rose-600 text-xs text-white transition-colors"
                >
                  <Lock size={14} /> Lock Studio
                </button>
              )}
              <Link
                href="/"
                className="inline-flex items-center gap-1.5 text-sm text-emerald-50 hover:text-white transition-colors"
              >
                <LogOut size={15} /> Home
              </Link>
            </div>
          </div>
        </div>

        {/* Sticky Quick Camera Switch Bar (1-click switching from anywhere in Broadcast Control Room) */}
        {cameraConfig && (
          <div className="border-t border-border/70 bg-surface-secondary/70">
            <div className="max-w-[1600px] mx-auto px-6 py-2 flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[11px] font-bold uppercase tracking-wider text-gold flex items-center gap-1.5 mr-1">
                  <Video size={14} className="text-accent-green" /> Quick Camera Switch:
                </span>
                {CAMERA_SLOTS.map((num) => {
                  const slot = cameraSlots.find((s) => s.slot_number === num);
                  const fullId = `cam${num}_full` as CameraLayoutId;
                  const isActive =
                    cameraConfig.active_layout === fullId ||
                    ((cameraConfig.active_layout === "pip" ||
                      cameraConfig.active_layout === "auction_plus_main" ||
                      cameraConfig.active_layout === "grid_3" ||
                      cameraConfig.active_layout === "grid_4" ||
                      cameraConfig.active_layout === "grid_5" ||
                      cameraConfig.active_layout === "main1_pip4") &&
                      cameraConfig.main_slot === num);
                  return (
                    <button
                      key={num}
                      type="button"
                      disabled={savingCamera}
                      onClick={() => handleQuickSwitchCamera(num)}
                      className={clsx(
                        "inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg border text-xs font-display tracking-wider transition-all disabled:opacity-50",
                        isActive
                          ? "border-gold bg-gold text-surface-primary font-bold shadow"
                          : "border-border bg-surface-card text-txt-primary hover:border-gold/60"
                      )}
                    >
                      <span
                        className={clsx(
                          "w-2 h-2 rounded-full",
                          slot?.is_connected && slot?.enabled
                            ? isActive
                              ? "bg-surface-primary"
                              : "bg-accent-green animate-pulse"
                            : "bg-slate-500"
                        )}
                      />
                      <span>
                        CAM 0{num}
                        {slot?.camera_name && slot.camera_name !== `Camera 0${num}`
                          ? ` • ${slot.camera_name}`
                          : ""}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-1.5 flex-wrap text-xs">
                {(
                  [
                    ["split_1_2", "Split 1+2"],
                    ["grid_3", "3-Cam"],
                    ["grid_4", "4-Cam"],
                    ["grid_5", "5-Cam"],
                    ["pip", "PiP"],
                    ["auction_plus_main", "Scorecard + Main"],
                  ] as const
                ).map(([layoutId, label]) => {
                  const active = cameraConfig.active_layout === layoutId;
                  return (
                    <button
                      key={layoutId}
                      type="button"
                      disabled={savingCamera}
                      onClick={() =>
                        handleCameraControlUpdate(
                          { active_layout: layoutId },
                          `Layout: ${label}`
                        )
                      }
                      className={clsx(
                        "px-2.5 py-1 rounded-md border text-[11px] font-semibold transition-colors disabled:opacity-50",
                        active
                          ? "border-accent-blue bg-accent-blue/20 text-accent-blue"
                          : "border-border bg-surface-card text-txt-secondary hover:text-txt-primary"
                      )}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </header>

      <main className="max-w-[1600px] mx-auto px-6 py-6 grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Left: Broadcast Controls (AI Window Builder, Ground LED, Mode, Overlay Config, Sponsor Settings) */}
        <div className="xl:col-span-5 space-y-6">
          <GroundDisplayControlPanel
            groundWidth={draft.ground_width ?? 800}
            groundHeight={draft.ground_height ?? 600}
            groundMode={draft.ground_mode ?? "stadium_scorecard"}
            saving={saving}
            onPersist={persistSettings}
          />

          <AiWindowGeneratorPanel
            sessionToken={sessionToken}
            activeMode={draft.broadcast_mode}
            activeAiSpec={draft.ai_window_spec}
            savedWindows={draft.ai_saved_windows ?? []}
            saving={saving}
            onPersist={persistSettings}
          />

          {/* Broadcast Mode Controls */}
          <section className="bg-surface-card border border-amber-400/50 border-t-4 border-t-amber-400 rounded-2xl p-5 space-y-4 shadow-[0_6px_24px_rgba(245,158,11,0.08)]">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h2 className="font-display text-xl tracking-wider text-gold flex items-center gap-2">
                <Tv size={18} /> BROADCAST MODE &amp; SEPARATE WINDOWS
              </h2>
              <span className="text-[11px] text-txt-secondary font-mono">
                Click card to switch · ↗ opens separate window
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {BROADCAST_MODES.map((m) => {
                const active = draft.broadcast_mode === m.id;
                return (
                  <div
                    key={m.id}
                    className={clsx(
                      "rounded-xl border flex items-stretch transition-all",
                      active
                        ? "border-gold bg-gold/15"
                        : "border-border bg-surface-secondary/60 hover:border-gold/50"
                    )}
                  >
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => persistSettings({ broadcast_mode: m.id })}
                      className="flex-1 p-3 text-left min-w-0"
                    >
                      <p
                        className={clsx(
                          "font-display text-sm tracking-wider truncate",
                          active ? "text-gold" : "text-txt-primary"
                        )}
                      >
                        {m.label}
                      </p>
                      <p className="text-[11px] text-txt-secondary mt-0.5 line-clamp-1">
                        {m.desc}
                      </p>
                    </button>
                    <button
                      type="button"
                      title={`Open ${m.label} in separate window`}
                      onClick={() =>
                        window.open(
                          `/broadcast/window?scene=${encodeURIComponent(m.id)}`,
                          `tcl_broadcast_${m.id}`,
                          "width=1280,height=720,noopener,noreferrer"
                        )
                      }
                      className="px-2.5 border-l border-border/60 text-txt-secondary hover:text-gold hover:bg-gold/10 rounded-r-xl flex items-center justify-center transition-colors shrink-0"
                    >
                      <ExternalLink size={14} />
                    </button>
                  </div>
                );
              })}
            </div>
            <p className="text-[11px] text-txt-secondary">
              OBS tip: Append <code className="text-gold">&amp;scene=most_runs</code> (or any mode ID like{" "}
              <code className="text-gold">player_card</code>, <code className="text-gold">points_table</code>,{" "}
              <code className="text-gold">mvp_leaderboard</code>, <code className="text-gold">commentary_feed</code>) to <code className="text-gold">/overlay?token=...</code> to lock a dedicated OBS Browser Source window.
            </p>

            {/* Manual Spotlight / Incoming Player Card Trigger */}
            <div className="pt-3 border-t border-border/70 space-y-2.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <p className="text-xs font-bold uppercase tracking-wider text-gold">
                  Live Player Card Spotlight &amp; Auto-Arrival
                </p>
                <span className="text-[10px] font-mono text-txt-secondary">
                  Auto-triggers on any new batter / bowler in Scoring Admin
                </span>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <select
                  value={spotlightPlayerId || draft.featured_player_id || ""}
                  onChange={(e) => setSpotlightPlayerId(e.target.value)}
                  className="flex-1 min-w-[200px] px-3 py-2 bg-surface-secondary border border-border rounded-lg text-xs text-txt-primary focus:outline-none focus:border-gold"
                >
                  <option value="">Select any player to spotlight...</option>
                  {allPlayers.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.role})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={saving || !(spotlightPlayerId || draft.featured_player_id)}
                  onClick={() =>
                    persistSettings({
                      featured_player_id: spotlightPlayerId || draft.featured_player_id,
                      featured_player_role: "spotlight",
                      show_incoming_player_card: true,
                      broadcast_mode: "live_scoring",
                    })
                  }
                  className="px-3 py-2 rounded-lg bg-accent-green/20 border border-accent-green/60 text-accent-green hover:bg-accent-green/30 text-xs font-semibold transition-colors disabled:opacity-40"
                >
                  Pop Arrival Card
                </button>
                <button
                  type="button"
                  disabled={saving || !(spotlightPlayerId || draft.featured_player_id)}
                  onClick={() =>
                    persistSettings({
                      featured_player_id: spotlightPlayerId || draft.featured_player_id,
                      featured_player_role: "spotlight",
                      broadcast_mode: "player_card",
                    })
                  }
                  className="px-3 py-2 rounded-lg bg-gold text-surface-primary hover:bg-gold-dim text-xs font-bold transition-colors disabled:opacity-40"
                >
                  Show Full Card
                </button>
              </div>
            </div>
          </section>

          {/* Overlay Configuration */}
          <section className="bg-surface-card border border-amber-400/50 border-t-4 border-t-amber-400 rounded-2xl p-5 space-y-4 shadow-[0_6px_24px_rgba(245,158,11,0.08)]">
            <h2 className="font-display text-xl tracking-wider text-gold flex items-center gap-2">
              <Sliders size={18} /> OVERLAY CONFIGURATION
            </h2>

            <div>
              <label className="block text-xs text-txt-secondary mb-2 uppercase tracking-wider">
                Overlay Theme
              </label>
              <div className="grid grid-cols-3 gap-2">
                {OVERLAY_THEMES.map((t) => {
                  const active = draft.overlay_theme === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      disabled={saving}
                      onClick={() => persistSettings({ overlay_theme: t.id })}
                      className={clsx(
                        "rounded-lg p-2.5 border text-left transition-colors",
                        active
                          ? "border-gold bg-gold/15"
                          : "border-border bg-surface-secondary/50 hover:border-gold/50"
                      )}
                    >
                      <p className={clsx("text-xs font-semibold", active ? "text-gold" : "text-txt-primary")}>
                        {t.label}
                      </p>
                      <p className="text-[10px] text-txt-secondary mt-0.5">{t.desc}</p>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              {(
                [
                  ["show_player_card", "Live Scorebug"],
                  ["show_incoming_player_card", "Auto New-Player Card"],
                  ["show_recent_bids", "Live Ball Commentary"],
                  ["show_round_banner", "Match Stage Pill"],
                  ["show_sponsor", "Sponsor Branding"],
                ] as const
              ).map(([field, label]) => {
                const enabled = Boolean(draft[field]);
                return (
                  <button
                    key={field}
                    type="button"
                    disabled={saving}
                    onClick={() => persistSettings({ [field]: !enabled })}
                    className={clsx(
                      "flex items-center justify-between px-3 py-2.5 rounded-lg border text-xs transition-colors",
                      enabled
                        ? "border-accent-green/50 bg-accent-green/10 text-txt-primary"
                        : "border-border bg-surface-secondary/50 text-txt-secondary"
                    )}
                  >
                    <span>{label}</span>
                    <span
                      className={clsx(
                        "font-mono text-[10px] font-bold px-2 py-0.5 rounded",
                        enabled
                          ? "bg-accent-green/20 text-accent-green"
                          : "bg-border text-txt-secondary"
                      )}
                    >
                      {enabled ? "ON" : "OFF"}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="space-y-3 pt-2 border-t border-border/60">
              <div>
                <label className="block text-xs text-txt-secondary mb-1">
                  Bottom Broadcast Ticker Text
                </label>
                <input
                  value={draft.ticker_text ?? ""}
                  onChange={(e) => setDraft({ ...draft, ticker_text: e.target.value })}
                  placeholder="TCL ALIRAJPUR • LIVE CRICKET BROADCAST"
                  className="w-full px-3 py-2 bg-surface-secondary border border-border rounded-lg text-sm text-txt-primary focus:outline-none focus:border-gold"
                />
              </div>
              <div>
                <label className="block text-xs text-txt-secondary mb-1">
                  Standby Slate Message
                </label>
                <input
                  value={draft.standby_title ?? ""}
                  onChange={(e) => setDraft({ ...draft, standby_title: e.target.value })}
                  placeholder="LIVE CRICKET BROADCAST STARTING SOON"
                  className="w-full px-3 py-2 bg-surface-secondary border border-border rounded-lg text-sm text-txt-primary focus:outline-none focus:border-gold"
                />
              </div>
            </div>
          </section>

          {/* Sponsor Settings */}
          <section className="bg-surface-card border border-amber-400/50 border-t-4 border-t-amber-400 rounded-2xl p-5 space-y-4 shadow-[0_6px_24px_rgba(245,158,11,0.08)]">
            <h2 className="font-display text-xl tracking-wider text-gold flex items-center gap-2">
              <Sparkles size={18} /> SPONSOR SETTINGS
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-txt-secondary mb-1">Sponsor Name</label>
                <input
                  value={draft.sponsor_name ?? ""}
                  onChange={(e) => setDraft({ ...draft, sponsor_name: e.target.value })}
                  placeholder="e.g. Alirajpur Motors"
                  className="w-full px-3 py-2 bg-surface-secondary border border-border rounded-lg text-sm text-txt-primary focus:outline-none focus:border-gold"
                />
              </div>
              <div>
                <label className="block text-xs text-txt-secondary mb-1">Sponsor Tagline</label>
                <input
                  value={draft.sponsor_tagline ?? ""}
                  onChange={(e) => setDraft({ ...draft, sponsor_tagline: e.target.value })}
                  placeholder="e.g. Title Sponsor"
                  className="w-full px-3 py-2 bg-surface-secondary border border-border rounded-lg text-sm text-txt-primary focus:outline-none focus:border-gold"
                />
              </div>
            </div>

            <div className="space-y-2">
              <label className="block text-xs text-txt-secondary">Sponsor Logo</label>
              <div className="flex items-center gap-3 flex-wrap">
                <label className="inline-flex items-center gap-2 px-3.5 py-2 bg-surface-secondary border border-gold/40 text-gold hover:bg-gold/10 rounded-lg text-xs font-medium cursor-pointer transition-colors">
                  <Upload size={14} />
                  <span>{uploadingLogo ? "Uploading..." : "Upload Logo"}</span>
                  <input
                    type="file"
                    accept="image/*"
                    disabled={uploadingLogo}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleSponsorLogoUpload(f);
                    }}
                    className="hidden"
                  />
                </label>
                <input
                  value={draft.sponsor_logo_url ?? ""}
                  onChange={(e) => setDraft({ ...draft, sponsor_logo_url: e.target.value })}
                  placeholder="Or paste logo image URL..."
                  className="flex-1 min-w-[200px] px-3 py-2 bg-surface-secondary border border-border rounded-lg text-xs text-txt-primary focus:outline-none focus:border-gold"
                />
              </div>
            </div>

            <button
              type="button"
              disabled={saving}
              onClick={() =>
                persistSettings({
                  sponsor_name: draft.sponsor_name,
                  sponsor_tagline: draft.sponsor_tagline,
                  sponsor_logo_url: draft.sponsor_logo_url,
                  ticker_text: draft.ticker_text,
                  standby_title: draft.standby_title,
                })
              }
              className="w-full py-2.5 bg-gradient-to-r from-amber-500 via-amber-400 to-amber-500 hover:from-amber-400 hover:to-amber-300 text-slate-950 font-display text-lg font-bold tracking-wider rounded-lg transition-all shadow-md flex items-center justify-center gap-2 disabled:opacity-50"
            >
              <Save size={16} /> {saving ? "SAVING..." : "SAVE BROADCAST & SPONSOR SETTINGS"}
            </button>
          </section>
        </div>

        {/* Right: Live 16:9 Broadcast Preview */}
        <div className="xl:col-span-7 space-y-4">
          <section className="bg-surface-card border border-amber-400/55 border-t-4 border-t-amber-400 rounded-2xl p-5 space-y-4 shadow-[0_6px_28px_rgba(245,158,11,0.1)]">
            <div className="flex items-center justify-between flex-wrap gap-3">
              <div className="flex items-center gap-2">
                <Eye size={18} className="text-gold" />
                <h2 className="font-display text-xl tracking-wider text-gold">
                  {previewMode === "ground_led"
                    ? `LIVE GROUND DISPLAY PREVIEW (${draft.ground_width ?? 800}×${draft.ground_height ?? 600} PX)`
                    : "FINAL BROADCAST PREVIEW (1920×1080 PX)"}
                </h2>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <div className="inline-flex rounded-lg border border-border bg-surface-secondary p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setPreviewMode("combined")}
                    className={clsx(
                      "px-2.5 py-1 rounded-md font-medium transition-colors",
                      previewMode === "combined"
                        ? "bg-accent-green text-white font-semibold"
                        : "text-txt-secondary hover:text-txt-primary"
                    )}
                  >
                    Cam + Overlay
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewMode("overlay_only")}
                    className={clsx(
                      "px-2.5 py-1 rounded-md font-medium transition-colors",
                      previewMode === "overlay_only"
                        ? "bg-gold text-surface-primary font-semibold"
                        : "text-txt-secondary hover:text-txt-primary"
                    )}
                  >
                    Overlay Only
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewMode("ground_led")}
                    className={clsx(
                      "px-2.5 py-1 rounded-md font-medium transition-colors",
                      previewMode === "ground_led"
                        ? "bg-sky-500 text-slate-950 font-semibold"
                        : "text-txt-secondary hover:text-txt-primary"
                    )}
                  >
                    Ground LED ({draft.ground_width ?? 800}×{draft.ground_height ?? 600})
                  </button>
                </div>
                <div className="inline-flex rounded-lg border border-border bg-surface-secondary p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setPreviewBg("checkerboard")}
                    className={clsx(
                      "px-2.5 py-1 rounded-md font-medium transition-colors",
                      previewBg === "checkerboard"
                        ? "bg-gold text-surface-primary font-semibold"
                        : "text-txt-secondary hover:text-txt-primary"
                    )}
                  >
                    Checkerboard
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewBg("dark")}
                    className={clsx(
                      "px-2.5 py-1 rounded-md font-medium transition-colors",
                      previewBg === "dark"
                        ? "bg-gold text-surface-primary font-semibold"
                        : "text-txt-secondary hover:text-txt-primary"
                    )}
                  >
                    Dark
                  </button>
                </div>
              </div>
            </div>

            <p className="text-xs text-txt-secondary flex items-center gap-1.5">
              <MonitorPlay size={14} className="text-accent-blue shrink-0" />
              <span>
                Final OBS single-link output (<code className="font-mono text-gold">/live/final-output?token=...</code>) merges live cameras underneath the live scorecard overlay.
              </span>
            </p>

            {previewMode === "ground_led" ? (
              <div
                className={clsx(
                  "w-full mx-auto max-h-[540px] rounded-xl overflow-hidden border border-slate-300 shadow-2xl",
                  groundStudioState.activePresetId === "default_display" ? "bg-white" : "bg-[#050c1d]"
                )}
                style={{
                  aspectRatio: `${draft.ground_width ?? 800} / ${draft.ground_height ?? 600}`,
                }}
              >
                <GroundPresetStage
                  studioState={groundStudioState}
                  width={draft.ground_width ?? 800}
                  height={draft.ground_height ?? 600}
                  groundMode={draft.ground_mode ?? "stadium_scorecard"}
                  matches={matches}
                  innings={innings}
                  balls={balls}
                  teams={teams}
                  allPlayers={allPlayers}
                  featuredMatch={featuredMatch}
                  showSponsor={draft.show_sponsor}
                  sponsorName={draft.sponsor_name}
                  sponsorTagline={draft.sponsor_tagline}
                  sponsorLogoUrl={draft.sponsor_logo_url}
                  tickerText={draft.ticker_text}
                />
              </div>
            ) : (
              <div
                className={clsx(
                  "broadcast-dark-stage w-full aspect-video rounded-xl overflow-hidden border border-gold/40 shadow-2xl",
                  previewBg === "checkerboard" ? "bg-checkerboard" : "bg-[#050811]"
                )}
              >
                <CombinedBroadcastStage
                  broadcastSettings={draft}
                  auctionState={auctionState}
                  auctionSettings={auctionSettings}
                  currentPlayer={currentPlayer}
                  bids={bids}
                  teams={teams}
                  allPlayers={allPlayers}
                  outcome={outcome}
                  cameraSlots={cameraSlots}
                  cameraConfig={cameraConfig}
                  streams={cameraStreams}
                  forceMuteAll={true}
                  overlayOnly={previewMode === "overlay_only"}
                />
              </div>
            )}

            <div className="flex items-center justify-between text-xs text-txt-secondary pt-1">
              <span className="flex items-center gap-1.5">
                <Radio size={14} className="text-gold" />
                Mode: <strong className="text-txt-primary uppercase">{draft.broadcast_mode.replace(/_/g, " ")}</strong>
                {" · "}
                Theme: <strong className="text-txt-primary uppercase">{draft.overlay_theme.replace(/_/g, " ")}</strong>
              </span>
              <span className="font-mono text-accent-green">
                LIVE MATCH BROADCAST
              </span>
            </div>
          </section>

          {/* Live Camera Control (Integrated Multi-Camera Switcher & Layouts) */}
          <LiveCameraControlPanel
            sessionToken={sessionToken}
            slots={cameraSlots}
            config={cameraConfig}
            streams={cameraStreams}
            saving={savingCamera}
            bandwidthSaver={bandwidthSaver}
            onToggleBandwidthSaver={() => setBandwidthSaver((prev) => !prev)}
            onUpdateControl={handleCameraControlUpdate}
            onReturnToMainAuctionLayout={async () => {
              if (draft.broadcast_mode !== "live_scoring") {
                await persistSettings({ broadcast_mode: "live_scoring" }, true);
              }
            }}
          />
        </div>
      </main>
    </div>
  );
}
