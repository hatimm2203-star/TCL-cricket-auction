"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import clsx from "clsx";
import { toast } from "sonner";
import {
  LayoutGrid,
  Mic,
  MicOff,
  RotateCcw,
  Video,
  Volume2,
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import { CAMERA_LAYOUTS, getEffectiveIceServers } from "@/lib/cameraLayouts";
import { useCameraViewer } from "@/lib/cameraWebRTC";
import CameraStageView from "@/components/CameraStageView";
import type {
  CameraBroadcastConfig,
  CameraLayoutId,
  CameraSlotNumber,
  CameraSlotState,
} from "@/types";

interface LiveCameraControlPanelProps {
  sessionToken: string;
  onReturnToMainAuctionLayout?: () => Promise<void> | void;
}

export default function LiveCameraControlPanel({
  sessionToken,
  onReturnToMainAuctionLayout,
}: LiveCameraControlPanelProps) {
  const [slots, setSlots] = useState<CameraSlotState[]>([]);
  const [config, setConfig] = useState<CameraBroadcastConfig | null>(null);
  const [saving, setSaving] = useState(false);

  const fetchCameraControl = useCallback(async () => {
    if (!sessionToken) return;
    const { data, error } = await supabase.rpc("get_live_camera_control_state", {
      p_session_token: sessionToken,
    });
    if (!error && data?.authorized && data?.config) {
      setSlots((data.slots ?? []) as CameraSlotState[]);
      setConfig(data.config as CameraBroadcastConfig);
    }
  }, [sessionToken]);

  useEffect(() => {
    fetchCameraControl();
    const timer = setInterval(fetchCameraControl, 3000);
    return () => clearInterval(timer);
  }, [fetchCameraControl]);

  const iceServers = useMemo(
    () => getEffectiveIceServers(config?.ice_servers_json ?? null),
    [config?.ice_servers_json]
  );

  const { streams } = useCameraViewer({
    slots,
    enabled: Boolean(sessionToken && config),
    iceServers,
    viewerPrefix: "broadcast",
  });

  const updateControl = async (payload: Record<string, unknown>, message?: string) => {
    if (!sessionToken || saving) return;
    setSaving(true);
    try {
      const { data, error } = await supabase.rpc("update_live_camera_control", {
        p_session_token: sessionToken,
        p_payload: payload,
      });
      if (error || !data?.authorized) {
        toast.error(data?.error || error?.message || "Failed to update live camera");
        return;
      }
      if (message) toast.success(message);
      await fetchCameraControl();
    } finally {
      setSaving(false);
    }
  };

  if (!config) {
    return (
      <section className="bg-surface-card border border-border rounded-2xl p-5 text-xs text-txt-secondary font-mono">
        Loading Live Camera Control...
      </section>
    );
  }

  return (
    <section className="bg-surface-card border border-border rounded-2xl p-5 space-y-5">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h2 className="font-display text-2xl tracking-wider text-gold flex items-center gap-2">
            <Video size={20} className="text-accent-green" /> LIVE CAMERA CONTROL
          </h2>
          <p className="text-xs text-txt-secondary mt-0.5">
            Switch cameras, layouts, and primary mic audio in real time without restarting OBS or stopping the stream.
          </p>
        </div>

        <button
          type="button"
          disabled={saving}
          onClick={async () => {
            await updateControl(
              { active_layout: "auction_plus_main" },
              "Returned to Main Auction Layout"
            );
            await onReturnToMainAuctionLayout?.();
          }}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gold hover:bg-gold-dim text-surface-primary font-display text-sm tracking-wider transition-colors disabled:opacity-50"
        >
          <RotateCcw size={14} /> RETURN TO MAIN AUCTION LAYOUT
        </button>
      </div>

      {/* Live Multi-Camera Preview */}
      <div className="w-full aspect-video rounded-xl overflow-hidden border border-gold/40 bg-checkerboard shadow-xl">
        <CameraStageView
          slots={slots}
          config={config}
          streams={streams}
          forceMuteAll={true}
          showLabels={true}
        />
      </div>

      {/* Quick Direct Camera Switch */}
      <div className="space-y-2">
        <p className="text-xs uppercase tracking-wider text-txt-secondary font-semibold">
          Quick Full-Screen Camera Switch
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {([1, 2, 3] as CameraSlotNumber[]).map((num) => {
            const slot = slots.find((s) => s.slot_number === num);
            const fullId = `cam${num}_full` as CameraLayoutId;
            const isSelected = config.active_layout === fullId || config.main_slot === num;
            return (
              <button
                key={num}
                type="button"
                disabled={saving}
                onClick={() =>
                  updateControl(
                    { active_layout: fullId, main_slot: num },
                    `Switched to Camera 0${num}`
                  )
                }
                className={clsx(
                  "rounded-xl p-3 border text-left transition-all",
                  config.active_layout === fullId
                    ? "border-gold bg-gold/15"
                    : isSelected
                      ? "border-accent-green/50 bg-surface-secondary"
                      : "border-border bg-surface-secondary/50 hover:border-gold/50"
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display text-base tracking-wider text-white">
                    CAMERA 0{num}
                  </span>
                  <span
                    className={clsx(
                      "w-2 h-2 rounded-full",
                      slot?.is_connected && slot?.enabled
                        ? "bg-accent-green animate-pulse"
                        : "bg-slate-500"
                    )}
                  />
                </div>
                <p className="text-xs text-txt-secondary truncate mt-0.5">
                  {slot?.camera_name ?? `Camera 0${num}`}
                </p>
              </button>
            );
          })}
        </div>
      </div>

      {/* All 10 Camera Layouts */}
      <div className="space-y-2">
        <p className="text-xs uppercase tracking-wider text-txt-secondary font-semibold flex items-center gap-1.5">
          <LayoutGrid size={13} className="text-gold" /> Camera Layouts (10 Presets)
        </p>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
          {CAMERA_LAYOUTS.map((layout) => {
            const active = config.active_layout === layout.id;
            return (
              <button
                key={layout.id}
                type="button"
                disabled={saving}
                title={layout.description}
                onClick={() =>
                  updateControl(
                    { active_layout: layout.id },
                    `Layout: ${layout.shortLabel}`
                  )
                }
                className={clsx(
                  "rounded-lg px-2.5 py-2 border text-left transition-all",
                  active
                    ? "border-gold bg-gold/15 text-gold"
                    : "border-border bg-surface-secondary/50 text-txt-secondary hover:border-gold/50 hover:text-txt-primary"
                )}
              >
                <p className="text-xs font-semibold truncate">{layout.shortLabel}</p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Audio Management (Single Primary Mic + Individual Mute) */}
      <div className="rounded-xl bg-surface-secondary/50 border border-border p-4 space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <p className="text-xs uppercase tracking-wider text-txt-primary font-semibold flex items-center gap-1.5">
            <Volume2 size={14} className="text-accent-green" /> Audio Control (Single Primary Mic Prevents Echo)
          </p>
          <button
            type="button"
            disabled={saving}
            onClick={() =>
              updateControl({ primary_mic_slot: null }, "All camera microphones muted")
            }
            className={clsx(
              "px-2.5 py-1 rounded text-[11px] font-semibold border transition-colors",
              config.primary_mic_slot === null
                ? "border-accent-red bg-accent-red/20 text-accent-red"
                : "border-border text-txt-secondary hover:text-white"
            )}
          >
            Mute All Mics
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {([1, 2, 3] as CameraSlotNumber[]).map((num) => {
            const slot = slots.find((s) => s.slot_number === num);
            const isActiveMic = config.primary_mic_slot === num && !slot?.audio_muted;
            return (
              <button
                key={num}
                type="button"
                disabled={saving}
                onClick={() =>
                  updateControl(
                    { primary_mic_slot: isActiveMic ? null : num },
                    isActiveMic
                      ? `Muted Camera 0${num}`
                      : `Primary Mic: Camera 0${num} (others muted)`
                  )
                }
                className={clsx(
                  "flex items-center justify-between px-3 py-2 rounded-lg border text-xs transition-colors",
                  isActiveMic
                    ? "border-accent-green bg-accent-green/15 text-accent-green font-semibold"
                    : "border-border bg-surface-card text-txt-secondary hover:text-white"
                )}
              >
                <span>Cam 0{num} Mic</span>
                {isActiveMic ? <Mic size={14} /> : <MicOff size={14} />}
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
