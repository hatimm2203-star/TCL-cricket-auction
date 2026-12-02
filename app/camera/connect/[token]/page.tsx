"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "next/navigation";
import clsx from "clsx";
import {
  Camera,
  Moon,
  RefreshCw,
  ShieldAlert,
  Square,
  SwitchCamera,
  Video,
  Wifi,
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import {
  getEffectiveIceServers,
  getResolutionConstraints,
} from "@/lib/cameraLayouts";
import { useCameraPublisher, type CameraStatsSample } from "@/lib/cameraWebRTC";
import type {
  CameraFacingMode,
  CameraFps,
  CameraResolution,
  CameraSlotNumber,
} from "@/types";

function getStableDeviceId(): string {
  if (typeof window === "undefined") return "server";
  const key = "tcl_mobile_cam_device_id";
  let existing = sessionStorage.getItem(key);
  if (!existing) {
    existing =
      typeof crypto !== "undefined" && crypto.randomUUID
        ? crypto.randomUUID()
        : `dev-${Math.random().toString(36).slice(2, 12)}`;
    sessionStorage.setItem(key, existing);
  }
  return existing;
}

export default function MobileCameraConnectPage() {
  const params = useParams<{ token: string }>();
  const token = decodeURIComponent(params?.token ?? "");
  const deviceId = useMemo(() => getStableDeviceId(), []);

  const [loading, setLoading] = useState(true);
  const [tokenError, setTokenError] = useState<string | null>(null);
  const [slotNumber, setSlotNumber] = useState<CameraSlotNumber | null>(null);
  const [cameraName, setCameraName] = useState<string>("Camera");
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [signalKey, setSignalKey] = useState<string | null>(null);
  const [customIce, setCustomIce] = useState<RTCIceServer[] | null>(null);
  const [slotEnabled, setSlotEnabled] = useState(true);

  const [facingMode, setFacingMode] = useState<CameraFacingMode>("environment");
  const [resolution, setResolution] = useState<CameraResolution>("720p");
  const [fps, setFps] = useState<CameraFps>(30);

  const [stream, setStream] = useState<MediaStream | null>(null);
  const [streaming, setStreaming] = useState(false);
  const [starting, setStarting] = useState(false);
  const [blackoutMode, setBlackoutMode] = useState(false);
  const [osPausedNotice, setOsPausedNotice] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [stats, setStats] = useState<CameraStatsSample>({
    bitrateKbps: null,
    rttMs: null,
    packetLoss: null,
    networkQuality: "offline",
    viewerCount: 0,
  });

  const previewRef = useRef<HTMLVideoElement | null>(null);
  const wakeLockRef = useRef<{ release: () => Promise<void> } | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const lastTapRef = useRef<number>(0);
  const statsRef = useRef<CameraStatsSample>(stats);
  statsRef.current = stats;

  const iceServers = useMemo(() => getEffectiveIceServers(customIce), [customIce]);

  const validateToken = useCallback(async () => {
    if (!token) {
      setTokenError("Invalid camera link");
      setLoading(false);
      return;
    }

    const { data, error } = await supabase.rpc("validate_camera_connect_token", {
      p_token: token,
      p_device_id: deviceId,
    });

    if (error || !data?.valid) {
      setTokenError(data?.error || error?.message || "Invalid or expired camera link");
      setLoading(false);
      return;
    }

    setTokenError(null);
    setSlotNumber(data.slot_number as CameraSlotNumber);
    setCameraName(data.camera_name ?? `Camera 0${data.slot_number}`);
    setSessionId(data.session_id);
    setSignalKey(data.signal_key);
    setSlotEnabled(Boolean(data.enabled));
    if (data.resolution === "720p" || data.resolution === "1080p") {
      setResolution(data.resolution);
    }
    if (data.fps === 24 || data.fps === 30) {
      setFps(data.fps);
    }
    if (Array.isArray(data.ice_servers_json)) {
      setCustomIce(data.ice_servers_json);
    }
    setLoading(false);
  }, [token, deviceId]);

  useEffect(() => {
    validateToken();
  }, [validateToken]);

  // Attach local camera stream only when not in Screen-Off Saver (saves GPU/battery while WebRTC stays live)
  useEffect(() => {
    const el = previewRef.current;
    if (!el) return;
    if (blackoutMode) {
      el.srcObject = null;
      return;
    }
    el.srcObject = stream;
    if (stream) {
      el.play().catch(() => {});
    }
  }, [stream, blackoutMode]);

  const requestWakeLock = useCallback(() => {
    if (typeof navigator === "undefined" || !("wakeLock" in navigator)) return;
    const wl = (
      navigator as unknown as {
        wakeLock?: { request: (t: string) => Promise<{ release: () => Promise<void> }> };
      }
    ).wakeLock;
    wl?.request("screen")
      .then((lock) => {
        wakeLockRef.current = lock;
      })
      .catch(() => {});
  }, []);

  const releaseWakeLock = useCallback(() => {
    if (wakeLockRef.current) {
      wakeLockRef.current.release().catch(() => {});
      wakeLockRef.current = null;
    }
  }, []);

  const startKeepAliveAudio = useCallback(
    (camLabel: string) => {
      try {
        if (!audioCtxRef.current && typeof window !== "undefined") {
          const Ctx =
            window.AudioContext ||
            (window as unknown as { webkitAudioContext?: typeof AudioContext })
              .webkitAudioContext;
          if (Ctx) {
            const ctx = new Ctx();
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            gain.gain.value = 0.00001; // Inaudible background keep-alive for Android Chrome
            osc.frequency.value = 40;
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start();
            audioCtxRef.current = ctx;
          }
        }
        if ("mediaSession" in navigator && typeof MediaMetadata !== "undefined") {
          navigator.mediaSession.metadata = new MediaMetadata({
            title: `${camLabel} Live`,
            artist: "TCL Cricket Auction Studio",
          });
        }
      } catch {
        // Ignore if browser restricts WebAudio
      }
    },
    []
  );

  const stopKeepAliveAudio = useCallback(() => {
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
  }, []);

  const stopCamera = useCallback(async () => {
    setStreaming(false);
    setBlackoutMode(false);
    setOsPausedNotice(false);
    releaseWakeLock();
    stopKeepAliveAudio();
    if (document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
    }
    setStream((prev) => {
      prev?.getTracks().forEach((t) => t.stop());
      return null;
    });
    if (token) {
      await supabase.rpc("release_camera_slot", {
        p_token: token,
        p_device_id: deviceId,
      });
    }
  }, [token, deviceId, releaseWakeLock, stopKeepAliveAudio]);

  // Cleanup on page close
  useEffect(() => {
    const onUnload = () => {
      if (streaming && token) {
        supabase.rpc("release_camera_slot", {
          p_token: token,
          p_device_id: deviceId,
        });
      }
    };
    window.addEventListener("pagehide", onUnload);
    return () => {
      window.removeEventListener("pagehide", onUnload);
      releaseWakeLock();
      stopKeepAliveAudio();
    };
  }, [streaming, token, deviceId, releaseWakeLock, stopKeepAliveAudio]);

  const acquireCameraStream = useCallback(
    async (
      nextRes: CameraResolution,
      nextFps: CameraFps,
      nextFacing: CameraFacingMode
    ): Promise<MediaStream | null> => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError(
          "Camera API unavailable. Open this URL over HTTPS in Safari (iOS) or Chrome (Android)."
        );
        return null;
      }

      try {
        return await navigator.mediaDevices.getUserMedia(
          getResolutionConstraints(nextRes, nextFps, nextFacing)
        );
      } catch {
        // Fallback if device declines exact 1080p or strict facing constraint
        try {
          return await navigator.mediaDevices.getUserMedia({
            audio: true,
            video: { facingMode: nextFacing },
          });
        } catch (err2) {
          const msg =
            err2 instanceof Error
              ? err2.message
              : "Camera permission denied or camera busy";
          setCameraError(msg);
          return null;
        }
      }
    },
    []
  );

  const handleStartCamera = async () => {
    if (starting || !token) return;
    setCameraError(null);
    setStarting(true);

    try {
      const nextStream = await acquireCameraStream(resolution, fps, facingMode);
      if (!nextStream) return;

      const videoTrack = nextStream.getVideoTracks()[0];
      const deviceLabel = videoTrack?.label || "Mobile Camera";

      const { data, error } = await supabase.rpc("claim_camera_slot", {
        p_token: token,
        p_device_id: deviceId,
        p_device_label: deviceLabel,
        p_facing_mode: facingMode,
        p_resolution: resolution,
        p_fps: fps,
      });

      if (error || !data?.success) {
        nextStream.getTracks().forEach((t) => t.stop());
        setCameraError(data?.error || error?.message || "Could not claim camera slot");
        return;
      }

      setSessionId(data.session_id);
      setSignalKey(data.signal_key);
      setStream((prev) => {
        prev?.getTracks().forEach((t) => t.stop());
        return nextStream;
      });
      setStreaming(true);
      setOsPausedNotice(false);
      requestWakeLock();
      startKeepAliveAudio(cameraName);
    } finally {
      setStarting(false);
    }
  };

  // Re-acquire WakeLock + auto-recover camera tracks if phone OS paused or ended them when locked
  useEffect(() => {
    if (!streaming) return;

    const videoTrack = stream?.getVideoTracks()[0];
    const onMute = () => {
      if (document.visibilityState === "hidden") {
        setOsPausedNotice(true);
      }
    };
    const onUnmute = () => {
      setOsPausedNotice(false);
    };
    const onEnded = () => {
      setOsPausedNotice(true);
    };

    if (videoTrack) {
      videoTrack.addEventListener("mute", onMute);
      videoTrack.addEventListener("unmute", onUnmute);
      videoTrack.addEventListener("ended", onEnded);
    }

    const onVisibility = async () => {
      if (document.visibilityState !== "visible") return;
      requestWakeLock();

      const curVideo = stream?.getVideoTracks()[0];
      if (!curVideo || curVideo.readyState === "ended") {
        const recovered = await acquireCameraStream(resolution, fps, facingMode);
        if (recovered) {
          setStream((prev) => {
            prev?.getTracks().forEach((t) => t.stop());
            return recovered;
          });
          setOsPausedNotice(false);
        }
      } else {
        setOsPausedNotice(curVideo.muted);
      }
    };

    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      if (videoTrack) {
        videoTrack.removeEventListener("mute", onMute);
        videoTrack.removeEventListener("unmute", onUnmute);
        videoTrack.removeEventListener("ended", onEnded);
      }
    };
  }, [
    streaming,
    stream,
    resolution,
    fps,
    facingMode,
    requestWakeLock,
    acquireCameraStream,
  ]);

  const swapStreamLive = async (
    nextRes: CameraResolution,
    nextFps: CameraFps,
    nextFacing: CameraFacingMode
  ) => {
    setResolution(nextRes);
    setFps(nextFps);
    setFacingMode(nextFacing);

    if (!streaming) return;

    const prevStream = stream;
    prevStream?.getTracks().forEach((t) => t.stop());
    const nextStream = await acquireCameraStream(nextRes, nextFps, nextFacing);
    if (nextStream) {
      setStream(nextStream);
    } else {
      await stopCamera();
    }
  };

  useCameraPublisher({
    slotNumber,
    stream,
    streaming: streaming && slotEnabled,
    signalKey,
    sessionId,
    resolution,
    iceServers,
    onStatsSample: (sample) => setStats(sample),
  });

  // Heartbeat loop every 5s while streaming
  useEffect(() => {
    if (!streaming || !token) return;

    const sendHeartbeat = async () => {
      const s = statsRef.current;
      const { data } = await supabase.rpc("heartbeat_camera_slot", {
        p_token: token,
        p_device_id: deviceId,
        p_stats: {
          facing_mode: facingMode,
          resolution,
          fps,
          network_quality: s.networkQuality,
          bitrate_kbps: s.bitrateKbps,
          packet_loss: s.packetLoss,
          rtt_ms: s.rttMs,
        },
      });

      if (data && data.active === false) {
        setCameraError(data.error || "Session disconnected by admin");
        await stopCamera();
        return;
      }

      if (typeof data?.enabled === "boolean") {
        setSlotEnabled(data.enabled);
      }
    };

    sendHeartbeat();
    const timer = setInterval(sendHeartbeat, 5000);
    return () => clearInterval(timer);
  }, [streaming, token, deviceId, facingMode, resolution, fps, stopCamera]);

  if (loading) {
    return (
      <div className="min-h-screen bg-surface-primary flex items-center justify-center p-6 text-txt-secondary font-mono text-sm">
        Validating TCL Camera Link...
      </div>
    );
  }

  if (tokenError || !slotNumber) {
    return (
      <div className="min-h-screen bg-surface-primary flex items-center justify-center p-6 text-white">
        <div className="max-w-sm w-full bg-surface-card border border-accent-red/50 rounded-2xl p-6 text-center space-y-3">
          <ShieldAlert size={36} className="mx-auto text-accent-red" />
          <h1 className="font-display text-2xl tracking-wider">CAMERA LINK UNAVAILABLE</h1>
          <p className="text-sm text-txt-secondary">
            {tokenError || "Ask the Admin in Camera Studio to issue a fresh QR code."}
          </p>
        </div>
      </div>
    );
  }

  const slotLabel = `CAMERA ${String(slotNumber).padStart(2, "0")}`;

  return (
    <div className="min-h-screen bg-surface-primary text-txt-primary flex flex-col justify-between p-4 pb-8 max-w-md mx-auto">
      {/* Top Status Bar */}
      <header className="space-y-2">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-[11px] font-mono uppercase tracking-[0.2em] text-gold">
              TCL CRICKET AUCTION
            </p>
            <h1 className="font-display text-3xl tracking-wider text-white leading-none">
              {slotLabel}
            </h1>
            <p className="text-xs text-txt-secondary">{cameraName}</p>
          </div>
          <span
            className={clsx(
              "px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider border",
              streaming
                ? "bg-accent-green/20 border-accent-green/50 text-accent-green"
                : "bg-surface-card border-border text-txt-secondary"
            )}
          >
            {streaming ? "LIVE" : "STANDBY"}
          </span>
        </div>

        {/* Network & Viewer Stats Pill */}
        <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-surface-card border border-border text-xs font-mono">
          <span className="flex items-center gap-1.5">
            <Wifi
              size={14}
              className={clsx(
                streaming
                  ? stats.networkQuality === "poor"
                    ? "text-accent-red"
                    : stats.networkQuality === "fair"
                      ? "text-yellow-400"
                      : "text-accent-green"
                  : "text-txt-secondary"
              )}
            />
            <span className="capitalize">
              {streaming ? stats.networkQuality : "Ready"}
            </span>
          </span>
          <span className="text-txt-secondary">
            {stats.bitrateKbps ? `${stats.bitrateKbps} kbps` : `${resolution} • ${fps}fps`}
          </span>
          <span className="text-gold">
            {streaming ? `${stats.viewerCount} viewers` : "0 viewers"}
          </span>
        </div>
      </header>

      {/* Local Camera Preview */}
      <div className="my-4 flex-1 flex flex-col justify-center">
        <div className="relative w-full aspect-video rounded-2xl overflow-hidden border-2 border-gold/40 bg-[#050811] flex items-center justify-center shadow-2xl">
          {stream ? (
            <video
              ref={previewRef}
              autoPlay
              playsInline
              muted
              className={clsx(
                "w-full h-full object-cover",
                facingMode === "user" && "scale-x-[-1]"
              )}
            />
          ) : (
            <div className="text-center p-6 space-y-2 text-txt-secondary">
              <Camera size={40} className="mx-auto text-gold opacity-50" />
              <p className="text-sm font-medium text-white">
                Tap &ldquo;Start Camera&rdquo; below to preview &amp; go live
              </p>
              <p className="text-xs">Works in Safari (iOS) &amp; Chrome (Android)</p>
            </div>
          )}

          {streaming && !slotEnabled && (
            <div className="absolute inset-0 bg-black/70 flex items-center justify-center p-4 text-center">
              <p className="text-xs font-mono text-accent-red uppercase">
                Slot temporarily disabled by Admin
              </p>
            </div>
          )}
        </div>

        {cameraError && (
          <div className="mt-3 rounded-xl bg-accent-red/15 border border-accent-red/40 p-3 text-xs text-red-200">
            {cameraError}
          </div>
        )}
      </div>

      {/* Mobile Controls */}
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className="block text-[11px] text-txt-secondary uppercase mb-1">
              Resolution
            </label>
            <select
              value={resolution}
              onChange={(e) =>
                swapStreamLive(e.target.value as CameraResolution, fps, facingMode)
              }
              className="w-full px-3 py-2.5 bg-surface-card border border-border rounded-xl text-sm font-mono text-white focus:outline-none focus:border-gold"
            >
              <option value="720p">720p (Recommended)</option>
              <option value="1080p">1080p HD</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] text-txt-secondary uppercase mb-1">
              Frame Rate
            </label>
            <select
              value={fps}
              onChange={(e) =>
                swapStreamLive(resolution, Number(e.target.value) as CameraFps, facingMode)
              }
              className="w-full px-3 py-2.5 bg-surface-card border border-border rounded-xl text-sm font-mono text-white focus:outline-none focus:border-gold"
            >
              <option value={30}>30 FPS</option>
              <option value={24}>24 FPS</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() =>
              swapStreamLive(
                resolution,
                fps,
                facingMode === "environment" ? "user" : "environment"
              )
            }
            className="flex items-center justify-center gap-2 py-3 rounded-xl bg-surface-card border border-border text-sm font-medium text-white hover:border-gold transition-colors"
          >
            <SwitchCamera size={17} className="text-gold" />
            {facingMode === "environment" ? "Rear Cam" : "Front Cam"}
          </button>

          <button
            type="button"
            onClick={() => {
              if (streaming) {
                swapStreamLive(resolution, fps, facingMode);
              } else {
                validateToken();
              }
            }}
            className="flex items-center justify-center gap-2 py-3 rounded-xl bg-surface-card border border-border text-sm font-medium text-white hover:border-accent-blue transition-colors"
          >
            <RefreshCw size={16} className="text-accent-blue" />
            Reconnect
          </button>
        </div>

        {osPausedNotice && (
          <div className="mt-3 rounded-xl bg-yellow-500/15 border border-yellow-500/40 p-3 text-xs text-yellow-200">
            Phone OS paused camera while locked. Use <strong>Screen Off Saver Mode</strong> below instead of the power button to keep camera live continuously.
          </div>
        )}

        {!streaming ? (
          <button
            type="button"
            disabled={starting}
            onClick={handleStartCamera}
            className="w-full py-4 rounded-xl bg-accent-green hover:bg-accent-green/90 text-white font-display text-2xl tracking-wider flex items-center justify-center gap-2.5 shadow-lg transition-colors disabled:opacity-50"
          >
            <Video size={22} />
            {starting ? "CONNECTING..." : "START CAMERA"}
          </button>
        ) : (
          <div className="space-y-2.5">
            <button
              type="button"
              onClick={() => {
                requestWakeLock();
                document.documentElement.requestFullscreen?.().catch(() => {});
                setBlackoutMode(true);
              }}
              className="w-full py-3.5 rounded-xl bg-surface-card border border-gold/50 hover:border-gold text-gold font-display text-xl tracking-wider flex items-center justify-center gap-2 shadow transition-colors"
            >
              <Moon size={18} />
              SCREEN OFF MODE (KEEP CAM LIVE)
            </button>

            <button
              type="button"
              onClick={stopCamera}
              className="w-full py-4 rounded-xl bg-accent-red hover:bg-accent-red/90 text-white font-display text-2xl tracking-wider flex items-center justify-center gap-2.5 shadow-lg transition-colors"
            >
              <Square size={20} />
              STOP CAMERA
            </button>
          </div>
        )}
      </div>

      {/* Pure Black OLED Screen-Off Saver (double-tap to wake controls, keeps WebRTC streaming) */}
      {streaming && blackoutMode && (
        <div
          onClick={() => {
            const now = Date.now();
            if (now - lastTapRef.current < 450) {
              setBlackoutMode(false);
              if (document.fullscreenElement) {
                document.exitFullscreen?.().catch(() => {});
              }
            } else {
              lastTapRef.current = now;
            }
          }}
          className="fixed inset-0 z-50 bg-black flex flex-col items-center justify-between py-12 px-6 select-none cursor-pointer"
        >
          <div className="opacity-25 flex items-center gap-2 text-xs font-mono text-white">
            <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
            {slotLabel} • LIVE ({stats.viewerCount} viewers)
          </div>
          <div className="opacity-20 text-center space-y-1 text-white">
            <Moon size={28} className="mx-auto" />
            <p className="text-xs font-mono uppercase tracking-widest">
              Screen Off Saver Active
            </p>
            <p className="text-[11px] font-mono">
              Double-tap anywhere to wake controls
            </p>
          </div>
          <div className="opacity-20 text-[10px] font-mono text-white">
            Camera &amp; Mic transmitting normally
          </div>
        </div>
      )}
    </div>
  );
}
