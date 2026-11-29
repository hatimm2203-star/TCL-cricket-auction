"use client";

import { useState, useEffect, useRef } from "react";
import { supabase } from "@/lib/supabase";
import type { Team } from "@/types";
import type { AuctionOutcome } from "@/components/AuctionOutcomeOverlay";

/**
 * Watches `currentPlayerId` transitions to null and triggers the appropriate
 * SOLD (with confetti) or UNSOLD animation based on the player's updated status.
 */
export function useAuctionOutcome(
  currentPlayerId: string | null | undefined,
  teams: Team[]
) {
  const [outcome, setOutcome] = useState<AuctionOutcome | null>(null);
  const prevActivePlayerIdRef = useRef<string | null>(null);
  const teamsRef = useRef<Team[]>(teams);

  useEffect(() => {
    teamsRef.current = teams;
  }, [teams]);

  useEffect(() => {
    const currentId = currentPlayerId ?? null;
    const prevId = prevActivePlayerIdRef.current;

    if (currentId) {
      prevActivePlayerIdRef.current = currentId;
      setOutcome(null);
      return;
    }

    if (prevId && !currentId) {
      prevActivePlayerIdRef.current = null;
      let cancelled = false;

      supabase
        .from("players")
        .select("name, role, photo_url, status, sold_to, sold_price")
        .eq("id", prevId)
        .single()
        .then(({ data }) => {
          if (cancelled || !data) return;

          if (data.status === "sold") {
            const winner = teamsRef.current.find((t) => t.id === data.sold_to);
            setOutcome({
              type: "sold",
              playerName: data.name,
              playerRole: data.role,
              playerPhotoUrl: data.photo_url,
              teamName: winner?.name ?? "Winning Team",
              teamLogoUrl: winner?.logo_url,
              teamColor: winner?.primary_color,
              price: data.sold_price ?? 0,
            });
          } else if (data.status === "unsold") {
            setOutcome({
              type: "unsold",
              playerName: data.name,
              playerRole: data.role,
              playerPhotoUrl: data.photo_url,
            });
          }
        });

      return () => {
        cancelled = true;
      };
    }
  }, [currentPlayerId]);

  useEffect(() => {
    if (!outcome) return;
    const timer = setTimeout(() => setOutcome(null), 4000);
    return () => clearTimeout(timer);
  }, [outcome]);

  return { outcome, setOutcome };
}
