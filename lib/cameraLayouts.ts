import type { CameraLayoutId } from "@/types";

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
    id: "split_1_2",
    label: "4. Camera 01 + Camera 02 Split",
    shortLabel: "Split 1 + 2",
    description: "Side-by-side 50/50 split screen of Cameras 01 and 02",
  },
  {
    id: "split_1_3",
    label: "5. Camera 01 + Camera 03 Split",
    shortLabel: "Split 1 + 3",
    description: "Side-by-side 50/50 split screen of Cameras 01 and 03",
  },
  {
    id: "split_2_3",
    label: "6. Camera 02 + Camera 03 Split",
    shortLabel: "Split 2 + 3",
    description: "Side-by-side 50/50 split screen of Cameras 02 and 03",
  },
  {
    id: "grid_3",
    label: "7. Three Camera Grid",
    shortLabel: "3-Cam Grid",
    description: "Balanced studio grid showing Cameras 01, 02, and 03",
  },
  {
    id: "pip",
    label: "8. Picture-in-Picture",
    shortLabel: "PiP (Main + 2nd)",
    description: "Full-screen Main Camera with Secondary Camera corner inset",
  },
  {
    id: "main1_pip23",
    label: "9. Cam 01 Main + Cam 02 & 03 Windows",
    shortLabel: "Cam 1 + Dual PiP",
    description: "Camera 01 full frame with Camera 02 and Camera 03 small windows",
  },
  {
    id: "auction_plus_main",
    label: "10. Live Scorecard Overlay + Main Camera",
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
  resolution: "720p" | "1080p",
  fps: 24 | 30,
  facingMode: "user" | "environment"
): MediaStreamConstraints {
  const is1080 = resolution === "1080p";
  return {
    audio: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    },
    video: {
      facingMode: { ideal: facingMode },
      width: { ideal: is1080 ? 1920 : 1280 },
      height: { ideal: is1080 ? 1080 : 720 },
      frameRate: { ideal: fps, max: fps },
    },
  };
}
