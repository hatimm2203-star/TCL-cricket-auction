"use client";

import { useEffect, useRef } from "react";
import { supabase } from "./supabase";

let realtimeChannelSeq = 0;

export function useRealtime(table: string, callback: () => void) {
  const callbackRef = useRef(callback);

  useEffect(() => {
    callbackRef.current = callback;
  }, [callback]);

  useEffect(() => {
    realtimeChannelSeq += 1;
    const channelName = `realtime:${table}:${realtimeChannelSeq}`;
    const channel = supabase
      .channel(channelName)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table },
        () => {
          callbackRef.current();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [table]);
}
