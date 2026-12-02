"use client";

import { useEffect, useRef } from "react";
import clsx from "clsx";
import { VideoOff, Volume2, VolumeX } from "lucide-react";
import type { CameraSlotState } from "@/types";

interface CameraVideoFeedProps {
  stream?: MediaStream | null;
  slot?: CameraSlotState;
  muted: boolean;
  className?: string;
  labelOverlay?: boolean;
  compact?: boolean;
  transparentOffline?: boolean;
}

export default function CameraVideoFeed({
  stream,
  slot,
  muted,
  className,
  labelOverlay = false,
  compact = false,
  transparentOffline = false,
}: CameraVideoFeedProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    if (el.srcObject !== (stream ?? null)) {
      el.srcObject = stream ?? null;
    }
    if (stream) {
      el.play().catch(() => {});
    }
  }, [stream]);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.muted = muted;
    }
  }, [muted]);

  const isLive = Boolean(stream && slot?.is_connected && slot?.enabled);

  return (
    <div
      className={clsx(
        "relative overflow-hidden flex items-center justify-center",
        !isLive && transparentOffline ? "bg-transparent" : "bg-[#070b14]",
        className
      )}
    >
      {isLive ? (
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted={muted}
          className="w-full h-full object-cover"
        />
      ) : !transparentOffline ? (
        <div className="flex flex-col items-center justify-center text-center p-4 gap-2 text-txt-secondary">
          <VideoOff size={compact ? 22 : 34} className="opacity-45 text-gold" />
          <p className={clsx("font-display tracking-wider text-slate-300", compact ? "text-sm" : "text-xl")}>
            {slot ? `${slot.camera_name.toUpperCase()} OFFLINE` : "CAMERA OFFLINE"}
          </p>
          {slot && !slot.enabled && (
            <span className="text-[11px] font-mono text-accent-red">DISABLED BY ADMIN</span>
          )}
        </div>
      ) : null}

      {labelOverlay && slot && (
        <div
          className="absolute top-3 left-3 flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold text-white border border-white/15"
          style={{ backgroundColor: "rgba(9, 14, 26, 0.85)" }}
        >
          <span
            className={clsx(
              "w-2 h-2 rounded-full",
              isLive ? "bg-accent-green animate-pulse" : "bg-slate-500"
            )}
          />
          <span>CAM 0{slot.slot_number}</span>
          <span className="text-gold">{slot.camera_name}</span>
          {muted ? (
            <VolumeX size={12} className="text-slate-400" />
          ) : (
            <Volume2 size={12} className="text-accent-green" />
          )}
        </div>
      )}
    </div>
  );
}
