"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Lock, Radio } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { getSession, setSession } from "@/lib/session";
import { useAuctionState } from "@/lib/useAuctionState";
import { useAuctionOutcome } from "@/lib/useAuctionOutcome";
import BroadcastOverlayView from "@/components/BroadcastOverlayView";
import type { BroadcastMode, BroadcastSettings, Player } from "@/types";

function BroadcastPopoutWindowInner() {
  const searchParams = useSearchParams();
  const sceneParam = (searchParams.get("scene")?.trim() || "") as BroadcastMode | "";
  const aiIdParam = searchParams.get("aiId")?.trim() || "";

  const { auctionState, settings: auctionSettings, currentPlayer, bids, teams } =
    useAuctionState();
  const { outcome } = useAuctionOutcome(auctionState?.current_player_id, teams);

  const [checking, setChecking] = useState(true);
  const [authorized, setAuthorized] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [broadcastSettings, setBroadcastSettings] = useState<BroadcastSettings | null>(
    null
  );
  const [allPlayers, setAllPlayers] = useState<Player[]>([]);

  const loadState = useCallback(async () => {
    const existingToken = getSession()?.broadcastToken ?? "";
    const { data: sessionData, error: sessionErr } = await supabase.rpc(
      "verify_broadcast_session",
      { p_session_token: existingToken }
    );

    if (sessionErr) {
      setErrorMsg("Unable to verify broadcast session.");
      setChecking(false);
      return;
    }

    if (!sessionData?.valid) {
      setAuthorized(false);
      setErrorMsg("Unlock Broadcast Control Room first to view this window.");
      setChecking(false);
      return;
    }

    let tokenToUse = existingToken;
    if (!tokenToUse && !sessionData?.protection_enabled) {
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

    if (!tokenToUse) {
      setAuthorized(false);
      setErrorMsg("Unlock Broadcast Control Room first to view this window.");
      setChecking(false);
      return;
    }

    const { data: cfgData, error: cfgErr } = await supabase.rpc(
      "get_broadcast_control_settings",
      { p_session_token: tokenToUse }
    );

    if (cfgErr || !cfgData?.authorized || !cfgData?.settings) {
      setAuthorized(false);
      setErrorMsg("Session expired. Unlock Broadcast Control Room again.");
      setChecking(false);
      return;
    }

    setBroadcastSettings(cfgData.settings as BroadcastSettings);
    setAuthorized(true);
    setErrorMsg(null);
    setChecking(false);
  }, []);

  useEffect(() => {
    loadState();
    const interval = setInterval(loadState, 3000);
    return () => clearInterval(interval);
  }, [loadState]);

  useEffect(() => {
    if (!authorized) return;
    const loadPlayers = async () => {
      const { data } = await supabase
        .from("players")
        .select(
          "id, name, role, status, sold_to, sold_price, auction_round, photo_url, batting_style, bowling_style, stats"
        );
      if (data) setAllPlayers(data as Player[]);
    };
    loadPlayers();
    const interval = setInterval(loadPlayers, 3000);
    return () => clearInterval(interval);
  }, [authorized]);

  if (checking) {
    return (
      <div className="broadcast-dark-stage w-screen h-screen bg-surface-primary flex items-center justify-center text-slate-300 text-sm font-mono gap-2">
        <Radio size={16} className="text-gold animate-pulse" />
        Loading Broadcast Window...
      </div>
    );
  }

  if (!authorized || !broadcastSettings) {
    return (
      <div className="broadcast-dark-stage w-screen h-screen bg-surface-primary flex items-center justify-center p-6 text-white">
        <div className="max-w-md w-full bg-surface-card border border-gold/40 rounded-2xl p-7 text-center space-y-4">
          <Lock size={32} className="mx-auto text-gold" />
          <h1 className="font-display text-2xl tracking-wider text-gold">
            BROADCAST WINDOW LOCKED
          </h1>
          <p className="text-sm text-txt-secondary">
            {errorMsg || "Please unlock Broadcast Control Room to use separate broadcast windows."}
          </p>
          <Link
            href="/broadcast"
            className="inline-flex items-center justify-center px-5 py-2.5 rounded-xl bg-gold text-surface-primary font-display tracking-wider text-sm"
          >
            OPEN BROADCAST CONTROL ROOM
          </Link>
        </div>
      </div>
    );
  }

  const matchedSavedAi = aiIdParam
    ? (broadcastSettings.ai_saved_windows ?? []).find((w) => w.id === aiIdParam) ?? null
    : null;
  const effectiveSettings: BroadcastSettings = {
    ...broadcastSettings,
    ...(sceneParam ? { broadcast_mode: sceneParam } : {}),
    ...(matchedSavedAi ? { ai_window_spec: matchedSavedAi } : {}),
  };

  return (
    <div className="broadcast-dark-stage w-screen h-screen overflow-hidden bg-[#060b16]">
      <BroadcastOverlayView
        broadcastSettings={effectiveSettings}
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

export default function BroadcastPopoutWindowPage() {
  return (
    <Suspense
      fallback={
        <div className="w-screen h-screen bg-surface-primary flex items-center justify-center text-xs font-mono text-txt-secondary">
          Loading Broadcast Window...
        </div>
      }
    >
      <BroadcastPopoutWindowInner />
    </Suspense>
  );
}
