"use client";

import { useState } from "react";
import clsx from "clsx";
import {
  Flashlight,
  LayoutGrid,
  Mic,
  MicOff,
  RotateCcw,
  Sparkles,
  Video,
  Volume2,
  Wifi,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { CAMERA_LAYOUTS, CAMERA_SLOTS, MIC_SLOT_NUMBER } from "@/lib/cameraLayouts";
import { sendCameraRemoteControl } from "@/lib/cameraWebRTC";
import CameraStageView from "@/components/CameraStageView";
import type {
  CameraBroadcastConfig,
  CameraFps,
  CameraLayoutId,
  CameraResolution,
  CameraSlotNumber,
  CameraSlotState,
} from "@/types";

interface LiveCameraControlPanelProps {
  sessionToken: string;
  slots: CameraSlotState[];
  config: CameraBroadcastConfig | null;
  streams: Partial<Record<CameraSlotNumber, MediaStream>>;
  saving: boolean;
  bandwidthSaver?: boolean;
  onToggleBandwidthSaver?: () => void;
  onUpdateControl: (payload: Record<string, unknown>, message?: string) => Promise<void>;
  onReturnToMainAuctionLayout?: () => Promise<void> | void;
}

export default function LiveCameraControlPanel({
  slots,
  config,
  streams,
  saving,
  bandwidthSaver = false,
  onToggleBandwidthSaver,
  onUpdateControl,
  onReturnToMainAuctionLayout,
}: LiveCameraControlPanelProps) {
  const updateControl = onUpdateControl;
  const [controlSlot, setControlSlot] = useState<CameraSlotNumber>(
    config?.main_slot ?? 1
  );

  if (!config) {
    return (
      <section className="bg-surface-card border border-border rounded-2xl p-5 text-xs text-txt-secondary font-mono">
        Loading Live Camera Control...
      </section>
    );
  }

  const activeControlSlot = slots.find((s) => s.slot_number === controlSlot);
  const currentZoom = Number(activeControlSlot?.zoom_level ?? 1);
  const maxZoom = Math.max(8, Number(activeControlSlot?.max_zoom ?? 8));
  const hwMaxZoom = Number(activeControlSlot?.hardware_max_zoom ?? 1);
  const nightBoost = Boolean(activeControlSlot?.night_boost);
  const torchEnabled = Boolean(activeControlSlot?.torch_enabled);

  const pushRemoteCamera = async (
    patch: {
      zoom_level?: number;
      night_boost?: boolean;
      torch_enabled?: boolean;
      resolution?: CameraResolution;
      fps?: CameraFps;
    },
    toastMsg?: string
  ) => {
    sendCameraRemoteControl({
      slotNumber: controlSlot,
      ...patch,
    }).catch(() => {});
    await updateControl(
      {
        control_slot: controlSlot,
        ...patch,
      },
      toastMsg
    );
  };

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

        <div className="flex items-center gap-2 flex-wrap">
          {onToggleBandwidthSaver && (
            <button
              type="button"
              onClick={onToggleBandwidthSaver}
              className={clsx(
                "inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold transition-colors",
                bandwidthSaver
                  ? "border-accent-green bg-accent-green/20 text-accent-green"
                  : "border-border bg-surface-secondary text-txt-secondary hover:text-txt-primary"
              )}
              title="Pause browser video previews here so OBS gets 100% of phone upload bandwidth"
            >
              <Wifi size={14} />
              {bandwidthSaver ? "Eco Mode: Previews Paused" : "Save Bandwidth"}
            </button>
          )}
          <button
            type="button"
            disabled={saving}
            onClick={async () => {
              await updateControl(
                { active_layout: "auction_plus_main" },
                "Returned to Live Scorecard Layout"
              );
              await onReturnToMainAuctionLayout?.();
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gold hover:bg-gold-dim text-surface-primary font-display text-sm tracking-wider transition-colors disabled:opacity-50"
          >
            <RotateCcw size={14} /> RETURN TO LIVE SCORECARD LAYOUT
          </button>
        </div>
      </div>

      {/* Live Multi-Camera Preview */}
      {bandwidthSaver ? (
        <div className="w-full py-10 rounded-xl border border-accent-green/40 bg-surface-secondary/60 flex flex-col items-center justify-center text-center px-4 gap-2">
          <Wifi size={26} className="text-accent-green" />
          <p className="font-display text-xl tracking-wider text-txt-primary">
            BANDWIDTH SAVER ACTIVE — PREVIEWS PAUSED HERE
          </p>
          <p className="text-xs text-txt-secondary max-w-md">
            OBS Final Output still receives full camera video &amp; mic feeds while saving ~66% upload bandwidth on your phone hotspot. Click switches below anytime.
          </p>
        </div>
      ) : (
        <div className="w-full aspect-video rounded-xl overflow-hidden border border-gold/40 bg-checkerboard shadow-xl">
          <CameraStageView
            slots={slots}
            config={config}
            streams={streams}
            forceMuteAll={true}
            showLabels={true}
          />
        </div>
      )}

      {/* Quick Direct Camera Switch */}
      <div className="space-y-2">
        <p className="text-xs uppercase tracking-wider text-txt-secondary font-semibold">
          Quick Full-Screen Camera Switch (5 Cameras)
        </p>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
          {CAMERA_SLOTS.map((num) => {
            const slot = slots.find((s) => s.slot_number === num);
            const fullId = `cam${num}_full` as CameraLayoutId;
            const isSelected = config.active_layout === fullId || config.main_slot === num;
            const zoomVal = Number(slot?.zoom_level ?? 1);
            return (
              <button
                key={num}
                type="button"
                disabled={saving}
                onClick={() => {
                  setControlSlot(num);
                  updateControl(
                    { active_layout: fullId, main_slot: num },
                    `Switched to Camera 0${num}`
                  );
                }}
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
                  <span className="font-display text-base tracking-wider text-txt-primary">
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
                <div className="flex items-center justify-between gap-1 mt-0.5">
                  <p className="text-xs text-txt-secondary truncate">
                    {slot?.camera_name ?? `Camera 0${num}`}
                  </p>
                  {zoomVal > 1.05 && (
                    <span className="text-[10px] font-mono text-gold shrink-0">
                      {zoomVal.toFixed(1)}×
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Remote Zoom, Night Tournament & Quality Controls */}
      <div className="rounded-xl bg-surface-secondary/50 border border-gold/35 p-4 space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div>
            <p className="text-xs uppercase tracking-wider text-gold font-bold flex items-center gap-1.5">
              <ZoomIn size={14} /> Remote Lens Zoom, Night Boost &amp; Quality
            </p>
            <p className="text-[11px] text-txt-secondary mt-0.5">
              Synced live with phone operator for{" "}
              <span className="text-txt-primary font-semibold">
                Camera 0{controlSlot} ({activeControlSlot?.camera_name ?? `Camera 0${controlSlot}`})
              </span>
              {hwMaxZoom > 1.05
                ? ` • Optical ${hwMaxZoom.toFixed(1)}× / Max ${maxZoom}×`
                : ` • Hybrid Max ${maxZoom}×`}
            </p>
          </div>
          <div className="flex items-center gap-1 flex-wrap">
            {CAMERA_SLOTS.map((num) => (
              <button
                key={num}
                type="button"
                onClick={() => setControlSlot(num)}
                className={clsx(
                  "px-2.5 py-1 rounded-md text-[11px] font-mono font-bold border transition-colors",
                  controlSlot === num
                    ? "bg-gold text-surface-primary border-gold"
                    : "bg-surface-card border-border text-txt-secondary hover:text-txt-primary"
                )}
              >
                CAM 0{num}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="flex items-center gap-2 flex-1 min-w-[230px]">
            <button
              type="button"
              disabled={saving}
              onClick={() =>
                pushRemoteCamera({
                  zoom_level: Math.max(1, Number((currentZoom - 0.5).toFixed(1))),
                })
              }
              className="p-2 rounded-lg bg-surface-card border border-border text-txt-primary hover:border-gold disabled:opacity-50"
              title="Zoom Out"
            >
              <ZoomOut size={14} />
            </button>
            <input
              type="range"
              min={1}
              max={maxZoom}
              step={0.1}
              value={currentZoom}
              onChange={(e) =>
                pushRemoteCamera({ zoom_level: Number(e.target.value) })
              }
              className="flex-1 accent-gold cursor-pointer"
            />
            <button
              type="button"
              disabled={saving}
              onClick={() =>
                pushRemoteCamera({
                  zoom_level: Math.min(maxZoom, Number((currentZoom + 0.5).toFixed(1))),
                })
              }
              className="p-2 rounded-lg bg-surface-card border border-border text-txt-primary hover:border-gold disabled:opacity-50"
              title="Zoom In"
            >
              <ZoomIn size={14} />
            </button>
            <span className="font-mono text-sm font-bold text-gold w-12 text-right">
              {currentZoom.toFixed(1)}×
            </span>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            {[1, 2, 3, 5, maxZoom].map((preset, idx) => {
              const label = idx === 4 ? "MAX" : `${preset}×`;
              const active = Math.abs(currentZoom - preset) < 0.15;
              return (
                <button
                  key={`${preset}-${idx}`}
                  type="button"
                  disabled={saving}
                  onClick={() =>
                    pushRemoteCamera(
                      { zoom_level: preset },
                      `Cam 0${controlSlot} zoom: ${preset.toFixed(1)}×`
                    )
                  }
                  className={clsx(
                    "px-2.5 py-1.5 rounded-lg border text-[11px] font-mono font-bold transition-colors disabled:opacity-50",
                    active
                      ? "bg-gold text-surface-primary border-gold"
                      : "bg-surface-card border-border text-txt-secondary hover:text-txt-primary"
                  )}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <button
            type="button"
            disabled={saving}
            onClick={() =>
              pushRemoteCamera(
                { night_boost: !nightBoost },
                `Cam 0${controlSlot} Night Boost ${!nightBoost ? "ON" : "OFF"}`
              )
            }
            className={clsx(
              "flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-semibold transition-colors disabled:opacity-50",
              nightBoost
                ? "bg-sky-500/15 border-sky-500 text-sky-700"
                : "bg-surface-card border-border text-txt-secondary hover:text-txt-primary"
            )}
          >
            <Sparkles size={13} />
            Night Boost: {nightBoost ? "ON" : "OFF"}
          </button>

          <button
            type="button"
            disabled={saving}
            onClick={() =>
              pushRemoteCamera(
                { torch_enabled: !torchEnabled },
                `Cam 0${controlSlot} Torch ${!torchEnabled ? "ON" : "OFF"}`
              )
            }
            className={clsx(
              "flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-semibold transition-colors disabled:opacity-50",
              torchEnabled
                ? "bg-amber-500/15 border-amber-500 text-amber-800"
                : "bg-surface-card border-border text-txt-secondary hover:text-txt-primary"
            )}
          >
            <Flashlight size={13} />
            Torch: {torchEnabled ? "ON" : "OFF"}
          </button>

          <select
            value={activeControlSlot?.resolution ?? "1080p"}
            disabled={saving}
            onChange={(e) =>
              pushRemoteCamera(
                { resolution: e.target.value as CameraResolution },
                `Cam 0${controlSlot} Resolution: ${e.target.value}`
              )
            }
            className="px-2.5 py-2 rounded-lg bg-surface-card border border-border text-xs font-mono text-txt-primary focus:outline-none focus:border-gold"
          >
            <option value="max">MAX (Up to 4K)</option>
            <option value="1080p">1080p Full HD</option>
            <option value="720p">720p Balanced</option>
            <option value="480p">480p Eco (Low WiFi)</option>
            <option value="360p">360p Ultra-Light</option>
          </select>

          <select
            value={activeControlSlot?.fps ?? 30}
            disabled={saving}
            onChange={(e) =>
              pushRemoteCamera(
                { fps: Number(e.target.value) as CameraFps },
                `Cam 0${controlSlot} FPS: ${e.target.value}`
              )
            }
            className="px-2.5 py-2 rounded-lg bg-surface-card border border-border text-xs font-mono text-txt-primary focus:outline-none focus:border-gold"
          >
            <option value={60}>60 FPS (Smooth)</option>
            <option value={30}>30 FPS (Night)</option>
            <option value={24}>24 FPS (Low-Light)</option>
          </select>
        </div>
      </div>

      {/* All Camera Layouts */}
      <div className="space-y-2">
        <p className="text-xs uppercase tracking-wider text-txt-secondary font-semibold flex items-center gap-1.5">
          <LayoutGrid size={13} className="text-gold" /> Camera Layouts ({CAMERA_LAYOUTS.length} Presets)
        </p>
        {/* Dedicated Audio-Only Microphone Slot (MIC 01) */}
        {(() => {
          const micSlot = slots.find((s) => s.slot_number === MIC_SLOT_NUMBER);
          const isActiveDedicated =
            config.primary_mic_slot === MIC_SLOT_NUMBER && !micSlot?.audio_muted;
          return (
            <button
              type="button"
              disabled={saving}
              onClick={() =>
                updateControl(
                  { primary_mic_slot: isActiveDedicated ? null : MIC_SLOT_NUMBER },
                  isActiveDedicated
                    ? "Muted Dedicated Mic"
                    : `Primary Audio: ${micSlot?.camera_name ?? "Dedicated Mic 01"} (cameras muted)`
                )
              }
              className={clsx(
                "w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl border text-xs transition-colors",
                isActiveDedicated
                  ? "border-accent-green bg-accent-green/20 text-accent-green font-bold shadow"
                  : "border-gold/45 bg-surface-card text-txt-primary hover:border-gold"
              )}
            >
              <span className="flex items-center gap-2">
                <span
                  className={clsx(
                    "w-2 h-2 rounded-full",
                    micSlot?.is_connected ? "bg-accent-green animate-pulse" : "bg-slate-500"
                  )}
                />
                <span>
                  DEDICATED MIC ({micSlot?.camera_name ?? "Dedicated Mic 01"} • Audio Only)
                </span>
                <span className="font-mono text-[10px] text-txt-secondary">
                  {micSlot?.is_connected ? "• Online" : "• Offline"}
                </span>
              </span>
              {isActiveDedicated ? <Mic size={15} /> : <MicOff size={15} />}
            </button>
          );
        })()}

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
                : "border-border text-txt-secondary hover:text-txt-primary"
            )}
          >
            Mute All Mics
          </button>
        </div>

        {/* Dedicated Audio-Only Microphone Slot (MIC 01) */}
        {(() => {
          const micSlot = slots.find((s) => s.slot_number === MIC_SLOT_NUMBER);
          const isActiveDedicated =
            config.primary_mic_slot === MIC_SLOT_NUMBER && !micSlot?.audio_muted;
          return (
            <button
              type="button"
              disabled={saving}
              onClick={() =>
                updateControl(
                  { primary_mic_slot: isActiveDedicated ? null : MIC_SLOT_NUMBER },
                  isActiveDedicated
                    ? "Muted Dedicated Mic"
                    : `Primary Audio: ${micSlot?.camera_name ?? "Dedicated Mic 01"} (cameras muted)`
                )
              }
              className={clsx(
                "w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl border text-xs transition-colors",
                isActiveDedicated
                  ? "border-accent-green bg-accent-green/20 text-accent-green font-bold shadow"
                  : "border-gold/45 bg-surface-card text-txt-primary hover:border-gold"
              )}
            >
              <span className="flex items-center gap-2">
                <span
                  className={clsx(
                    "w-2 h-2 rounded-full",
                    micSlot?.is_connected ? "bg-accent-green animate-pulse" : "bg-slate-500"
                  )}
                />
                <span>
                  DEDICATED MIC ({micSlot?.camera_name ?? "Dedicated Mic 01"} • Audio Only)
                </span>
                <span className="font-mono text-[10px] text-txt-secondary">
                  {micSlot?.is_connected ? "• Online" : "• Offline"}
                </span>
              </span>
              {isActiveDedicated ? <Mic size={15} /> : <MicOff size={15} />}
            </button>
          );
        })()}

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
          {CAMERA_SLOTS.map((num) => {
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
                    : "border-border bg-surface-card text-txt-secondary hover:text-txt-primary"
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
