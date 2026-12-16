"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Maximize2, Monitor } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useLiveMatches } from "@/lib/useLiveMatchData";
import { useRealtime } from "@/lib/useRealtime";
import GroundPresetStage from "@/components/ground-studio/GroundPresetStage";
import {
  DEFAULT_GROUND_STUDIO_STATE,
  GROUND_STUDIO_LOCAL_CACHE_KEY,
  createDefaultPresetConfig,
  fetchGroundStudioLiveState,
  publishGroundStudioState,
  type GroundStudioLiveState,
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

const DEFAULT_GROUND: GroundSettingsPayload = {
  ground_width: 800,
  ground_height: 600,
  ground_mode: "stadium_scorecard",
  show_sponsor: false,
  sponsor_name: null,
  sponsor_tagline: null,
  sponsor_logo_url: null,
  ticker_text: null,
};

function GroundScorecardInner() {
  const searchParams = useSearchParams();
  const wParam = Number(searchParams.get("w") || "");
  const hParam = Number(searchParams.get("h") || "");
  const modeParam = (searchParams.get("mode")?.trim() || "") as GroundDisplayMode | "";

  const { matches, innings, balls, featuredMatch } = useLiveMatches(1500);
  const [teams, setTeams] = useState<Team[]>([]);
  const [players, setPlayers] = useState<Player[]>([]);
  const [groundCfg, setGroundCfg] = useState<GroundSettingsPayload>(DEFAULT_GROUND);

  const [localWidth, setLocalWidth] = useState<number | null>(
    Number.isFinite(wParam) && wParam >= 320 ? wParam : null
  );
  const [localHeight, setLocalHeight] = useState<number | null>(
    Number.isFinite(hParam) && hParam >= 240 ? hParam : null
  );
  const [localMode, setLocalMode] = useState<GroundDisplayMode | null>(modeParam || null);
  const [showHoverControls, setShowHoverControls] = useState(false);
  const [studioState, setStudioState] = useState<GroundStudioLiveState>(DEFAULT_GROUND_STUDIO_STATE);
  const [connectionLost, setConnectionLost] = useState(false);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const studioStateRef = useRef<GroundStudioLiveState>(DEFAULT_GROUND_STUDIO_STATE);
  const groundInFlightRef = useRef(false);

  useEffect(() => {
    studioStateRef.current = studioState;
  }, [studioState]);

  const revealHoverControls = useCallback(() => {
    setShowHoverControls(true);
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    hideTimerRef.current = setTimeout(() => {
      setShowHoverControls(false);
    }, 2500);
  }, []);

  useEffect(() => {
    return () => {
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    };
  }, []);

  const loadGroundData = useCallback(async () => {
    if (groundInFlightRef.current) return;
    groundInFlightRef.current = true;
    try {
      const [{ data: teamRows }, { data: playerRows }, { data: cfgData }] =
        await Promise.all([
          supabase.from("teams").select("id, name, primary_color, logo_url").order("name"),
          supabase
            .from("players")
            .select("id, name, role, status, sold_to, sold_price, auction_round, photo_url"),
          supabase.rpc("get_ground_display_settings"),
        ]);
      if (teamRows) setTeams(teamRows as Team[]);
      if (playerRows) setPlayers(playerRows as Player[]);
      if (cfgData) {
        setGroundCfg({
          ...DEFAULT_GROUND,
          ...(cfgData as Partial<GroundSettingsPayload>),
        });
      }
      setConnectionLost(false);
    } catch {
      setConnectionLost(true);
    } finally {
      groundInFlightRef.current = false;
    }
  }, []);

  const syncStudioState = useCallback(async () => {
    try {
      const remote = await fetchGroundStudioLiveState();
      if (
        remote.activePresetId !== "default_display" &&
        remote.returnBehavior === "auto" &&
        remote.autoReturnAt &&
        new Date(remote.autoReturnAt).getTime() <= Date.now()
      ) {
        const reverted: GroundStudioLiveState = {
          activePresetId: "default_display",
          activeSavedPresetId: null,
          config: {
            ...createDefaultPresetConfig("default_display"),
            scoreStrip: remote.config.scoreStrip,
          },
          transitionId: `auto-expired-${Date.now()}`,
          publishedAt: new Date().toISOString(),
          autoReturnAt: null,
          returnBehavior: "manual",
        };
        setStudioState(reverted);
        try {
          localStorage.setItem(GROUND_STUDIO_LOCAL_CACHE_KEY, JSON.stringify(reverted));
        } catch {
          // ignore storage quota errors
        }
        return;
      }

      setStudioState(remote);
      setConnectionLost(false);
      try {
        localStorage.setItem(GROUND_STUDIO_LOCAL_CACHE_KEY, JSON.stringify(remote));
      } catch {
        // ignore storage quota errors
      }
    } catch {
      setConnectionLost(true);
    }
  }, []);

  // Restore last active studio state immediately from cache, then sync remote
  useEffect(() => {
    try {
      const raw = localStorage.getItem(GROUND_STUDIO_LOCAL_CACHE_KEY);
      if (raw) {
        const cached = JSON.parse(raw) as GroundStudioLiveState;
        if (cached?.activePresetId && cached?.config) {
          setStudioState(cached);
        }
      }
    } catch {
      // ignore corrupted cache
    }
    syncStudioState();
  }, [syncStudioState]);

  // Realtime instant updates whenever Ground Studio publishes a preset
  // (listens to both app_config and broadcast_settings mirror signal for <100ms WebSocket updates)
  useRealtime("app_config", syncStudioState);
  useRealtime("broadcast_settings", syncStudioState);

  // Recover automatically when browser regains network connectivity
  useEffect(() => {
    const handleOnline = () => {
      setConnectionLost(false);
      loadGroundData();
      syncStudioState();
    };
    const handleOffline = () => setConnectionLost(true);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, [loadGroundData, syncStudioState]);

  // Auto-return timer when a special preset has duration expiry enabled
  useEffect(() => {
    if (
      studioState.activePresetId === "default_display" ||
      studioState.returnBehavior !== "auto" ||
      !studioState.autoReturnAt
    ) {
      return;
    }

    const msLeft = new Date(studioState.autoReturnAt).getTime() - Date.now();
    const delay = Math.max(0, msLeft);
    const timer = setTimeout(async () => {
      const reverted: GroundStudioLiveState = {
        activePresetId: "default_display",
        activeSavedPresetId: null,
        config: {
          ...createDefaultPresetConfig("default_display"),
          scoreStrip: studioStateRef.current.config.scoreStrip,
        },
        transitionId: `auto-return-${Date.now()}`,
        publishedAt: new Date().toISOString(),
        autoReturnAt: null,
        returnBehavior: "manual",
      };
      setStudioState(reverted);
      try {
        localStorage.setItem(GROUND_STUDIO_LOCAL_CACHE_KEY, JSON.stringify(reverted));
      } catch {
        // ignore
      }
      await publishGroundStudioState(reverted);
    }, delay);

    return () => clearTimeout(timer);
  }, [
    studioState.activePresetId,
    studioState.returnBehavior,
    studioState.autoReturnAt,
    studioState.transitionId,
  ]);

  useRealtime("broadcast_settings", loadGroundData);
  useRealtime("teams", loadGroundData);
  useRealtime("players", loadGroundData);

  useEffect(() => {
    loadGroundData();
    syncStudioState();
    const handleFocus = () => {
      loadGroundData();
      syncStudioState();
    };
    window.addEventListener("focus", handleFocus);
    const interval = setInterval(() => {
      if (typeof document === "undefined" || !document.hidden) {
        loadGroundData();
        syncStudioState();
      }
    }, 15000);
    return () => {
      window.removeEventListener("focus", handleFocus);
      clearInterval(interval);
    };
  }, [loadGroundData, syncStudioState]);

  const effectiveW = localWidth ?? groundCfg.ground_width ?? 800;
  const effectiveH = localHeight ?? groundCfg.ground_height ?? 600;
  const effectiveMode = localMode ?? groundCfg.ground_mode ?? "stadium_scorecard";

  // Broadcast Ground Display presence heartbeat so Ground Studio knows display is connected
  useEffect(() => {
    let active = true;
    const sendHeartbeat = async () => {
      if (!active || (typeof document !== "undefined" && document.hidden)) return;
      try {
        await supabase.from("app_config").upsert(
          {
            key: GROUND_HEARTBEAT_KEY,
            value: JSON.stringify({
              lastSeenAt: new Date().toISOString(),
              width: effectiveW,
              height: effectiveH,
              activePresetId: studioStateRef.current.activePresetId,
            }),
          },
          { onConflict: "key" }
        );
      } catch {
        // ignore transient errors
      }
    };
    sendHeartbeat();
    const beat = setInterval(sendHeartbeat, 15000);
    return () => {
      active = false;
      clearInterval(beat);
    };
  }, [effectiveW, effectiveH, studioState.activePresetId]);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  };

  return (
    <div
      className={`relative w-screen h-screen overflow-hidden ${
        studioState.activePresetId === "default_display" ? "bg-white" : "bg-[#050c1d]"
      }`}
      onMouseMove={revealHoverControls}
      onMouseLeave={() => setShowHoverControls(false)}
    >
      <GroundPresetStage
        studioState={studioState}
        width={effectiveW}
        height={effectiveH}
        groundMode={effectiveMode}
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

      {connectionLost && (
        <div className="fixed top-2 left-2 z-50 px-2.5 py-1 rounded-full bg-amber-950/90 border border-amber-400/50 text-amber-200 font-mono text-[10px] font-bold">
          RECONNECTING... SHOWING CACHED DISPLAY
        </div>
      )}

      {/* Discreet Bottom-Right Floating Ratio & Fullscreen Bar on Hover */}
      <div
        className={`fixed bottom-2.5 right-2.5 z-50 flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-950/90 border border-gold/40 text-xs transition-opacity duration-200 ${
          showHoverControls ? "opacity-100" : "opacity-0 pointer-events-none"
        }`}
      >
        <Monitor size={13} className="text-gold" />
        <span className="font-mono text-gold font-bold mr-1">
          {effectiveW}×{effectiveH}
        </span>
        {(
          [
            [800, 600, "800×600"],
            [1024, 768, "1024×768"],
            [1280, 720, "1280×720"],
            [1920, 1080, "1080p"],
          ] as const
        ).map(([w, h, lbl]) => (
          <button
            key={lbl}
            type="button"
            onClick={() => {
              setLocalWidth(w);
              setLocalHeight(h);
            }}
            className="px-2 py-0.5 rounded border border-border hover:border-gold text-slate-200 hover:text-gold font-mono text-[11px]"
          >
            {lbl}
          </button>
        ))}
        <button
          type="button"
          onClick={() => {
            setLocalWidth(null);
            setLocalHeight(null);
            setLocalMode(null);
          }}
          className="px-2 py-0.5 rounded border border-border hover:border-sky-400 text-sky-300 font-mono text-[11px]"
          title="Sync ratio & mode from Broadcast Control Room"
        >
          Sync
        </button>
        <button
          type="button"
          onClick={toggleFullscreen}
          className="p-1 rounded border border-border hover:border-gold text-slate-200 hover:text-gold"
          title="Fullscreen"
        >
          <Maximize2 size={12} />
        </button>
      </div>
    </div>
  );
}

export default function GroundScorecardPage() {
  return (
    <Suspense
      fallback={
        <div className="w-screen h-screen bg-white flex items-center justify-center text-slate-900 font-mono font-bold text-sm">
          Loading Live Ground Scorecard (800×600)...
        </div>
      }
    >
      <GroundScorecardInner />
    </Suspense>
  );
}
