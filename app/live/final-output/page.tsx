"use client";

import { Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Radio, ShieldAlert } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useRealtime } from "@/lib/useRealtime";
import { useAuctionState } from "@/lib/useAuctionState";
import { useAuctionOutcome } from "@/lib/useAuctionOutcome";
import { getEffectiveIceServers } from "@/lib/cameraLayouts";
import { useCameraViewer } from "@/lib/cameraWebRTC";
import CombinedBroadcastStage from "@/components/CombinedBroadcastStage";
import type {
  BroadcastMode,
  BroadcastSettings,
  CameraBroadcastConfig,
  CameraSlotState,
  Player,
} from "@/types";

function ObsFinalOutputInner() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token")?.trim() ?? "";
  const sceneOverride = (searchParams.get("scene")?.trim() || "") as BroadcastMode | "";
  const aiIdParam = searchParams.get("aiId")?.trim() || "";

  const [checking, setChecking] = useState(true);
  const [authorized, setAuthorized] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [broadcastSettings, setBroadcastSettings] = useState<BroadcastSettings | null>(
    null
  );
  const [cameraSlots, setCameraSlots] = useState<CameraSlotState[]>([]);
  const [cameraConfig, setCameraConfig] = useState<CameraBroadcastConfig | null>(null);
  const [allPlayers, setAllPlayers] = useState<Player[]>([]);
  const finalInFlightRef = useRef(false);
  const finalPlayersInFlightRef = useRef(false);

  const effMode = sceneOverride || broadcastSettings?.broadcast_mode;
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

  useLayoutEffect(() => {
    const html = document.documentElement;
    const body = document.body;
    html.classList.add("obs-overlay-mode");
    html.style.background = "rgba(0, 0, 0, 0)";
    body.style.background = "rgba(0, 0, 0, 0)";
    return () => {
      html.classList.remove("obs-overlay-mode");
      html.style.background = "";
      body.style.background = "";
    };
  }, []);

  const fetchFinalState = useCallback(async () => {
    if (!token) {
      setAuthorized(false);
      setAuthError("Missing OBS Final Output access token");
      setChecking(false);
      return;
    }
    if (finalInFlightRef.current) return;
    finalInFlightRef.current = true;
    try {
      const { data, error } = await supabase.rpc("get_obs_final_output_state", {
        p_obs_token: token,
      });

      if (error || !data?.authorized || !data?.broadcast_settings || !data?.camera_config) {
        setAuthorized(false);
        setBroadcastSettings(null);
        setCameraSlots([]);
        setCameraConfig(null);
        setAuthError(
          data?.error || error?.message || "OBS Final Output access denied or revoked"
        );
        setChecking(false);
        return;
      }

      setAuthorized(true);
      setAuthError(null);
      setBroadcastSettings(data.broadcast_settings as BroadcastSettings);
      setCameraSlots((data.camera_slots ?? []) as CameraSlotState[]);
      setCameraConfig(data.camera_config as CameraBroadcastConfig);
      setChecking(false);
    } finally {
      finalInFlightRef.current = false;
    }
  }, [token]);

  useRealtime("broadcast_settings", fetchFinalState);

  useEffect(() => {
    fetchFinalState();
    const interval = setInterval(fetchFinalState, 6000);
    return () => clearInterval(interval);
  }, [fetchFinalState]);

  const fetchFinalPlayers = useCallback(async () => {
    if (!authorized) {
      setAllPlayers([]);
      return;
    }
    if (finalPlayersInFlightRef.current) return;
    finalPlayersInFlightRef.current = true;
    try {
      const { data } = await supabase
        .from("players")
        .select("id, name, role, status, sold_to, sold_price, auction_round, photo_url, batting_style, bowling_style, stats");
      if (data) setAllPlayers(data as Player[]);
    } finally {
      finalPlayersInFlightRef.current = false;
    }
  }, [authorized]);

  useRealtime("players", fetchFinalPlayers);

  useEffect(() => {
    fetchFinalPlayers();
    if (!authorized) return;
    const interval = setInterval(fetchFinalPlayers, 30000);
    return () => clearInterval(interval);
  }, [authorized, fetchFinalPlayers]);

  const iceServers = useMemo(
    () => getEffectiveIceServers(cameraConfig?.ice_servers_json ?? null),
    [cameraConfig?.ice_servers_json]
  );

  const { streams } = useCameraViewer({
    slots: cameraSlots,
    enabled: authorized,
    iceServers,
    viewerPrefix: "obs-final",
  });

  if (checking) {
    return (
      <div className="w-screen h-screen bg-transparent flex items-end justify-end p-6 pointer-events-none">
        <div
          className="inline-flex items-center gap-2 px-4 py-2 rounded-full border border-border text-xs font-mono text-txt-secondary"
          style={{ backgroundColor: "rgba(11, 18, 34, 0.94)" }}
        >
          <Radio size={14} className="text-gold animate-pulse" />
          Connecting Final Broadcast Output...
        </div>
      </div>
    );
  }

  if (!authorized || !broadcastSettings || !cameraConfig) {
    return (
      <div className="w-screen h-screen bg-transparent flex items-center justify-center p-6 text-white">
        <div
          className="max-w-md w-full border border-accent-red/60 rounded-2xl p-8 text-center space-y-3 shadow-2xl"
          style={{ backgroundColor: "rgba(20, 29, 49, 0.96)" }}
        >
          <div className="w-14 h-14 mx-auto rounded-full bg-accent-red/15 flex items-center justify-center">
            <ShieldAlert size={28} className="text-accent-red" />
          </div>
          <h1 className="font-display text-2xl tracking-wider text-white">
            OBS FINAL OUTPUT LOCKED
          </h1>
          <p className="text-sm text-txt-secondary">
            {authError || "Use a valid OBS Broadcast URL from Admin Settings or Camera Studio."}
          </p>
        </div>
      </div>
    );
  }

  const matchedSavedAi = aiIdParam
    ? (broadcastSettings.ai_saved_windows ?? []).find((w) => w.id === aiIdParam) ?? null
    : null;
  const effectiveBroadcastSettings: BroadcastSettings = {
    ...broadcastSettings,
    ...(sceneOverride ? { broadcast_mode: sceneOverride } : {}),
    ...(matchedSavedAi ? { ai_window_spec: matchedSavedAi } : {}),
  };

  return (
    <div
      className="w-screen h-screen overflow-hidden"
      style={{ backgroundColor: "rgba(0, 0, 0, 0)" }}
    >
      <CombinedBroadcastStage
        broadcastSettings={effectiveBroadcastSettings}
        auctionState={auctionState}
        auctionSettings={auctionSettings}
        currentPlayer={currentPlayer}
        bids={bids}
        teams={teams}
        allPlayers={allPlayers}
        outcome={outcome}
        cameraSlots={cameraSlots}
        cameraConfig={cameraConfig}
        streams={streams}
        forceMuteAll={false}
        transparentOffline={true}
      />
    </div>
  );
}

export default function ObsFinalOutputPage() {
  return (
    <Suspense
      fallback={
        <div className="w-screen h-screen bg-transparent flex items-end justify-end p-6 text-xs font-mono text-txt-secondary">
          Loading Final Broadcast Output...
        </div>
      }
    >
      <ObsFinalOutputInner />
    </Suspense>
  );
}
