"use client";

import { Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ShieldAlert, Radio } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useRealtime } from "@/lib/useRealtime";
import { useAuctionState } from "@/lib/useAuctionState";
import { useAuctionOutcome } from "@/lib/useAuctionOutcome";
import BroadcastOverlayView from "@/components/BroadcastOverlayView";
import type { BroadcastMode, BroadcastSettings, Player } from "@/types";

function ObsOverlayInner() {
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
  const [allPlayers, setAllPlayers] = useState<Player[]>([]);
  const overlayInFlightRef = useRef(false);
  const overlayPlayersInFlightRef = useRef(false);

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

  // Enforce 100% transparent html & body for OBS Browser Source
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

  const verifyAndFetchOverlay = useCallback(async () => {
    if (!token) {
      setAuthorized(false);
      setBroadcastSettings(null);
      setAuthError("Missing OBS Overlay access token");
      setChecking(false);
      return;
    }
    if (overlayInFlightRef.current) return;
    overlayInFlightRef.current = true;
    try {
      const { data, error } = await supabase.rpc("get_obs_overlay_payload", {
        p_token: token,
      });

      if (error || !data?.authorized || !data?.settings) {
        setAuthorized(false);
        setBroadcastSettings(null);
        setAuthError(
          data?.error || error?.message || "OBS Overlay access denied or revoked"
        );
        setChecking(false);
        return;
      }

      setAuthorized(true);
      setAuthError(null);
      setBroadcastSettings(data.settings as BroadcastSettings);
      setChecking(false);
    } finally {
      overlayInFlightRef.current = false;
    }
  }, [token]);

  useRealtime("broadcast_settings", verifyAndFetchOverlay);

  useEffect(() => {
    verifyAndFetchOverlay();
    const interval = setInterval(verifyAndFetchOverlay, 10000);
    return () => clearInterval(interval);
  }, [verifyAndFetchOverlay]);

  const fetchOverlayPlayers = useCallback(async () => {
    if (!authorized) {
      setAllPlayers([]);
      return;
    }
    if (overlayPlayersInFlightRef.current) return;
    overlayPlayersInFlightRef.current = true;
    try {
      const { data } = await supabase
        .from("players")
        .select("id, name, role, status, sold_to, sold_price, auction_round, photo_url, batting_style, bowling_style, stats");
      if (data) setAllPlayers(data as Player[]);
    } finally {
      overlayPlayersInFlightRef.current = false;
    }
  }, [authorized]);

  useRealtime("players", fetchOverlayPlayers);

  useEffect(() => {
    fetchOverlayPlayers();
    if (!authorized) return;
    const interval = setInterval(fetchOverlayPlayers, 30000);
    return () => clearInterval(interval);
  }, [authorized, fetchOverlayPlayers]);

  if (checking) {
    return (
      <div className="w-screen h-screen bg-transparent flex items-end justify-end p-6 pointer-events-none">
        <div
          className="inline-flex items-center gap-2.5 px-4 py-2 rounded-full border border-border text-xs font-mono text-txt-secondary"
          style={{ backgroundColor: "rgba(20, 29, 49, 0.94)" }}
        >
          <Radio size={14} className="text-gold animate-pulse" />
          Connecting OBS Overlay...
        </div>
      </div>
    );
  }

  if (!authorized || !broadcastSettings) {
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
            OBS OVERLAY LOCKED
          </h1>
          <p className="text-sm text-txt-secondary">
            {authError || "Unauthorized access. A valid OBS Overlay URL token from Admin Settings is required."}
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
      <BroadcastOverlayView
        broadcastSettings={effectiveBroadcastSettings}
        auctionState={auctionState}
        auctionSettings={auctionSettings}
        currentPlayer={currentPlayer}
        bids={bids}
        teams={teams}
        allPlayers={allPlayers}
        outcome={outcome}
      />
    </div>
  );
}

export default function ObsOverlayPage() {
  return (
    <Suspense
      fallback={
        <div className="w-screen h-screen bg-transparent flex items-end justify-end p-6 text-txt-secondary text-xs font-mono">
          Loading OBS Overlay...
        </div>
      }
    >
      <ObsOverlayInner />
    </Suspense>
  );
}
