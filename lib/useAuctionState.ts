"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { supabase } from "./supabase";
import { useRealtime } from "./useRealtime";
import type { AuctionState, AuctionSettings, Player, Bid, Team } from "@/types";

const AUCTION_POLL_INTERVAL_MS = 2000;

interface UseAuctionStateOptions {
  /** Set false on cricket-only broadcast overlays so auction tables aren't polled every second */
  auctionActive?: boolean;
}

interface UseAuctionStateReturn {
  auctionState: AuctionState | null;
  settings: AuctionSettings | null;
  currentPlayer: Player | null;
  bids: Bid[];
  teams: Team[];
  isLoading: boolean;
  refetch: () => void;
}

export function useAuctionState(
  options?: UseAuctionStateOptions
): UseAuctionStateReturn {
  const auctionActive = options?.auctionActive ?? true;

  const [auctionState, setAuctionState] = useState<AuctionState | null>(null);
  const [settings, setSettings] = useState<AuctionSettings | null>(null);
  const [currentPlayer, setCurrentPlayer] = useState<Player | null>(null);
  const [bids, setBids] = useState<Bid[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const pollingRef = useRef(false);

  const fetchTeams = useCallback(async () => {
    const { data } = await supabase
      .from("teams")
      .select("id, name, primary_color, budget, budget_remaining, captain_name, logo_url, created_at")
      .order("budget_remaining", { ascending: false });
    if (data) setTeams(data as Team[]);
  }, []);

  const pollAll = useCallback(async () => {
    if (pollingRef.current) return;
    pollingRef.current = true;

    try {
      if (!auctionActive) {
        await fetchTeams();
        return;
      }

      const [stateRes, settingsRes, teamsRes] = await Promise.all([
        supabase.from("auction_state").select("*").eq("id", 1).single(),
        supabase.from("auction_settings").select("*").eq("id", 1).single(),
        supabase
          .from("teams")
          .select("id, name, primary_color, budget, budget_remaining, captain_name, logo_url, created_at")
          .order("budget_remaining", { ascending: false }),
      ]);

      if (stateRes.data) setAuctionState(stateRes.data);
      if (settingsRes.data) setSettings(settingsRes.data);
      if (teamsRes.data) setTeams(teamsRes.data as Team[]);

      const playerId = stateRes.data?.current_player_id;
      if (playerId) {
        const [playerRes, bidsRes] = await Promise.all([
          supabase.from("players").select("*").eq("id", playerId).single(),
          supabase
            .from("bids")
            .select("*, team:teams(id, name, primary_color, logo_url)")
            .eq("player_id", playerId)
            .order("created_at", { ascending: false }),
        ]);
        if (playerRes.data) setCurrentPlayer(playerRes.data);
        if (bidsRes.data) setBids(bidsRes.data);
      } else {
        setCurrentPlayer(null);
        setBids([]);
      }
    } finally {
      pollingRef.current = false;
    }
  }, [auctionActive, fetchTeams]);

  // Initial load
  useEffect(() => {
    const init = async () => {
      setIsLoading(true);
      await pollAll();
      setIsLoading(false);
    };
    init();
  }, [pollAll]);

  // Keep teams fresh via Realtime even when auction polling is off
  useRealtime("teams", fetchTeams);

  // Poll auction state only when auction mode is active
  useEffect(() => {
    if (!auctionActive) return;
    const interval = setInterval(pollAll, AUCTION_POLL_INTERVAL_MS);
    return () => clearInterval(interval);
  }, [auctionActive, pollAll]);

  return {
    auctionState,
    settings,
    currentPlayer,
    bids,
    teams,
    isLoading,
    refetch: pollAll,
  };
}
