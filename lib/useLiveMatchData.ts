"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import type { BallEvent, CricketMatch, MatchInnings } from "@/types";

const LIVE_SYNC_CHANNEL_NAME = "tcl_live_match_sync_v1";
const LIVE_BROADCAST_TOPIC = "tcl-fast-live-sync";
let liveHookSeq = 0;

function upsertById<T extends { id: string }>(
  list: T[],
  item: T,
  sortFn?: (a: T, b: T) => number
): T[] {
  const idx = list.findIndex((x) => x.id === item.id);
  const next =
    idx >= 0
      ? list.map((x, i) => (i === idx ? item : x))
      : [...list, item];
  return sortFn ? [...next].sort(sortFn) : next;
}

/**
 * Broadcasts an instant update hint across same-browser tabs (BroadcastChannel)
 * and remote open screens (Supabase Realtime broadcast) immediately after scoring.
 */
export function notifyLiveMatchSync(reason = "update") {
  if (typeof window !== "undefined" && "BroadcastChannel" in window) {
    try {
      const bc = new BroadcastChannel(LIVE_SYNC_CHANNEL_NAME);
      bc.postMessage({ reason, at: Date.now() });
      bc.close();
    } catch {
      // ignore BroadcastChannel failures
    }
  }
  try {
    const topicFull = `realtime:${LIVE_BROADCAST_TOPIC}`;
    const existing = supabase.getChannels().find((c) => c.topic === topicFull);
    const ch = existing ?? supabase.channel(LIVE_BROADCAST_TOPIC);
    ch.send({
      type: "broadcast",
      event: "live_sync",
      payload: { reason, at: Date.now() },
    }).catch(() => {});
  } catch {
    // ignore realtime broadcast failures
  }
}

export function useLiveMatches(pollMs = 2500) {
  const [matches, setMatches] = useState<CricketMatch[]>([]);
  const [innings, setInnings] = useState<MatchInnings[]>([]);
  const [balls, setBalls] = useState<BallEvent[]>([]);
  const [loading, setLoading] = useState(true);

  const inFlightRef = useRef(false);
  const queuedRef = useRef(false);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const realtimeSubscribedRef = useRef(false);
  const lastRealtimeEventAtRef = useRef(0);

  const fetchAll = useCallback(async () => {
    if (inFlightRef.current) {
      queuedRef.current = true;
      return;
    }
    inFlightRef.current = true;
    try {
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
    } finally {
      inFlightRef.current = false;
      if (queuedRef.current) {
        queuedRef.current = false;
        fetchAll();
      }
    }
  }, []);

  const scheduleReconcile = useCallback(
    (delayMs = 120, skipIfRealtimeFresh = false) => {
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = setTimeout(() => {
        debounceTimerRef.current = null;
        if (
          skipIfRealtimeFresh &&
          realtimeSubscribedRef.current &&
          Date.now() - lastRealtimeEventAtRef.current < 1600
        ) {
          return;
        }
        fetchAll();
      }, delayMs);
    },
    [fetchAll]
  );

  useEffect(() => {
    fetchAll();
    return () => {
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    };
  }, [fetchAll]);

  // Unified low-latency Realtime subscription with direct in-memory state patching
  useEffect(() => {
    liveHookSeq += 1;
    const channel = supabase
      .channel(`tcl-live-all-${liveHookSeq}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "matches" },
        (payload) => {
          lastRealtimeEventAtRef.current = Date.now();
          if (payload.eventType === "DELETE") {
            const oldId = (payload.old as { id?: string } | null)?.id;
            if (oldId) setMatches((prev) => prev.filter((m) => m.id !== oldId));
          } else if (payload.new) {
            const row = payload.new as CricketMatch;
            setMatches((prev) =>
              upsertById(prev, row, (a, b) => a.match_number - b.match_number)
            );
          }
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "match_innings" },
        (payload) => {
          lastRealtimeEventAtRef.current = Date.now();
          if (payload.eventType === "DELETE") {
            const oldId = (payload.old as { id?: string } | null)?.id;
            if (oldId) setInnings((prev) => prev.filter((i) => i.id !== oldId));
          } else if (payload.new) {
            const row = payload.new as MatchInnings;
            setInnings((prev) =>
              upsertById(prev, row, (a, b) => a.innings_number - b.innings_number)
            );
          }
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "ball_events" },
        (payload) => {
          lastRealtimeEventAtRef.current = Date.now();
          if (payload.eventType === "DELETE") {
            const oldId = (payload.old as { id?: string } | null)?.id;
            if (oldId) setBalls((prev) => prev.filter((b) => b.id !== oldId));
          } else if (payload.new) {
            const row = payload.new as BallEvent;
            setBalls((prev) =>
              upsertById(prev, row, (a, b) => a.sequence_number - b.sequence_number)
            );
          }
        }
      )
      .subscribe((status) => {
        realtimeSubscribedRef.current = status === "SUBSCRIBED";
      });

    const broadcastChannel = supabase
      .channel(LIVE_BROADCAST_TOPIC)
      .on("broadcast", { event: "live_sync" }, () => {
        // Jittered fallback reconcile only if postgres_changes didn't already push the event
        scheduleReconcile(650 + Math.floor(Math.random() * 550), true);
      })
      .subscribe();

    let bc: BroadcastChannel | null = null;
    if (typeof window !== "undefined" && "BroadcastChannel" in window) {
      try {
        bc = new BroadcastChannel(LIVE_SYNC_CHANNEL_NAME);
        bc.onmessage = () => {
          scheduleReconcile(30, false);
        };
      } catch {
        bc = null;
      }
    }

    return () => {
      realtimeSubscribedRef.current = false;
      supabase.removeChannel(channel);
      supabase.removeChannel(broadcastChannel);
      if (bc) bc.close();
    };
  }, [scheduleReconcile]);

  // Adaptive safety-net poll: 20s when Realtime is healthy, 6s if disconnected; pauses on hidden tabs
  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const offlineFallbackMs = Math.max(pollMs, 6000);

    const scheduleNext = () => {
      if (!active) return;
      const delay = realtimeSubscribedRef.current ? 20000 : offlineFallbackMs;
      timer = setTimeout(() => {
        if (!active) return;
        if (typeof document === "undefined" || !document.hidden) {
          fetchAll();
        }
        scheduleNext();
      }, delay);
    };

    scheduleNext();

    const onVisibilityChange = () => {
      if (typeof document !== "undefined" && !document.hidden) {
        fetchAll();
      }
    };
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", onVisibilityChange);
    }

    return () => {
      active = false;
      if (timer) clearTimeout(timer);
      if (typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", onVisibilityChange);
      }
    };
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
