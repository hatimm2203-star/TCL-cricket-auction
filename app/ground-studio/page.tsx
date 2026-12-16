"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import clsx from "clsx";
import { toast } from "sonner";
import {
  CheckCircle2,
  Copy,
  CopyPlus,
  Eye,
  Flame,
  Image as ImageIcon,
  Layers,
  Lock,
  LogOut,
  Maximize2,
  Monitor,
  Palette,
  Play,
  Plus,
  Radio,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  Sparkles,
  Trash2,
  Tv,
  Type,
  Upload,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import { clearSession, getSession, setSession } from "@/lib/session";
import { useLiveMatches } from "@/lib/useLiveMatchData";
import { useRealtime } from "@/lib/useRealtime";
import GroundPresetStage from "@/components/ground-studio/GroundPresetStage";
import {
  DEFAULT_GROUND_STUDIO_STATE,
  GROUND_PRESET_GALLERY,
  GROUND_STUDIO_LOCAL_CACHE_KEY,
  GROUND_TRANSITION_OPTIONS,
  buildPresetWithLiveMatchData,
  compressUploadImageToDataUrl,
  createDefaultPresetConfig,
  fetchGroundStudioLiveState,
  fetchSavedGroundPresets,
  getSeedSavedPresets,
  publishGroundStudioState,
  saveGroundPresetsList,
  type GroundFontSize,
  type GroundFontStyle,
  type GroundPresetConfig,
  type GroundPresetId,
  type GroundReturnBehavior,
  type GroundStudioLiveState,
  type GroundTextAlign,
  type GroundTransitionType,
  type LiveScoreStripPosition,
  type LiveScoreStripSize,
  type LiveScoreStripTheme,
  type SavedGroundPreset,
} from "@/lib/groundStudio";
import type { GroundDisplayMode, Player, Team } from "@/types";

const GROUND_HEARTBEAT_KEY = "ground_display_heartbeat";

interface GroundSettingsPayload {
  ground_width: number;
  ground_height: number;
  ground_mode: GroundDisplayMode;
  show_sponsor: boolean;
  sponsor_name: string | null;
  sponsor_tagline: string | null;
  sponsor_logo_url: string | null;
  ticker_text: string | null;
}

const DEFAULT_GROUND_SETTINGS: GroundSettingsPayload = {
  ground_width: 800,
  ground_height: 600,
  ground_mode: "stadium_scorecard",
  show_sponsor: false,
  sponsor_name: null,
  sponsor_tagline: null,
  sponsor_logo_url: null,
  ticker_text: null,
};

interface HeartbeatState {
  lastSeenAt: string;
  width: number;
  height: number;
  activePresetId: GroundPresetId;
}

export default function GroundDisplayStudioPage() {
  const { matches, innings, balls, featuredMatch } = useLiveMatches(2000);

  // Auth gate — reuses Broadcast/Admin studio protection identically
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [authorized, setAuthorized] = useState(false);
  const [protectionEnabled, setProtectionEnabled] = useState(true);
  const [passwordConfigured, setPasswordConfigured] = useState(false);
  const [passwordInput, setPasswordInput] = useState("");
  const [authError, setAuthError] = useState("");
  const [verifying, setVerifying] = useState(false);

  // Studio & Live Display state
  const [teams, setTeams] = useState<Team[]>([]);
  const [players, setPlayers] = useState<Player[]>([]);
  const [groundCfg, setGroundCfg] = useState<GroundSettingsPayload>(DEFAULT_GROUND_SETTINGS);

  const [liveState, setLiveState] = useState<GroundStudioLiveState>(DEFAULT_GROUND_STUDIO_STATE);
  const [draftConfig, setDraftConfig] = useState<GroundPresetConfig>(() =>
    createDefaultPresetConfig("match_target")
  );
  const [previewConfig, setPreviewConfig] = useState<GroundPresetConfig>(() =>
    createDefaultPresetConfig("match_target")
  );
  const [previewTransitionId, setPreviewTransitionId] = useState<string>("preview-init");
  const [selectedSavedId, setSelectedSavedId] = useState<string | null>(null);
  const [savedPresets, setSavedPresets] = useState<SavedGroundPreset[]>([]);

  // Save As modal / inline state
  const [showSaveForm, setShowSaveForm] = useState(false);
  const [saveName, setSaveName] = useState("");
  const [saveDesc, setSaveDesc] = useState("");

  // Aspect ratio override for previewing different LED screens without affecting live config
  const [previewRatio, setPreviewRatio] = useState<{ w: number; h: number } | null>(null);
  const [fullscreenPreview, setFullscreenPreview] = useState(false);

  // Publishing & Connection state
  const [publishing, setPublishing] = useState(false);
  const [savingPreset, setSavingPreset] = useState(false);
  const [heartbeat, setHeartbeat] = useState<HeartbeatState | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const bgInputRef = useRef<HTMLInputElement | null>(null);

  // Keep clock fresh every second for auto-return countdown & heartbeat age
  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const lockStudio = useCallback((message?: string) => {
    const existing = getSession();
    if (existing?.role === "broadcast") {
      clearSession();
    } else if (existing?.broadcastToken) {
      setSession({ ...existing, broadcastToken: undefined });
    }
    setAuthorized(false);
    if (message) setAuthError(message);
  }, []);

  // Auth verification
  useEffect(() => {
    let active = true;
    const initAuth = async () => {
      setCheckingAuth(true);
      const existingToken = getSession()?.broadcastToken ?? "";
      const { data, error } = await supabase.rpc("verify_broadcast_session", {
        p_session_token: existingToken,
      });

      if (!active) return;
      if (error) {
        setAuthError("Unable to verify studio security status");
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
          setAuthorized(true);
        }
      } else {
        lockStudio();
      }
      if (active) setCheckingAuth(false);
    };
    initAuth();
    return () => {
      active = false;
    };
  }, [lockStudio]);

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
        setAuthError(data?.error || error?.message || "Invalid studio password");
        setPasswordInput("");
        return;
      }
      const existing = getSession();
      setSession({
        ...(existing ?? { role: "broadcast" }),
        broadcastToken: data.session_token as string,
      });
      setAuthorized(true);
      setPasswordInput("");
      toast.success("Ground Display Studio unlocked");
    } finally {
      setVerifying(false);
    }
  };

  // Load metadata + studio state + heartbeat
  const loadStudioMeta = useCallback(async () => {
    const [
      { data: teamRows },
      { data: playerRows },
      { data: cfgData },
      remoteLive,
      presetsList,
      { data: hbRow },
    ] = await Promise.all([
      supabase.from("teams").select("*").order("name"),
      supabase
        .from("players")
        .select("id, name, role, status, sold_to, sold_price, auction_round, photo_url, stats"),
      supabase.rpc("get_ground_display_settings"),
      fetchGroundStudioLiveState(),
      fetchSavedGroundPresets(),
      supabase.from("app_config").select("value").eq("key", GROUND_HEARTBEAT_KEY).maybeSingle(),
    ]);

    if (teamRows) setTeams(teamRows as Team[]);
    if (playerRows) setPlayers(playerRows as Player[]);
    if (cfgData) {
      setGroundCfg({
        ...DEFAULT_GROUND_SETTINGS,
        ...(cfgData as Partial<GroundSettingsPayload>),
      });
    }
    setLiveState(remoteLive);
    setSavedPresets(presetsList);
    if (hbRow?.value) {
      try {
        setHeartbeat(JSON.parse(hbRow.value) as HeartbeatState);
      } catch {
        // ignore
      }
    }
  }, []);

  const syncLiveOnly = useCallback(async () => {
    const [remoteLive, { data: hbRow }, presetsList] = await Promise.all([
      fetchGroundStudioLiveState(),
      supabase.from("app_config").select("value").eq("key", GROUND_HEARTBEAT_KEY).maybeSingle(),
      fetchSavedGroundPresets(),
    ]);
    setLiveState(remoteLive);
    setSavedPresets(presetsList);
    if (hbRow?.value) {
      try {
        setHeartbeat(JSON.parse(hbRow.value) as HeartbeatState);
      } catch {
        // ignore
      }
    }
  }, []);

  useEffect(() => {
    if (!authorized) return;
    loadStudioMeta();
  }, [authorized, loadStudioMeta]);

  useRealtime("app_config", syncLiveOnly);
  useRealtime("broadcast_settings", () => {
    syncLiveOnly();
    loadStudioMeta();
  });

  // Sync live score summary for display strip clarity
  const activeInnings = useMemo(() => {
    if (!featuredMatch) return null;
    const matchInns = innings.filter((i) => i.match_id === featuredMatch.id);
    return (
      matchInns.find((i) => i.innings_number === featuredMatch.current_innings) ??
      matchInns[matchInns.length - 1] ??
      null
    );
  }, [featuredMatch, innings]);

  const activeBatTeam = useMemo(() => {
    if (!activeInnings) return null;
    return teams.find((t) => t.id === activeInnings.batting_team_id) ?? null;
  }, [activeInnings, teams]);

  // Select ready-made preset -> populate smartly from live match data + update preview ONLY
  const handleSelectGalleryPreset = (presetId: GroundPresetId) => {
    const populated = buildPresetWithLiveMatchData({
      presetId,
      match: featuredMatch,
      innings,
      balls,
      teams,
      players,
    });
    // Preserve admin's chosen persistent score strip style across presets
    const merged: GroundPresetConfig = {
      ...populated,
      scoreStrip: draftConfig.scoreStrip,
    };
    setDraftConfig(merged);
    setPreviewConfig(merged);
    setSelectedSavedId(null);
    setPreviewTransitionId(`preview-${Date.now()}`);
  };

  // Sync draft text fields from current live match without changing visual customizations
  const handleSyncFromLiveMatch = () => {
    const fresh = buildPresetWithLiveMatchData({
      presetId: draftConfig.presetId,
      match: featuredMatch,
      innings,
      balls,
      teams,
      players,
    });
    const merged: GroundPresetConfig = {
      ...draftConfig,
      heading: fresh.heading,
      subtitle: fresh.subtitle,
      customText: fresh.customText,
      targetRuns: fresh.targetRuns,
      requiredRuns: fresh.requiredRuns,
      ballsRemaining: fresh.ballsRemaining,
      teamName: fresh.teamName,
      opponentName: fresh.opponentName,
      playerName: fresh.playerName,
      dismissalText: fresh.dismissalText,
      milestoneRuns: fresh.milestoneRuns,
      milestoneBalls: fresh.milestoneBalls,
      logoUrl: fresh.logoUrl ?? draftConfig.logoUrl,
    };
    setDraftConfig(merged);
    setPreviewConfig(merged);
    setPreviewTransitionId(`sync-live-${Date.now()}`);
    toast.success(
      featuredMatch
        ? `Synced live data from Match #${featuredMatch.match_number}`
        : "No live match active — kept default preset values"
    );
  };

  // Update preview only (without publishing to /ground)
  const handlePreview = () => {
    setPreviewConfig(draftConfig);
    setPreviewTransitionId(`preview-${Date.now()}`);
  };

  // Update draft helper — updates real-time preview immediately if real-time edit desired
  const updateDraft = (patch: Partial<GroundPresetConfig>) => {
    setDraftConfig((prev) => {
      const next = { ...prev, ...patch };
      setPreviewConfig(next);
      return next;
    });
  };

  const updateStrip = (patch: Partial<GroundPresetConfig["scoreStrip"]>) => {
    setDraftConfig((prev) => {
      const next: GroundPresetConfig = {
        ...prev,
        scoreStrip: { ...prev.scoreStrip, ...patch },
      };
      setPreviewConfig(next);
      return next;
    });
  };

  // Publish currently configured draft to live /ground display
  const handleApplyToDisplay = async (overrideConfig?: GroundPresetConfig) => {
    const targetCfg = overrideConfig ?? draftConfig;
    setPublishing(true);
    try {
      const now = new Date();
      const autoReturnAt =
        targetCfg.presetId !== "default_display" && targetCfg.returnBehavior === "auto"
          ? new Date(now.getTime() + Math.max(3, targetCfg.autoReturnSeconds) * 1000).toISOString()
          : null;

      const nextLiveState: GroundStudioLiveState = {
        activePresetId: targetCfg.presetId,
        activeSavedPresetId: selectedSavedId,
        config: targetCfg,
        transitionId: `live-${Date.now()}`,
        publishedAt: now.toISOString(),
        autoReturnAt,
        returnBehavior: targetCfg.returnBehavior,
      };

      const res = await publishGroundStudioState(nextLiveState);
      if (!res.ok) {
        toast.error(res.error || "Failed to publish to Ground Display");
        return;
      }
      setLiveState(nextLiveState);
      setPreviewConfig(targetCfg);
      try {
        localStorage.setItem(GROUND_STUDIO_LOCAL_CACHE_KEY, JSON.stringify(nextLiveState));
      } catch {
        // ignore
      }
      const presetMeta = GROUND_PRESET_GALLERY.find((p) => p.id === targetCfg.presetId);
      toast.success(`Published "${presetMeta?.title ?? targetCfg.presetId}" to Ground Display`);
    } finally {
      setPublishing(false);
    }
  };

  // One-click Return to Original Default Display (or Clear Display fallback)
  const handleReturnToDefault = async (label = "Returned to Original Default Display") => {
    setPublishing(true);
    try {
      const defaultCfg: GroundPresetConfig = {
        ...createDefaultPresetConfig("default_display"),
        scoreStrip: draftConfig.scoreStrip,
      };
      const nextLive: GroundStudioLiveState = {
        activePresetId: "default_display",
        activeSavedPresetId: null,
        config: defaultCfg,
        transitionId: `default-${Date.now()}`,
        publishedAt: new Date().toISOString(),
        autoReturnAt: null,
        returnBehavior: "manual",
      };
      const res = await publishGroundStudioState(nextLive);
      if (!res.ok) {
        toast.error(res.error || "Failed to restore Default Display");
        return;
      }
      // Also ensure default Ground LED mode isn't left stuck on a secondary table (e.g. full_bowling)
      if (groundCfg.ground_mode !== "stadium_scorecard") {
        const bToken = getSession()?.broadcastToken ?? "";
        if (bToken) {
          await supabase.rpc("update_broadcast_settings", {
            p_session_token: bToken,
            p_settings: { ground_mode: "stadium_scorecard" },
          });
          setGroundCfg((prev) => ({ ...prev, ground_mode: "stadium_scorecard" }));
        }
      }
      setLiveState(nextLive);
      try {
        localStorage.setItem(GROUND_STUDIO_LOCAL_CACHE_KEY, JSON.stringify(nextLive));
      } catch {
        // ignore
      }
      toast.success(label);
    } finally {
      setPublishing(false);
    }
  };

  // Replay animation cleanly on live display
  const handleReplayLiveAnimation = async () => {
    if (liveState.activePresetId === "default_display") {
      setPreviewTransitionId(`replay-${Date.now()}`);
      toast.info("Replayed Preview animation (Ground Display is currently on Default Display)");
      return;
    }
    setPublishing(true);
    try {
      const now = new Date();
      const autoReturnAt =
        liveState.returnBehavior === "auto"
          ? new Date(
              now.getTime() + Math.max(3, liveState.config.autoReturnSeconds) * 1000
            ).toISOString()
          : null;
      const replayed: GroundStudioLiveState = {
        ...liveState,
        transitionId: `replay-${Date.now()}`,
        publishedAt: now.toISOString(),
        autoReturnAt,
      };
      const res = await publishGroundStudioState(replayed);
      if (res.ok) {
        setLiveState(replayed);
        setPreviewTransitionId(`replay-${Date.now()}`);
        toast.success("Replayed animation on live Ground Display");
      } else {
        toast.error(res.error || "Failed to replay live animation");
      }
    } finally {
      setPublishing(false);
    }
  };

  // Upload handlers for logo & custom background image
  const handleImageUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    field: "logoUrl" | "bgImageUrl"
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressUploadImageToDataUrl(
        file,
        field === "logoUrl" ? 420 : 960,
        0.78
      );
      updateDraft({ [field]: dataUrl });
      toast.success(field === "logoUrl" ? "Preset logo uploaded" : "Background image uploaded");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to process image");
    } finally {
      e.target.value = "";
    }
  };

  // Saved Custom Presets CRUD (Default Display is never saved/overwritten/deleted)
  const handleSaveAsNewPreset = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = saveName.trim();
    if (!trimmed) {
      toast.error("Enter a preset name");
      return;
    }
    if (draftConfig.presetId === "default_display") {
      toast.error("Original Default Display cannot be overwritten. Choose a special preset first.");
      return;
    }
    setSavingPreset(true);
    try {
      const now = new Date().toISOString();
      const created: SavedGroundPreset = {
        id: `custom-${Date.now()}`,
        name: trimmed,
        description:
          saveDesc.trim() ||
          `${
            GROUND_PRESET_GALLERY.find((p) => p.id === draftConfig.presetId)?.title ?? "Custom"
          } template`,
        config: draftConfig,
        createdAt: now,
        updatedAt: now,
      };
      const updated = [created, ...savedPresets];
      const res = await saveGroundPresetsList(updated);
      if (!res.ok) {
        toast.error(res.error || "Failed to save preset");
        return;
      }
      setSavedPresets(updated);
      setSelectedSavedId(created.id);
      setSaveName("");
      setSaveDesc("");
      setShowSaveForm(false);
      toast.success(`Saved preset "${created.name}"`);
    } finally {
      setSavingPreset(false);
    }
  };

  const handleUpdateSelectedSavedPreset = async () => {
    if (!selectedSavedId) return;
    setSavingPreset(true);
    try {
      const updated = savedPresets.map((item) =>
        item.id === selectedSavedId
          ? { ...item, config: draftConfig, updatedAt: new Date().toISOString() }
          : item
      );
      const res = await saveGroundPresetsList(updated);
      if (!res.ok) {
        toast.error(res.error || "Failed to update saved preset");
        return;
      }
      setSavedPresets(updated);
      toast.success("Updated saved preset");
    } finally {
      setSavingPreset(false);
    }
  };

  const handleDuplicateSavedPreset = async (preset: SavedGroundPreset) => {
    const now = new Date().toISOString();
    const copy: SavedGroundPreset = {
      ...preset,
      id: `custom-${Date.now()}`,
      name: `${preset.name} (Copy)`,
      createdAt: now,
      updatedAt: now,
      isBuiltInSeed: false,
    };
    const updated = [copy, ...savedPresets];
    const res = await saveGroundPresetsList(updated);
    if (res.ok) {
      setSavedPresets(updated);
      toast.success(`Duplicated "${preset.name}"`);
    }
  };

  const handleDeleteSavedPreset = async (preset: SavedGroundPreset) => {
    const updated = savedPresets.filter((item) => item.id !== preset.id);
    const res = await saveGroundPresetsList(updated);
    if (res.ok) {
      setSavedPresets(updated);
      if (selectedSavedId === preset.id) setSelectedSavedId(null);
      toast.success(`Deleted "${preset.name}"`);
    }
  };

  const handleLoadSavedPreset = (preset: SavedGroundPreset) => {
    const cfg: GroundPresetConfig = {
      ...createDefaultPresetConfig(preset.config.presetId),
      ...preset.config,
    };
    setDraftConfig(cfg);
    setPreviewConfig(cfg);
    setSelectedSavedId(preset.id);
    setPreviewTransitionId(`load-${Date.now()}`);
    toast.success(`Loaded "${preset.name}" into Preview`);
  };

  const handleRestoreDefaultTemplates = async () => {
    const seeds = getSeedSavedPresets();
    const customOnly = savedPresets.filter((p) => !p.isBuiltInSeed);
    const merged = [...customOnly, ...seeds];
    const res = await saveGroundPresetsList(merged);
    if (res.ok) {
      setSavedPresets(merged);
      toast.success("Restored original TCL default templates");
    }
  };

  // Preview studio state object passed to <GroundPresetStage />
  const previewStudioState: GroundStudioLiveState = useMemo(
    () => ({
      activePresetId: previewConfig.presetId,
      activeSavedPresetId: selectedSavedId,
      config: previewConfig,
      transitionId: previewTransitionId,
      publishedAt: new Date().toISOString(),
      autoReturnAt: null,
      returnBehavior: previewConfig.returnBehavior,
    }),
    [previewConfig, selectedSavedId, previewTransitionId]
  );

  // Derived statuses
  const effectiveW = previewRatio?.w ?? groundCfg.ground_width ?? 800;
  const effectiveH = previewRatio?.h ?? groundCfg.ground_height ?? 600;
  const heartbeatAgeSec = heartbeat?.lastSeenAt
    ? Math.max(0, Math.round((nowMs - new Date(heartbeat.lastSeenAt).getTime()) / 1000))
    : null;
  const isDisplayConnected = heartbeatAgeSec !== null && heartbeatAgeSec <= 35;

  const liveAutoReturnSecLeft =
    liveState.activePresetId !== "default_display" &&
    liveState.returnBehavior === "auto" &&
    liveState.autoReturnAt
      ? Math.max(0, Math.ceil((new Date(liveState.autoReturnAt).getTime() - nowMs) / 1000))
      : null;

  if (checkingAuth) {
    return (
      <div className="min-h-screen bg-surface-primary flex items-center justify-center p-6">
        <div className="text-center space-y-3">
          <div className="w-10 h-10 border-2 border-emerald-500 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-txt-secondary text-sm">Verifying Ground Display Studio access...</p>
        </div>
      </div>
    );
  }

  if (!authorized) {
    return (
      <div className="min-h-screen bg-surface-primary flex items-center justify-center p-4 relative z-10">
        <div className="w-full max-w-md rounded-2xl bg-surface-card border border-border p-8 space-y-6 shadow-2xl">
          <div className="text-center space-y-2">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center">
              <Monitor className="text-emerald-400" size={28} />
            </div>
            <h1 className="font-display text-3xl tracking-wider text-gold">
              GROUND DISPLAY STUDIO
            </h1>
            <p className="text-xs text-txt-secondary leading-relaxed">
              Enter the Broadcast / Studio Password to manage stadium LED display presets, transitions, and live overrides.
            </p>
          </div>

          {!passwordConfigured && protectionEnabled ? (
            <div className="rounded-xl bg-accent-red/10 border border-accent-red/40 p-4 text-xs text-red-300 space-y-1">
              <p className="font-semibold text-accent-red">Studio Password Not Set Yet</p>
              <p>
                Configure the Broadcast Password in <strong>Admin → Settings → Live Broadcast Security</strong>.
              </p>
            </div>
          ) : (
            <form onSubmit={handlePasswordSubmit} className="space-y-4">
              <div>
                <label className="block text-xs text-txt-secondary mb-1.5 uppercase tracking-wider">
                  Studio Password
                </label>
                <input
                  type="password"
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  placeholder="Enter studio password"
                  autoFocus
                  className={clsx(
                    "w-full px-4 py-3 bg-surface-secondary border rounded-lg text-txt-primary placeholder:text-txt-secondary/50 focus:outline-none focus:border-emerald-400 font-mono text-center tracking-wider",
                    authError ? "border-accent-red" : "border-border"
                  )}
                />
              </div>
              {authError && <p className="text-accent-red text-xs text-center font-medium">{authError}</p>}
              <button
                type="submit"
                disabled={!passwordInput || verifying}
                className="w-full py-3 bg-[#009270] hover:bg-[#007a5e] text-white font-display text-xl tracking-wider rounded-lg transition-colors disabled:opacity-50"
              >
                {verifying ? "VERIFYING..." : "UNLOCK GROUND STUDIO"}
              </button>
            </form>
          )}

          <div className="text-center pt-2 border-t border-border/60 flex items-center justify-center gap-4">
            <Link href="/broadcast" className="text-xs text-txt-secondary hover:text-gold">
              ← Broadcast Studio
            </Link>
            <Link href="/" className="text-xs text-txt-secondary hover:text-gold">
              TCL Home
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const activeGalleryMeta = GROUND_PRESET_GALLERY.find((p) => p.id === liveState.activePresetId);
  const draftIsDefault = draftConfig.presetId === "default_display";

  return (
    <div className="min-h-screen bg-surface-primary text-txt-primary relative z-10">
      {/* Header — Cricbuzz Emerald */}
      <header className="sticky top-0 z-40 bg-surface-card border-b-4 border-amber-400 shadow-md">
        <div className="bg-gradient-to-r from-[#007e60] via-[#009270] to-[#007e60] text-white">
          <div className="max-w-[1680px] mx-auto px-5 py-3 flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-3 flex-wrap">
              <h1 className="font-display text-2xl sm:text-3xl text-amber-200 tracking-wider flex items-center gap-2 drop-shadow-sm">
                <Monitor size={22} className="text-amber-300" /> GROUND DISPLAY STUDIO
              </h1>
              <span
                className={clsx(
                  "px-2.5 py-0.5 rounded-full text-xs font-bold flex items-center gap-1.5",
                  isDisplayConnected
                    ? "bg-white text-[#007e60]"
                    : "bg-amber-400 text-slate-950"
                )}
              >
                {isDisplayConnected ? <Wifi size={12} /> : <WifiOff size={12} />}
                {isDisplayConnected
                  ? `Ground Online (${heartbeat?.width ?? effectiveW}×${heartbeat?.height ?? effectiveH})`
                  : "Ground Standby — Open /ground"}
              </span>
              <span
                className={clsx(
                  "px-2.5 py-0.5 rounded-full text-xs font-semibold flex items-center gap-1",
                  liveState.activePresetId === "default_display"
                    ? "bg-white/20 text-white border border-white/30"
                    : "bg-amber-300 text-slate-950 font-bold"
                )}
              >
                <Radio size={12} />
                ON GROUND: {activeGalleryMeta?.title ?? "Default Display"}
                {liveAutoReturnSecLeft !== null && ` (${liveAutoReturnSecLeft}s)`}
              </span>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <Link
                href="/ground"
                target="_blank"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white text-[#007e60] hover:bg-emerald-50 text-xs font-bold transition-colors"
              >
                <Tv size={14} /> Open /ground ({groundCfg.ground_width}×{groundCfg.ground_height})
              </Link>
              <Link
                href="/broadcast"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white text-xs font-semibold transition-colors"
              >
                Broadcast Studio
              </Link>
              <Link
                href="/scoring"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white text-xs font-semibold transition-colors"
              >
                Scoring Admin
              </Link>
              {protectionEnabled && (
                <button
                  type="button"
                  onClick={() => lockStudio()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/15 hover:bg-rose-600 text-xs text-white transition-colors"
                >
                  <Lock size={13} /> Lock
                </button>
              )}
              <Link
                href="/"
                className="inline-flex items-center gap-1 text-xs text-emerald-50 hover:text-white transition-colors ml-1"
              >
                <LogOut size={14} /> Home
              </Link>
            </div>
          </div>
        </div>

        {/* One-Click Control Toolbar */}
        <div className="max-w-[1680px] mx-auto px-5 py-2.5 flex flex-wrap items-center justify-between gap-3 bg-surface-card">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handlePreview}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-border bg-surface-secondary hover:border-sky-400 text-xs font-semibold text-txt-primary transition-colors"
            >
              <Eye size={14} className="text-sky-400" /> Preview
            </button>
            <button
              type="button"
              onClick={() => handleApplyToDisplay()}
              disabled={publishing}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-extrabold tracking-wide shadow transition-colors disabled:opacity-50"
            >
              <Sparkles size={14} /> {publishing ? "PUBLISHING..." : "Apply to Display"}
            </button>
            <button
              type="button"
              onClick={handleReplayLiveAnimation}
              disabled={publishing}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-border bg-surface-secondary hover:border-gold text-xs font-semibold text-txt-primary transition-colors"
            >
              <Play size={14} className="text-gold" /> Replay Animation
            </button>
            <button
              type="button"
              onClick={() => handleReturnToDefault("Returned to Original Default Display")}
              disabled={publishing}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#009270] hover:bg-[#007a5e] text-white text-xs font-bold tracking-wide transition-colors disabled:opacity-50"
            >
              <RotateCcw size={14} /> Return to Default Display
            </button>
            <button
              type="button"
              onClick={() =>
                handleReturnToDefault("Display cleared — safely restored Default Display")
              }
              disabled={publishing}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-rose-500/40 bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 text-xs font-semibold transition-colors disabled:opacity-50"
              title="Safely clears special overlay and restores Default Display"
            >
              <X size={14} /> Clear Display
            </button>
          </div>

          {/* Live Score Truth Source Pill */}
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-surface-secondary border border-border text-xs">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            <span className="text-txt-secondary font-medium">Live Score Source:</span>
            {activeInnings && activeBatTeam ? (
              <span className="font-mono font-bold text-txt-primary">
                {activeBatTeam.name} {activeInnings.total_runs}/
                {activeInnings.wickets} ({Math.floor(activeInnings.legal_balls / 6)}.
                {activeInnings.legal_balls % 6} ov)
              </span>
            ) : (
              <span className="font-mono text-txt-secondary">No Live Match Active</span>
            )}
          </div>
        </div>
      </header>

      {/* Main 3-Column Studio Workspace */}
      <main className="max-w-[1680px] mx-auto px-5 py-5 grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* LEFT COLUMN: Preset Gallery + Saved Custom Presets (3 cols) */}
        <section className="lg:col-span-3 space-y-5">
          {/* Ready-Made Preset Gallery */}
          <div className="rounded-2xl bg-surface-card border border-border p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-lg tracking-wider text-gold flex items-center gap-2">
                <Layers size={16} /> PRESET GALLERY
              </h2>
              <button
                type="button"
                onClick={handleSyncFromLiveMatch}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-300 text-[11px] font-semibold"
                title="Pull latest match target, striker, score & bowler into active draft"
              >
                <RefreshCw size={11} /> Sync Match
              </button>
            </div>
            <p className="text-[11px] text-txt-secondary">
              Select a preset to preview & customise. Clicking here never alters live{" "}
              <code className="font-mono text-txt-primary">/ground</code> until you click{" "}
              <strong>Apply to Display</strong>.
            </p>

            <div className="space-y-1.5">
              {GROUND_PRESET_GALLERY.map((preset) => {
                const isSelected = draftConfig.presetId === preset.id && !selectedSavedId;
                const isLive = liveState.activePresetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleSelectGalleryPreset(preset.id)}
                    className={clsx(
                      "w-full text-left p-2.5 rounded-xl border transition-all flex items-start justify-between gap-2",
                      isSelected
                        ? "bg-emerald-500/12 border-emerald-400 shadow-sm"
                        : "bg-surface-secondary border-border hover:border-slate-500"
                    )}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-semibold text-xs text-txt-primary">{preset.title}</span>
                        {preset.id === "default_display" && (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[9px] font-bold uppercase">
                            Default
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-txt-secondary leading-snug mt-0.5">
                        {preset.shortDesc}
                      </p>
                    </div>
                    {isLive && (
                      <span className="shrink-0 px-1.5 py-0.5 rounded bg-amber-400 text-slate-950 font-mono text-[9px] font-extrabold uppercase">
                        LIVE
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Saved Custom Presets */}
          <div className="rounded-2xl bg-surface-card border border-border p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-lg tracking-wider text-gold flex items-center gap-2">
                <Save size={16} /> SAVED PRESETS
              </h2>
              <button
                type="button"
                onClick={() => {
                  setShowSaveForm((v) => !v);
                  if (!saveName) {
                    const meta = GROUND_PRESET_GALLERY.find((p) => p.id === draftConfig.presetId);
                    setSaveName(`TCL ${meta?.title ?? "Custom"}`);
                  }
                }}
                disabled={draftIsDefault}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#009270] hover:bg-[#007a5e] text-white text-[11px] font-bold disabled:opacity-40"
              >
                <Plus size={12} /> Save As
              </button>
            </div>

            {showSaveForm && !draftIsDefault && (
              <form
                onSubmit={handleSaveAsNewPreset}
                className="p-3 rounded-xl bg-surface-secondary border border-emerald-500/40 space-y-2"
              >
                <input
                  type="text"
                  value={saveName}
                  onChange={(e) => setSaveName(e.target.value)}
                  placeholder="Preset name (e.g. TCL Final Target)"
                  className="w-full px-2.5 py-1.5 rounded-lg bg-surface-primary border border-border text-xs text-txt-primary"
                />
                <input
                  type="text"
                  value={saveDesc}
                  onChange={(e) => setSaveDesc(e.target.value)}
                  placeholder="Optional description"
                  className="w-full px-2.5 py-1.5 rounded-lg bg-surface-primary border border-border text-xs text-txt-primary"
                />
                <div className="flex gap-2">
                  <button
                    type="submit"
                    disabled={savingPreset}
                    className="flex-1 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs"
                  >
                    {savingPreset ? "Saving..." : "Save Template"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowSaveForm(false)}
                    className="px-2.5 py-1.5 rounded-lg border border-border text-xs text-txt-secondary"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}

            {selectedSavedId && !draftIsDefault && (
              <button
                type="button"
                onClick={handleUpdateSelectedSavedPreset}
                disabled={savingPreset}
                className="w-full py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 text-amber-200 text-xs font-semibold flex items-center justify-center gap-1.5"
              >
                <CheckCircle2 size={13} /> Save Edits to Selected Preset
              </button>
            )}

            <div className="space-y-2 max-h-[300px] overflow-y-auto pr-1">
              {savedPresets.map((item) => (
                <div
                  key={item.id}
                  className={clsx(
                    "p-2.5 rounded-xl border transition-colors space-y-1.5",
                    selectedSavedId === item.id
                      ? "bg-amber-400/10 border-amber-400/60"
                      : "bg-surface-secondary border-border"
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => handleLoadSavedPreset(item)}
                      className="text-left min-w-0 flex-1"
                    >
                      <div className="text-xs font-bold text-txt-primary truncate">{item.name}</div>
                      <div className="text-[10px] text-txt-secondary line-clamp-1">
                        {item.description}
                      </div>
                    </button>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleDuplicateSavedPreset(item)}
                        className="p-1 rounded hover:bg-white/10 text-txt-secondary hover:text-sky-300"
                        title="Duplicate preset"
                      >
                        <CopyPlus size={12} />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteSavedPreset(item)}
                        className="p-1 rounded hover:bg-rose-500/20 text-txt-secondary hover:text-rose-400"
                        title="Delete preset"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={handleRestoreDefaultTemplates}
              className="w-full py-1.5 rounded-lg border border-border hover:border-txt-secondary text-[11px] text-txt-secondary hover:text-txt-primary transition-colors"
            >
              Restore Original Default Presets
            </button>
          </div>
        </section>

        {/* CENTER COLUMN: Live Preview Stage + Transition & Persistent Score Strip Settings (5 cols) */}
        <section className="lg:col-span-5 space-y-5">
          {/* Preview Box */}
          <div className="rounded-2xl bg-surface-card border border-border p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded bg-sky-500/20 border border-sky-400/40 text-sky-300 font-mono text-[10px] font-bold uppercase">
                  STUDIO PREVIEW (DOES NOT AFFECT LIVE /ground)
                </span>
              </div>
              <div className="flex items-center gap-1.5 flex-wrap">
                {(
                  [
                    [800, 600, "800×600"],
                    [1280, 720, "16:9"],
                    [1080, 1080, "1:1"],
                  ] as const
                ).map(([w, h, lbl]) => (
                  <button
                    key={lbl}
                    type="button"
                    onClick={() => setPreviewRatio({ w, h })}
                    className={clsx(
                      "px-2 py-0.5 rounded border text-[10px] font-mono",
                      effectiveW === w && effectiveH === h
                        ? "bg-emerald-500/20 border-emerald-400 text-emerald-300 font-bold"
                        : "border-border text-txt-secondary hover:text-txt-primary"
                    )}
                  >
                    {lbl}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setFullscreenPreview(true)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-surface-secondary border border-border hover:border-gold text-[11px] text-txt-primary"
                >
                  <Maximize2 size={12} /> Fullscreen
                </button>
              </div>
            </div>

            <div
              className="w-full mx-auto rounded-xl overflow-hidden border border-slate-300/30 shadow-2xl bg-[#050c1d]"
              style={{
                aspectRatio: `${effectiveW} / ${effectiveH}`,
                maxWidth: effectiveW <= effectiveH ? `${Math.max(320, Math.round(460 * (effectiveW / Math.max(1, effectiveH))))}px` : undefined,
              }}
            >
              <GroundPresetStage
                studioState={previewStudioState}
                width={effectiveW}
                height={effectiveH}
                groundMode={groundCfg.ground_mode}
                matches={matches}
                innings={innings}
                balls={balls}
                teams={teams}
                allPlayers={players}
                featuredMatch={featuredMatch}
                showSponsor={groundCfg.show_sponsor}
                sponsorName={groundCfg.sponsor_name}
                sponsorTagline={groundCfg.sponsor_tagline}
                sponsorLogoUrl={groundCfg.sponsor_logo_url}
                tickerText={groundCfg.ticker_text}
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-txt-secondary">
              <span>
                Aspect: <strong className="font-mono text-txt-primary">{effectiveW}×{effectiveH}</strong>
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPreviewTransitionId(`replay-prev-${Date.now()}`)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-border hover:border-sky-400 text-sky-300"
                >
                  <Play size={11} /> Test Animation
                </button>
                <button
                  type="button"
                  onClick={() => handleApplyToDisplay()}
                  disabled={publishing}
                  className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold"
                >
                  <Sparkles size={11} /> Publish This to /ground
                </button>
              </div>
            </div>
          </div>

          {/* Transitions & Auto-Return Controls */}
          <div className="rounded-2xl bg-surface-card border border-border p-4 space-y-4">
            <h2 className="font-display text-lg tracking-wider text-gold flex items-center gap-2">
              <Flame size={16} /> TRANSITIONS & RETURN TIMING
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-txt-secondary uppercase tracking-wider mb-1">
                  Entry Animation / Transition
                </label>
                <select
                  value={draftConfig.animation}
                  onChange={(e) =>
                    updateDraft({ animation: e.target.value as GroundTransitionType })
                  }
                  disabled={draftIsDefault}
                  className="w-full px-3 py-2 rounded-xl bg-surface-secondary border border-border text-xs text-txt-primary disabled:opacity-50"
                >
                  {GROUND_TRANSITION_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] text-txt-secondary uppercase tracking-wider mb-1">
                  Transition Speed ({draftConfig.transitionDurationMs}ms)
                </label>
                <input
                  type="range"
                  min={250}
                  max={1400}
                  step={50}
                  value={draftConfig.transitionDurationMs}
                  onChange={(e) =>
                    updateDraft({ transitionDurationMs: Number(e.target.value) })
                  }
                  disabled={draftIsDefault}
                  className="w-full accent-[#009270]"
                />
              </div>
            </div>

            <div className="space-y-2">
              <label className="block text-[11px] text-txt-secondary uppercase tracking-wider">
                Return Behaviour After Publishing
              </label>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    ["manual", "Manual Return"],
                    ["auto", "Auto-Return"],
                    ["keep", "Keep Until Next"],
                  ] as const
                ).map(([mode, lbl]) => (
                  <button
                    key={mode}
                    type="button"
                    disabled={draftIsDefault}
                    onClick={() => updateDraft({ returnBehavior: mode as GroundReturnBehavior })}
                    className={clsx(
                      "px-2.5 py-2 rounded-xl border text-xs font-semibold transition-colors disabled:opacity-40",
                      draftConfig.returnBehavior === mode
                        ? "bg-emerald-500/20 border-emerald-400 text-emerald-300"
                        : "bg-surface-secondary border-border text-txt-secondary hover:text-txt-primary"
                    )}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
              {draftConfig.returnBehavior === "auto" && !draftIsDefault && (
                <div className="flex items-center gap-3 pt-1">
                  <label className="text-xs text-txt-secondary">Auto-return after:</label>
                  <input
                    type="number"
                    min={3}
                    max={180}
                    value={draftConfig.autoReturnSeconds}
                    onChange={(e) =>
                      updateDraft({
                        autoReturnSeconds: Math.max(3, Math.min(180, Number(e.target.value) || 8)),
                      })
                    }
                    className="w-20 px-2.5 py-1 rounded-lg bg-surface-secondary border border-border text-xs font-mono text-txt-primary"
                  />
                  <span className="text-xs text-txt-secondary">seconds</span>
                </div>
              )}
            </div>
          </div>

          {/* Persistent Live Score Strip Controls */}
          <div className="rounded-2xl bg-surface-card border border-border p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-lg tracking-wider text-gold flex items-center gap-2">
                <ShieldCheck size={16} /> PERSISTENT LIVE SCORE STRIP
              </h2>
              <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-mono text-[10px] font-bold">
                ALWAYS VISIBLE
              </span>
            </div>
            <p className="text-[11px] text-txt-secondary">
              Displays live <strong>RUNS | WICKETS | OVERS</strong> continuously from the scoring engine across every special preset and transition. Cannot be hidden during operation.
            </p>
            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label className="block text-[10px] text-txt-secondary uppercase mb-1">Position</label>
                <select
                  value={draftConfig.scoreStrip.position}
                  onChange={(e) =>
                    updateStrip({ position: e.target.value as LiveScoreStripPosition })
                  }
                  className="w-full px-2.5 py-1.5 rounded-lg bg-surface-secondary border border-border text-xs text-txt-primary"
                >
                  <option value="bottom">Bottom</option>
                  <option value="top">Top</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] text-txt-secondary uppercase mb-1">Size</label>
                <select
                  value={draftConfig.scoreStrip.size}
                  onChange={(e) => updateStrip({ size: e.target.value as LiveScoreStripSize })}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-surface-secondary border border-border text-xs text-txt-primary"
                >
                  <option value="compact">Compact</option>
                  <option value="standard">Standard</option>
                  <option value="large">Large</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] text-txt-secondary uppercase mb-1">Theme</label>
                <select
                  value={draftConfig.scoreStrip.theme}
                  onChange={(e) => updateStrip({ theme: e.target.value as LiveScoreStripTheme })}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-surface-secondary border border-border text-xs text-txt-primary"
                >
                  <option value="stadium_dark">Stadium Dark</option>
                  <option value="cricbuzz_emerald">Cricbuzz Emerald</option>
                  <option value="clean_white">Clean White</option>
                </select>
              </div>
            </div>
          </div>
        </section>

        {/* RIGHT COLUMN: Customisation Panel — Text, Appearance & Assets (4 cols) */}
        <section className="lg:col-span-4 space-y-5">
          {draftIsDefault ? (
            <div className="rounded-2xl bg-surface-card border border-emerald-500/40 p-5 space-y-3">
              <h2 className="font-display text-xl tracking-wider text-emerald-400">
                ORIGINAL DEFAULT DISPLAY PROTECTED
              </h2>
              <p className="text-xs text-txt-secondary leading-relaxed">
                The <strong>Default Display</strong> preserves the exact original{" "}
                <code className="font-mono text-txt-primary">/ground</code> scoreboard layout, typography, colors, and OBS compatibility. To edit a custom announcement or celebration, select any special preset on the left.
              </p>
              <button
                type="button"
                onClick={() => handleReturnToDefault("Original Default Display is active")}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#009270] hover:bg-[#007a5e] text-white text-xs font-bold"
              >
                <RotateCcw size={13} /> Activate Default Display on /ground
              </button>
            </div>
          ) : (
            <>
              {/* Text Controls */}
              <div className="rounded-2xl bg-surface-card border border-border p-4 space-y-3">
                <h2 className="font-display text-lg tracking-wider text-gold flex items-center gap-2">
                  <Type size={16} /> TEXT & MATCH CONTENT
                </h2>

                <div className="space-y-2.5">
                  <div>
                    <label className="block text-[11px] text-txt-secondary mb-1">Main Heading</label>
                    <input
                      type="text"
                      value={draftConfig.heading}
                      onChange={(e) => updateDraft({ heading: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl bg-surface-secondary border border-border text-sm font-bold text-txt-primary"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-txt-secondary mb-1">Subtitle</label>
                    <input
                      type="text"
                      value={draftConfig.subtitle}
                      onChange={(e) => updateDraft({ subtitle: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl bg-surface-secondary border border-border text-xs text-txt-primary"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] text-txt-secondary mb-1">Team Name</label>
                      <input
                        type="text"
                        value={draftConfig.teamName}
                        onChange={(e) => updateDraft({ teamName: e.target.value })}
                        className="w-full px-3 py-1.5 rounded-xl bg-surface-secondary border border-border text-xs text-txt-primary"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-txt-secondary mb-1">
                        Opponent / Second Team
                      </label>
                      <input
                        type="text"
                        value={draftConfig.opponentName}
                        onChange={(e) => updateDraft({ opponentName: e.target.value })}
                        className="w-full px-3 py-1.5 rounded-xl bg-surface-secondary border border-border text-xs text-txt-primary"
                      />
                    </div>
                  </div>

                  {draftConfig.presetId === "match_target" && (
                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <label className="block text-[11px] text-txt-secondary mb-1">
                          Target Runs
                        </label>
                        <input
                          type="number"
                          value={draftConfig.targetRuns}
                          onChange={(e) =>
                            updateDraft({ targetRuns: Math.max(0, Number(e.target.value) || 0) })
                          }
                          className="w-full px-2.5 py-1.5 rounded-xl bg-surface-secondary border border-border text-sm font-mono font-bold text-txt-primary"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-txt-secondary mb-1">
                          Required Runs
                        </label>
                        <input
                          type="number"
                          value={draftConfig.requiredRuns}
                          onChange={(e) =>
                            updateDraft({ requiredRuns: Math.max(0, Number(e.target.value) || 0) })
                          }
                          className="w-full px-2.5 py-1.5 rounded-xl bg-surface-secondary border border-border text-sm font-mono font-bold text-txt-primary"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-txt-secondary mb-1">
                          Balls Left
                        </label>
                        <input
                          type="number"
                          value={draftConfig.ballsRemaining}
                          onChange={(e) =>
                            updateDraft({
                              ballsRemaining: Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                          className="w-full px-2.5 py-1.5 rounded-xl bg-surface-secondary border border-border text-sm font-mono font-bold text-txt-primary"
                        />
                      </div>
                    </div>
                  )}

                  {(draftConfig.presetId === "big_six" ||
                    draftConfig.presetId === "wicket" ||
                    draftConfig.presetId === "milestone") && (
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[11px] text-txt-secondary mb-1">
                          Player Name
                        </label>
                        <input
                          type="text"
                          value={draftConfig.playerName}
                          onChange={(e) => updateDraft({ playerName: e.target.value })}
                          className="w-full px-3 py-1.5 rounded-xl bg-surface-secondary border border-border text-xs text-txt-primary"
                        />
                      </div>
                      {draftConfig.presetId === "wicket" ? (
                        <div>
                          <label className="block text-[11px] text-txt-secondary mb-1">
                            Dismissal Info
                          </label>
                          <input
                            type="text"
                            value={draftConfig.dismissalText}
                            onChange={(e) => updateDraft({ dismissalText: e.target.value })}
                            className="w-full px-3 py-1.5 rounded-xl bg-surface-secondary border border-border text-xs text-txt-primary"
                          />
                        </div>
                      ) : draftConfig.presetId === "milestone" ? (
                        <div className="grid grid-cols-2 gap-1.5">
                          <div>
                            <label className="block text-[11px] text-txt-secondary mb-1">Runs</label>
                            <input
                              type="number"
                              value={draftConfig.milestoneRuns}
                              onChange={(e) =>
                                updateDraft({ milestoneRuns: Number(e.target.value) || 0 })
                              }
                              className="w-full px-2 py-1.5 rounded-xl bg-surface-secondary border border-border text-xs font-mono text-txt-primary"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] text-txt-secondary mb-1">Balls</label>
                            <input
                              type="number"
                              value={draftConfig.milestoneBalls}
                              onChange={(e) =>
                                updateDraft({ milestoneBalls: Number(e.target.value) || 0 })
                              }
                              className="w-full px-2 py-1.5 rounded-xl bg-surface-secondary border border-border text-xs font-mono text-txt-primary"
                            />
                          </div>
                        </div>
                      ) : null}
                    </div>
                  )}

                  {draftConfig.presetId === "starting_soon" && (
                    <div>
                      <label className="block text-[11px] text-txt-secondary mb-1">
                        Countdown Timer (seconds)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={7200}
                        value={draftConfig.countdownSeconds}
                        onChange={(e) =>
                          updateDraft({ countdownSeconds: Math.max(0, Number(e.target.value) || 0) })
                        }
                        className="w-full px-3 py-1.5 rounded-xl bg-surface-secondary border border-border text-xs font-mono text-txt-primary"
                      />
                    </div>
                  )}

                  <div>
                    <label className="block text-[11px] text-txt-secondary mb-1">
                      Custom Text / Banner Note
                    </label>
                    <input
                      type="text"
                      value={draftConfig.customText}
                      onChange={(e) => updateDraft({ customText: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl bg-surface-secondary border border-border text-xs text-txt-primary"
                    />
                  </div>
                </div>
              </div>

              {/* Appearance & Typography */}
              <div className="rounded-2xl bg-surface-card border border-border p-4 space-y-3">
                <h2 className="font-display text-lg tracking-wider text-gold flex items-center gap-2">
                  <Palette size={16} /> APPEARANCE & STYLE
                </h2>

                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[10px] text-txt-secondary uppercase mb-1">
                      Background
                    </label>
                    <div className="flex items-center gap-1.5 bg-surface-secondary border border-border rounded-lg p-1">
                      <input
                        type="color"
                        value={draftConfig.bgColor}
                        onChange={(e) => updateDraft({ bgColor: e.target.value })}
                        className="w-7 h-7 rounded cursor-pointer border-0 bg-transparent"
                      />
                      <span className="font-mono text-[10px] text-txt-primary truncate">
                        {draftConfig.bgColor}
                      </span>
                    </div>
                  </div>
                  <div>
                    <label className="block text-[10px] text-txt-secondary uppercase mb-1">
                      Text Color
                    </label>
                    <div className="flex items-center gap-1.5 bg-surface-secondary border border-border rounded-lg p-1">
                      <input
                        type="color"
                        value={draftConfig.textColor}
                        onChange={(e) => updateDraft({ textColor: e.target.value })}
                        className="w-7 h-7 rounded cursor-pointer border-0 bg-transparent"
                      />
                      <span className="font-mono text-[10px] text-txt-primary truncate">
                        {draftConfig.textColor}
                      </span>
                    </div>
                  </div>
                  <div>
                    <label className="block text-[10px] text-txt-secondary uppercase mb-1">
                      Accent
                    </label>
                    <div className="flex items-center gap-1.5 bg-surface-secondary border border-border rounded-lg p-1">
                      <input
                        type="color"
                        value={draftConfig.accentColor}
                        onChange={(e) => updateDraft({ accentColor: e.target.value })}
                        className="w-7 h-7 rounded cursor-pointer border-0 bg-transparent"
                      />
                      <span className="font-mono text-[10px] text-txt-primary truncate">
                        {draftConfig.accentColor}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[10px] text-txt-secondary uppercase mb-1">
                      Font Style
                    </label>
                    <select
                      value={draftConfig.fontStyle}
                      onChange={(e) =>
                        updateDraft({ fontStyle: e.target.value as GroundFontStyle })
                      }
                      className="w-full px-2 py-1.5 rounded-lg bg-surface-secondary border border-border text-xs text-txt-primary"
                    >
                      <option value="display">Display</option>
                      <option value="body">Clean Sans</option>
                      <option value="mono">Mono LED</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] text-txt-secondary uppercase mb-1">
                      Font Size
                    </label>
                    <select
                      value={draftConfig.fontSize}
                      onChange={(e) =>
                        updateDraft({ fontSize: e.target.value as GroundFontSize })
                      }
                      className="w-full px-2 py-1.5 rounded-lg bg-surface-secondary border border-border text-xs text-txt-primary"
                    >
                      <option value="normal">Normal</option>
                      <option value="large">Large</option>
                      <option value="xlarge">XL Impact</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] text-txt-secondary uppercase mb-1">
                      Alignment
                    </label>
                    <select
                      value={draftConfig.textAlign}
                      onChange={(e) =>
                        updateDraft({ textAlign: e.target.value as GroundTextAlign })
                      }
                      className="w-full px-2 py-1.5 rounded-lg bg-surface-secondary border border-border text-xs text-txt-primary"
                    >
                      <option value="center">Center</option>
                      <option value="left">Left</option>
                      <option value="right">Right</option>
                    </select>
                  </div>
                </div>

                <label className="flex items-center justify-between p-2.5 rounded-xl bg-surface-secondary border border-border cursor-pointer">
                  <span className="text-xs font-medium text-txt-primary">
                    Animated Stadium Radial & Shimmer Backdrop
                  </span>
                  <input
                    type="checkbox"
                    checked={draftConfig.animatedBackground}
                    onChange={(e) => updateDraft({ animatedBackground: e.target.checked })}
                    className="accent-[#009270] w-4 h-4"
                  />
                </label>
              </div>

              {/* Logo & Background Image Upload */}
              <div className="rounded-2xl bg-surface-card border border-border p-4 space-y-3">
                <h2 className="font-display text-lg tracking-wider text-gold flex items-center gap-2">
                  <ImageIcon size={16} /> LOGO & BACKGROUND ASSETS
                </h2>

                <div className="grid grid-cols-2 gap-2.5">
                  <div className="p-2.5 rounded-xl bg-surface-secondary border border-border space-y-2">
                    <div className="text-[11px] font-semibold text-txt-primary">Team / Event Logo</div>
                    <input
                      ref={logoInputRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => handleImageUpload(e, "logoUrl")}
                    />
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => logoInputRef.current?.click()}
                        className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 rounded-lg bg-[#009270] hover:bg-[#007a5e] text-white text-[11px] font-bold"
                      >
                        <Upload size={11} /> Upload
                      </button>
                      {draftConfig.logoUrl && (
                        <button
                          type="button"
                          onClick={() => updateDraft({ logoUrl: null })}
                          className="p-1.5 rounded-lg border border-border hover:border-rose-400 text-rose-400"
                          title="Remove logo"
                        >
                          <Trash2 size={12} />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="p-2.5 rounded-xl bg-surface-secondary border border-border space-y-2">
                    <div className="text-[11px] font-semibold text-txt-primary">Background Image</div>
                    <input
                      ref={bgInputRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => handleImageUpload(e, "bgImageUrl")}
                    />
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => bgInputRef.current?.click()}
                        className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 rounded-lg bg-[#009270] hover:bg-[#007a5e] text-white text-[11px] font-bold"
                      >
                        <Upload size={11} /> Upload
                      </button>
                      {draftConfig.bgImageUrl && (
                        <button
                          type="button"
                          onClick={() => updateDraft({ bgImageUrl: null })}
                          className="p-1.5 rounded-lg border border-border hover:border-rose-400 text-rose-400"
                          title="Remove background image"
                        >
                          <Trash2 size={12} />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </>
          )}

          {/* OBS / Ground Link Card */}
          <div className="rounded-2xl bg-surface-card border border-border p-4 space-y-2">
            <div className="text-xs font-bold text-txt-primary flex items-center justify-between">
              <span>Ground LED & OBS Browser URL</span>
              <span className="font-mono text-[10px] text-emerald-400">/ground</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const url = `${window.location.origin}/ground`;
                  navigator.clipboard.writeText(url);
                  toast.success(`Copied ${url}`);
                }}
                className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 rounded-xl border border-border hover:border-gold text-xs text-txt-primary"
              >
                <Copy size={13} /> Copy /ground URL
              </button>
              <Link
                href="/ground"
                target="_blank"
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-surface-secondary border border-border hover:border-emerald-400 text-xs text-emerald-300"
              >
                Open Live <Tv size={13} />
              </Link>
            </div>
          </div>
        </section>
      </main>

      {/* Fullscreen Preview Modal */}
      {fullscreenPreview && (
        <div className="fixed inset-0 z-50 bg-black/95 flex flex-col items-center justify-center p-4">
          <div className="w-full max-w-6xl flex items-center justify-between mb-3 px-2">
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-1 rounded bg-sky-500/20 border border-sky-400 text-sky-300 font-mono text-xs font-bold">
                FULLSCREEN PREVIEW ({effectiveW}×{effectiveH}) — NOT LIVE ON GROUND
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPreviewTransitionId(`fs-replay-${Date.now()}`)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-600 text-slate-200 hover:border-gold text-xs"
              >
                <Play size={13} /> Replay Animation
              </button>
              <button
                type="button"
                onClick={async () => {
                  await handleApplyToDisplay();
                  setFullscreenPreview(false);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs"
              >
                <Sparkles size={13} /> Apply to Display
              </button>
              <button
                type="button"
                onClick={() => setFullscreenPreview(false)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold"
              >
                <X size={14} /> Close
              </button>
            </div>
          </div>
          <div
            className="w-full max-w-6xl max-h-[82vh] rounded-2xl overflow-hidden border border-slate-700 shadow-2xl"
            style={{ aspectRatio: `${effectiveW} / ${effectiveH}` }}
          >
            <GroundPresetStage
              studioState={previewStudioState}
              width={effectiveW}
              height={effectiveH}
              groundMode={groundCfg.ground_mode}
              matches={matches}
              innings={innings}
              balls={balls}
              teams={teams}
              allPlayers={players}
              featuredMatch={featuredMatch}
              showSponsor={groundCfg.show_sponsor}
              sponsorName={groundCfg.sponsor_name}
              sponsorTagline={groundCfg.sponsor_tagline}
              sponsorLogoUrl={groundCfg.sponsor_logo_url}
              tickerText={groundCfg.ticker_text}
            />
          </div>
        </div>
      )}
    </div>
  );
}
