import type {
  CameraFps,
  CameraLayoutId,
  CameraResolution,
  CameraSlotNumber,
} from "@/types";

export const CAMERA_SLOTS: CameraSlotNumber[] = [1, 2, 3, 4, 5];
export const MIC_SLOT_NUMBER: CameraSlotNumber = 6;

export interface CameraLayoutMeta {
  id: CameraLayoutId;
  label: string;
  shortLabel: string;
  description: string;
}

export const CAMERA_LAYOUTS: CameraLayoutMeta[] = [
  {
    id: "cam1_full",
    label: "1. Camera 01 Full Screen",
    shortLabel: "Cam 01 Full",
    description: "Full 1920×1080 output of Camera 01",
  },
  {
    id: "cam2_full",
    label: "2. Camera 02 Full Screen",
    shortLabel: "Cam 02 Full",
    description: "Full 1920×1080 output of Camera 02",
  },
  {
    id: "cam3_full",
    label: "3. Camera 03 Full Screen",
    shortLabel: "Cam 03 Full",
    description: "Full 1920×1080 output of Camera 03",
  },
  {
    id: "cam4_full",
    label: "4. Camera 04 Full Screen",
    shortLabel: "Cam 04 Full",
    description: "Full 1920×1080 output of Camera 04",
  },
  {
    id: "cam5_full",
    label: "5. Camera 05 Full Screen",
    shortLabel: "Cam 05 Full",
    description: "Full 1920×1080 output of Camera 05",
  },
  {
    id: "split_1_2",
    label: "6. Camera 01 + Camera 02 Split",
    shortLabel: "Split 1 + 2",
    description: "Side-by-side 50/50 split screen of Cameras 01 and 02",
  },
  {
    id: "split_1_3",
    label: "7. Camera 01 + Camera 03 Split",
    shortLabel: "Split 1 + 3",
    description: "Side-by-side 50/50 split screen of Cameras 01 and 03",
  },
  {
    id: "split_2_3",
    label: "8. Camera 02 + Camera 03 Split",
    shortLabel: "Split 2 + 3",
    description: "Side-by-side 50/50 split screen of Cameras 02 and 03",
  },
  {
    id: "grid_3",
    label: "9. Three Camera Grid",
    shortLabel: "3-Cam Grid",
    description: "Balanced studio grid showing Cameras 01, 02, and 03",
  },
  {
    id: "grid_4",
    label: "10. Four Camera Quad Grid",
    shortLabel: "4-Cam Quad",
    description: "2×2 quad grid showing Cameras 01, 02, 03, and 04",
  },
  {
    id: "grid_5",
    label: "11. Five Camera Multi-View",
    shortLabel: "5-Cam Grid",
    description: "Main + 4 sub-cameras live multi-angle broadcast wall",
  },
  {
    id: "pip",
    label: "12. Picture-in-Picture",
    shortLabel: "PiP (Main + 2nd)",
    description: "Full-screen Main Camera with Secondary Camera corner inset",
  },
  {
    id: "main1_pip23",
    label: "13. Cam 01 Main + Cam 02 & 03 Windows",
    shortLabel: "Cam 1 + Dual PiP",
    description: "Camera 01 full frame with Camera 02 and Camera 03 small windows",
  },
  {
    id: "main1_pip4",
    label: "14. Main Cam + 4 Corner Feeds",
    shortLabel: "Main + 4 Feeds",
    description: "Main Camera primary frame with Cameras 02–05 strip inset",
  },
  {
    id: "auction_plus_main",
    label: "15. Live Scorecard Overlay + Main Camera",
    shortLabel: "Scorecard + Main",
    description: "Main Camera positioned in upper/open zone cleanly framed for live scorecard graphics",
  },
];

export const DEFAULT_STUN_SERVERS: RTCIceServer[] = [
  { urls: "stun:stun.l.google.com:19302" },
  { urls: "stun:stun1.l.google.com:19302" },
  { urls: "stun:stun.cloudflare.com:3478" },
];

export function getEffectiveIceServers(
  customIceServers?: RTCIceServer[] | null
): RTCIceServer[] {
  const servers: RTCIceServer[] = [...DEFAULT_STUN_SERVERS];

  const envTurnUrl = process.env.NEXT_PUBLIC_TURN_URL;
  const envTurnUser = process.env.NEXT_PUBLIC_TURN_USERNAME;
  const envTurnCred = process.env.NEXT_PUBLIC_TURN_CREDENTIAL;

  if (envTurnUrl) {
    servers.push({
      urls: envTurnUrl,
      ...(envTurnUser ? { username: envTurnUser } : {}),
      ...(envTurnCred ? { credential: envTurnCred } : {}),
    });
  }

  if (Array.isArray(customIceServers)) {
    for (const item of customIceServers) {
      if (item && item.urls) {
        servers.push(item);
      }
    }
  }

  return servers;
}

export function getResolutionConstraints(
  resolution: CameraResolution,
  fps: CameraFps,
  facingMode: "user" | "environment"
): MediaStreamConstraints {
  const dims =
    resolution === "max"
      ? { width: { ideal: 3840 }, height: { ideal: 2160 } }
      : resolution === "1080p"
        ? { width: { ideal: 1920 }, height: { ideal: 1080 } }
        : resolution === "480p"
          ? { width: { ideal: 854 }, height: { ideal: 480 } }
          : resolution === "360p"
            ? { width: { ideal: 640 }, height: { ideal: 360 } }
            : { width: { ideal: 1280 }, height: { ideal: 720 } };

  return {
    audio: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    },
    video: {
      facingMode: { ideal: facingMode },
      ...dims,
      frameRate: { ideal: fps },
    },
  };
}

export function getAudioOnlyConstraints(opts?: {
  deviceId?: string;
  rawAudio?: boolean;
}): MediaStreamConstraints {
  const raw = Boolean(opts?.rawAudio);
  return {
    video: false,
    audio: {
      ...(opts?.deviceId ? { deviceId: { exact: opts.deviceId } } : {}),
      echoCancellation: !raw,
      noiseSuppression: !raw,
      autoGainControl: !raw,
    },
  };
}

interface ExtendedMediaTrackCapabilities extends MediaTrackCapabilities {
  zoom?: { min: number; max: number; step?: number };
  torch?: boolean;
  focusMode?: string[];
  exposureMode?: string[];
  whiteBalanceMode?: string[];
  exposureCompensation?: { min: number; max: number; step?: number };
}

export interface CameraHardwareCapabilities {
  hardwareMinZoom: number;
  hardwareMaxZoom: number;
  effectiveMaxZoom: number;
  supportsHardwareZoom: boolean;
  supportsTorch: boolean;
  supportsNightExposure: boolean;
}

export function inspectCameraCapabilities(
  track: MediaStreamTrack | null
): CameraHardwareCapabilities {
  if (!track || typeof track.getCapabilities !== "function") {
    return {
      hardwareMinZoom: 1,
      hardwareMaxZoom: 1,
      effectiveMaxZoom: 8,
      supportsHardwareZoom: false,
      supportsTorch: false,
      supportsNightExposure: false,
    };
  }
  try {
    const cap = track.getCapabilities() as ExtendedMediaTrackCapabilities;
    const hwMin = Number((cap.zoom?.min ?? 1).toFixed(2));
    const hwMax = Number((cap.zoom?.max ?? 1).toFixed(2));
    const supportsHardwareZoom = hwMax > 1.05;
    const effectiveMaxZoom = Number(Math.max(8, hwMax).toFixed(1));
    return {
      hardwareMinZoom: hwMin,
      hardwareMaxZoom: hwMax,
      effectiveMaxZoom,
      supportsHardwareZoom,
      supportsTorch: Boolean(cap.torch),
      supportsNightExposure: Boolean(cap.exposureCompensation),
    };
  } catch {
    return {
      hardwareMinZoom: 1,
      hardwareMaxZoom: 1,
      effectiveMaxZoom: 8,
      supportsHardwareZoom: false,
      supportsTorch: false,
      supportsNightExposure: false,
    };
  }
}

export async function applyTrackCameraControls(
  track: MediaStreamTrack | null,
  opts: {
    targetZoom: number;
    nightBoost: boolean;
    torchEnabled: boolean;
  }
): Promise<{ hardwareZoomApplied: number; digitalZoomFactor: number }> {
  if (!track) {
    return {
      hardwareZoomApplied: 1,
      digitalZoomFactor: Math.max(1, Number(opts.targetZoom.toFixed(2))),
    };
  }

  let cap: ExtendedMediaTrackCapabilities = {};
  try {
    if (typeof track.getCapabilities === "function") {
      cap = track.getCapabilities() as ExtendedMediaTrackCapabilities;
    }
  } catch {
    cap = {};
  }

  const advanced: Record<string, unknown> = {};
  const hwMin = cap.zoom?.min ?? 1;
  const hwMax = cap.zoom?.max ?? 1;
  const safeTarget = Math.max(1, opts.targetZoom);
  let hardwareZoomApplied = 1;

  if (cap.zoom && hwMax > 1) {
    hardwareZoomApplied = Number(
      Math.min(hwMax, Math.max(hwMin, safeTarget)).toFixed(2)
    );
    advanced.zoom = hardwareZoomApplied;
  }

  if (Array.isArray(cap.focusMode) && cap.focusMode.includes("continuous")) {
    advanced.focusMode = "continuous";
  }
  if (Array.isArray(cap.exposureMode) && cap.exposureMode.includes("continuous")) {
    advanced.exposureMode = "continuous";
  }
  if (
    Array.isArray(cap.whiteBalanceMode) &&
    cap.whiteBalanceMode.includes("continuous")
  ) {
    advanced.whiteBalanceMode = "continuous";
  }
  if (cap.exposureCompensation) {
    const { min, max } = cap.exposureCompensation;
    const nightComp = Math.min(max, Math.max(min, Math.min(1.5, max * 0.65)));
    advanced.exposureCompensation = opts.nightBoost ? nightComp : 0;
  }
  if (cap.torch) {
    advanced.torch = Boolean(opts.torchEnabled);
  }

  if (Object.keys(advanced).length > 0 && typeof track.applyConstraints === "function") {
    try {
      await track.applyConstraints({
        advanced: [advanced as unknown as MediaTrackConstraintSet],
      });
    } catch {
      // Fallback: try individual critical constraints (zoom / torch) if combined set rejected
      if (typeof advanced.zoom === "number") {
        await track
          .applyConstraints({
            advanced: [{ zoom: advanced.zoom } as unknown as MediaTrackConstraintSet],
          })
          .catch(() => {});
      }
      if (typeof advanced.torch === "boolean") {
        await track
          .applyConstraints({
            advanced: [{ torch: advanced.torch } as unknown as MediaTrackConstraintSet],
          })
          .catch(() => {});
      }
    }
  }

  const digitalZoomFactor = Number(
    Math.max(1, safeTarget / Math.max(1, hardwareZoomApplied)).toFixed(2)
  );
  return { hardwareZoomApplied, digitalZoomFactor };
}
