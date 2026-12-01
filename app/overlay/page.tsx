"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ShieldAlert, Radio } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useAuctionState } from "@/lib/useAuctionState";
import { useAuctionOutcome } from "@/lib/useAuctionOutcome";
import BroadcastOverlayView from "@/components/BroadcastOverlayView";
import type { BroadcastSettings, Player } from "@/types";

function ObsOverlayInner() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token")?.trim() ?? "";

  const { auctionState, settings: auctionSettings, currentPlayer, bids, teams } =
    useAuctionState();
  const { outcome } = useAuctionOutcome(auctionState?.current_player_id, teams);

  const [checking, setChecking] = useState(true);
  const [authorized, setAuthorized] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [broadcastSettings, setBroadcastSettings] = useState<BroadcastSettings | null>(
    null
  );
  const [allPlayers, setAllPlayers] = useState<Player[]>([]);

  const verifyAndFetchOverlay = useCallback(async () => {
    if (!token) {
      setAuthorized(false);
      setBroadcastSettings(null);
      setAuthError("Missing OBS Overlay access token");
      setChecking(false);
      return;
    }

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
  }, [token]);

  useEffect(() => {
    verifyAndFetchOverlay();
    const interval = setInterval(verifyAndFetchOverlay, 3000);
    return () => clearInterval(interval);
  }, [verifyAndFetchOverlay]);

  useEffect(() => {
    if (!authorized) {
      setAllPlayers([]);
      return;
    }
    const fetchPlayers = async () => {
      const { data } = await supabase
        .from("players")
        .select("id, name, role, status, sold_to, sold_price, auction_round");
      if (data) setAllPlayers(data as Player[]);
    };
    fetchPlayers();
    const interval = setInterval(fetchPlayers, 2500);
    return () => clearInterval(interval);
  }, [authorized]);

  if (checking) {
    return (
      <div className="w-screen h-screen bg-surface-primary flex items-center justify-center text-txt-secondary">
        <div className="flex items-center gap-3 text-sm font-mono">
          <Radio size={18} className="text-gold animate-pulse" />
          Verifying OBS Overlay access...
        </div>
      </div>
    );
  }

  if (!authorized || !broadcastSettings) {
    return (
      <div className="w-screen h-screen bg-surface-primary flex items-center justify-center p-6 text-white">
        <div className="max-w-md w-full bg-surface-card border border-accent-red/50 rounded-2xl p-8 text-center space-y-3">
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

  return (
    <div className="w-screen h-screen overflow-hidden">
      <BroadcastOverlayView
        broadcastSettings={broadcastSettings}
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
        <div className="w-screen h-screen bg-surface-primary flex items-center justify-center text-txt-secondary text-sm font-mono">
          Loading OBS Overlay...
        </div>
      }
    >
      <ObsOverlayInner />
    </Suspense>
  );
}
