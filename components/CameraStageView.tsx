"use client";

import { useEffect, useRef, useState } from "react";
import { MIC_SLOT_NUMBER } from "@/lib/cameraLayouts";
import CameraVideoFeed from "@/components/CameraVideoFeed";
import type {
  CameraBroadcastConfig,
  CameraSlotNumber,
  CameraSlotState,
} from "@/types";

interface CameraStageViewProps {
  slots: CameraSlotState[];
  config: CameraBroadcastConfig;
  streams: Partial<Record<CameraSlotNumber, MediaStream>>;
  forceMuteAll?: boolean;
  showLabels?: boolean;
  transparentOffline?: boolean;
}

const CANVAS_WIDTH = 1920;
const CANVAS_HEIGHT = 1080;

export default function CameraStageView({
  slots,
  config,
  streams,
  forceMuteAll = true,
  showLabels = false,
  transparentOffline = false,
}: CameraStageViewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [viewport, setViewport] = useState({ scale: 1, left: 0, top: 0 });

  useEffect(() => {
    const updateScale = () => {
      const el = containerRef.current;
      if (!el) return;
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (!w || !h) return;
      const scale = Math.min(w / CANVAS_WIDTH, h / CANVAS_HEIGHT);
      setViewport({
        scale,
        left: (w - CANVAS_WIDTH * scale) / 2,
        top: (h - CANVAS_HEIGHT * scale) / 2,
      });
    };

    updateScale();
    const observer = new ResizeObserver(updateScale);
    if (containerRef.current) observer.observe(containerRef.current);
    window.addEventListener("resize", updateScale);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", updateScale);
    };
  }, []);

  const getSlot = (num: CameraSlotNumber) => slots.find((s) => s.slot_number === num);
  const micSlot = getSlot(MIC_SLOT_NUMBER);
  const micStream = streams[MIC_SLOT_NUMBER] ?? null;
  const playDedicatedMic = Boolean(
    !forceMuteAll &&
      micStream &&
      micSlot?.is_connected &&
      micSlot?.enabled &&
      !micSlot?.audio_muted &&
      config.primary_mic_slot === MIC_SLOT_NUMBER
  );
  const micAudioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    const el = micAudioRef.current;
    if (!el) return;
    if (playDedicatedMic && micStream) {
      if (el.srcObject !== micStream) el.srcObject = micStream;
      el.muted = false;
      el.play().catch(() => {});
    } else {
      el.srcObject = null;
      el.muted = true;
    }
  }, [playDedicatedMic, micStream]);

  // Enforce single primary mic audio rule: only primary_mic_slot plays unmuted (if not muted/disabled)
  const isSlotMuted = (num: CameraSlotNumber): boolean => {
    if (forceMuteAll) return true;
    const slot = getSlot(num);
    if (!slot || !slot.enabled || slot.audio_muted) return true;
    if (config.primary_mic_slot === null) return true;
    return config.primary_mic_slot !== num;
  };

  const renderFeed = (
    num: CameraSlotNumber,
    extraClass = "",
    compact = false
  ) => (
    <CameraVideoFeed
      stream={streams[num]}
      slot={getSlot(num)}
      muted={isSlotMuted(num)}
      className={extraClass}
      labelOverlay={showLabels}
      compact={compact}
      transparentOffline={transparentOffline}
    />
  );

  const layout = config.active_layout;
  const fourthSlot = (config.fourth_slot ?? 4) as CameraSlotNumber;
  const fifthSlot = (config.fifth_slot ?? 5) as CameraSlotNumber;

  // Smooth camera/layout switch animation without unmounting active WebRTC <video> feeds
  const cameraSwitchKey = `${layout}:${config.main_slot}:${config.secondary_slot}:${config.third_slot}:${fourthSlot}:${fifthSlot}`;
  const prevSwitchKeyRef = useRef<string | null>(null);
  const [cutAnimating, setCutAnimating] = useState(false);

  useEffect(() => {
    if (prevSwitchKeyRef.current === null) {
      prevSwitchKeyRef.current = cameraSwitchKey;
      return;
    }
    if (prevSwitchKeyRef.current === cameraSwitchKey) return;
    prevSwitchKeyRef.current = cameraSwitchKey;

    setCutAnimating(true);
    const timer = setTimeout(() => setCutAnimating(false), 750);
    return () => clearTimeout(timer);
  }, [cameraSwitchKey]);

  return (
    <div
      ref={containerRef}
      className="relative w-full h-full overflow-hidden select-none"
      style={{ backgroundColor: "rgba(0, 0, 0, 0)" }}
    >
      <div
        className={`absolute overflow-hidden ${cutAnimating ? "animate-camera-cut-in" : ""}`}
        style={{
          width: CANVAS_WIDTH,
          height: CANVAS_HEIGHT,
          left: viewport.left,
          top: viewport.top,
          transform: `scale(${viewport.scale})`,
          transformOrigin: "top left",
          backgroundColor: "rgba(0, 0, 0, 0)",
        }}
      >
        {cutAnimating && (
          <div className="pointer-events-none absolute inset-x-0 top-0 z-40 h-2 bg-gradient-to-r from-transparent via-amber-400 to-transparent animate-camera-wipe" />
        )}
        {/* 1. Camera 01 Full Screen */}
        {layout === "cam1_full" && renderFeed(1, "w-full h-full")}

        {/* 2. Camera 02 Full Screen */}
        {layout === "cam2_full" && renderFeed(2, "w-full h-full")}

        {/* 3. Camera 03 Full Screen */}
        {layout === "cam3_full" && renderFeed(3, "w-full h-full")}

        {/* 4. Camera 04 Full Screen */}
        {layout === "cam4_full" && renderFeed(4, "w-full h-full")}

        {/* 5. Camera 05 Full Screen */}
        {layout === "cam5_full" && renderFeed(5, "w-full h-full")}

        {/* 4. Camera 01 + Camera 02 Split Screen */}
        {layout === "split_1_2" && (
          <div className="w-full h-full grid grid-cols-2 gap-3 p-3">
            {renderFeed(1, "w-full h-full rounded-2xl border-2 border-gold/40")}
            {renderFeed(2, "w-full h-full rounded-2xl border-2 border-gold/40")}
          </div>
        )}

        {/* 5. Camera 01 + Camera 03 Split Screen */}
        {layout === "split_1_3" && (
          <div className="w-full h-full grid grid-cols-2 gap-3 p-3">
            {renderFeed(1, "w-full h-full rounded-2xl border-2 border-gold/40")}
            {renderFeed(3, "w-full h-full rounded-2xl border-2 border-gold/40")}
          </div>
        )}

        {/* 6. Camera 02 + Camera 03 Split Screen */}
        {layout === "split_2_3" && (
          <div className="w-full h-full grid grid-cols-2 gap-3 p-3">
            {renderFeed(2, "w-full h-full rounded-2xl border-2 border-gold/40")}
            {renderFeed(3, "w-full h-full rounded-2xl border-2 border-gold/40")}
          </div>
        )}

        {/* 7. Three Camera Grid */}
        {layout === "grid_3" && (
          <div className="w-full h-full grid grid-cols-12 grid-rows-2 gap-3 p-3">
            {renderFeed(
              config.main_slot,
              "col-span-7 row-span-2 w-full h-full rounded-2xl border-2 border-gold/50"
            )}
            {renderFeed(
              config.secondary_slot,
              "col-span-5 row-span-1 w-full h-full rounded-2xl border-2 border-border",
              true
            )}
            {renderFeed(
              config.third_slot,
              "col-span-5 row-span-1 w-full h-full rounded-2xl border-2 border-border",
              true
            )}
          </div>
        )}

        {/* 10. Four Camera Quad Grid */}
        {layout === "grid_4" && (
          <div className="w-full h-full grid grid-cols-2 grid-rows-2 gap-3 p-3">
            {renderFeed(
              config.main_slot,
              "w-full h-full rounded-2xl border-2 border-gold/50",
              true
            )}
            {renderFeed(
              config.secondary_slot,
              "w-full h-full rounded-2xl border-2 border-border",
              true
            )}
            {renderFeed(
              config.third_slot,
              "w-full h-full rounded-2xl border-2 border-border",
              true
            )}
            {renderFeed(
              fourthSlot,
              "w-full h-full rounded-2xl border-2 border-border",
              true
            )}
          </div>
        )}

        {/* 11. Five Camera Multi-View */}
        {layout === "grid_5" && (
          <div className="w-full h-full grid grid-cols-12 grid-rows-4 gap-3 p-3">
            {renderFeed(
              config.main_slot,
              "col-span-8 row-span-4 w-full h-full rounded-2xl border-2 border-gold/50"
            )}
            {renderFeed(
              config.secondary_slot,
              "col-span-4 row-span-1 w-full h-full rounded-2xl border-2 border-border",
              true
            )}
            {renderFeed(
              config.third_slot,
              "col-span-4 row-span-1 w-full h-full rounded-2xl border-2 border-border",
              true
            )}
            {renderFeed(
              fourthSlot,
              "col-span-4 row-span-1 w-full h-full rounded-2xl border-2 border-border",
              true
            )}
            {renderFeed(
              fifthSlot,
              "col-span-4 row-span-1 w-full h-full rounded-2xl border-2 border-border",
              true
            )}
          </div>
        )}

        {/* 12. Picture-in-Picture (Main Camera full + Secondary Camera window) */}
        {layout === "pip" && (
          <div className="relative w-full h-full">
            {renderFeed(config.main_slot, "w-full h-full")}
            <div className="absolute top-8 right-8 w-[460px] h-[259px] rounded-2xl overflow-hidden border-2 border-gold shadow-2xl">
              {renderFeed(config.secondary_slot, "w-full h-full", true)}
            </div>
          </div>
        )}

        {/* 13. Camera 01 Main + Camera 02 and 03 Small Windows */}
        {layout === "main1_pip23" && (
          <div className="relative w-full h-full">
            {renderFeed(1, "w-full h-full")}
            <div className="absolute top-8 right-8 w-[410px] flex flex-col gap-4">
              <div className="w-full h-[230px] rounded-2xl overflow-hidden border-2 border-gold shadow-2xl">
                {renderFeed(2, "w-full h-full", true)}
              </div>
              <div className="w-full h-[230px] rounded-2xl overflow-hidden border-2 border-gold/70 shadow-2xl">
                {renderFeed(3, "w-full h-full", true)}
              </div>
            </div>
          </div>
        )}

        {/* 14. Main Cam + 4 Corner Feeds */}
        {layout === "main1_pip4" && (
          <div className="relative w-full h-full">
            {renderFeed(config.main_slot, "w-full h-full")}
            <div className="absolute top-6 right-6 w-[340px] flex flex-col gap-3">
              {[config.secondary_slot, config.third_slot, fourthSlot, fifthSlot].map(
                (camNum) => (
                  <div
                    key={camNum}
                    className="w-full h-[191px] rounded-xl overflow-hidden border-2 border-gold/70 shadow-2xl"
                  >
                    {renderFeed(camNum, "w-full h-full", true)}
                  </div>
                )
              )}
            </div>
          </div>
        )}

        {/* Dedicated Audio-Only Microphone Output Stream (MIC 01 / Slot 6) */}
        <audio ref={micAudioRef} autoPlay playsInline muted={!playDedicatedMic} className="hidden" />

        {/* 10. TCL Auction Overlay + Main Camera (Framed in open camera window cleanly above lower-third HUD) */}
        {layout === "auction_plus_main" && (
          <div className="relative w-full h-full">
            <div
              className="absolute left-9 right-9 rounded-2xl overflow-hidden border-2 border-gold/45 shadow-2xl"
              style={{ top: 100, bottom: 295 }}
            >
              {renderFeed(config.main_slot, "w-full h-full")}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
