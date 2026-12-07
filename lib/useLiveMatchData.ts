"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useRealtime } from "@/lib/useRealtime";
import type { BallEvent, CricketMatch, MatchInnings } from "@/types";

export function useLiveMatches(pollMs = 2500) {
  const [matches, setMatches] = useState<CricketMatch[]>([]);
  const [innings, setInnings] = useState<MatchInnings[]>([]);
  const [balls, setBalls] = useState<BallEvent[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchAll = useCallback(async () => {
    const [{ data: matchRows }, { data: innRows }, { data: ballRows }] = await Promise.all([
      supabase
        .from("matches")
        .select("*")
        .order("match_number", { ascending: true }),
      supabase
        .from("match_innings")
        .select("*")
        .order("innings_number", { ascending: true }),
      supabase
        .from("ball_events")
        .select("*")
        .order("sequence_number", { ascending: true }),
    ]);

    if (matchRows) setMatches(matchRows as CricketMatch[]);
    if (innRows) setInnings(innRows as MatchInnings[]);
    if (ballRows) setBalls(ballRows as BallEvent[]);
    setLoading(false);
  }, []);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  useRealtime("matches", fetchAll);
  useRealtime("match_innings", fetchAll);
  useRealtime("ball_events", fetchAll);

  useEffect(() => {
    const interval = setInterval(fetchAll, pollMs);
    return () => clearInterval(interval);
  }, [fetchAll, pollMs]);

  const featuredMatch =
    matches.find((m) => m.is_broadcast_featured) ??
    matches.find((m) => m.status === "live" || m.status === "innings_break") ??
    matches[0] ??
    null;

  return {
    matches,
    innings,
    balls,
    featuredMatch,
    loading,
    refetchMatches: fetchAll,
  };
}
