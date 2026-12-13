"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "next/navigation";
import clsx from "clsx";
import {
  Camera,
  Flashlight,
  Mic,
  MicOff,
  Moon,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Square,
  SwitchCamera,
  Video,
  Wifi,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import {
  applyTrackCameraControls,
  getAudioOnlyConstraints,
  getEffectiveIceServers,
  getResolutionConstraints,
  inspectCameraCapabilities,
  MIC_SLOT_NUMBER,
} from "@/lib/cameraLayouts";
import {
  useCameraPublisher,
  type CameraRemoteControlPayload,
  type CameraStatsSample,
} from "@/lib/cameraWebRTC";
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
  const [resolution, setResolution] = useState<CameraResolution>("max");
  const [fps, setFps] = useState<CameraFps>(30);
  const [zoomLevel, setZoomLevel] = useState<number>(1);
  const [maxZoom, setMaxZoom] = useState<number>(8);
  const [hardwareMaxZoom, setHardwareMaxZoom] = useState<number>(1);
  const [digitalZoomFactor, setDigitalZoomFactor] = useState<number>(1);
  const [nightBoost, setNightBoost] = useState<boolean>(true);
  const [torchEnabled, setTorchEnabled] = useState<boolean>(false);
  const [supportsTorch, setSupportsTorch] = useState<boolean>(false);

  // Dedicated Microphone mode (Slot 6) state
  const [audioDevices, setAudioDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedAudioDeviceId, setSelectedAudioDeviceId] = useState<string>("");
  const [rawAudioMode, setRawAudioMode] = useState<boolean>(false);
  const [localMicMuted, setLocalMicMuted] = useState<boolean>(false);
  const [audioLevel, setAudioLevel] = useState<number>(0);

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
  const streamRef = useRef<MediaStream | null>(stream);
  streamRef.current = stream;
  const streamingRef = useRef<boolean>(streaming);
  streamingRef.current = streaming;
  const resolutionRef = useRef<CameraResolution>(resolution);
  resolutionRef.current = resolution;
  const fpsRef = useRef<CameraFps>(fps);
  fpsRef.current = fps;
  const facingModeRef = useRef<CameraFacingMode>(facingMode);
  facingModeRef.current = facingMode;
  const zoomLevelRef = useRef<number>(zoomLevel);
  zoomLevelRef.current = zoomLevel;
  const maxZoomRef = useRef<number>(maxZoom);
  maxZoomRef.current = maxZoom;
  const hardwareMaxZoomRef = useRef<number>(hardwareMaxZoom);
  hardwareMaxZoomRef.current = hardwareMaxZoom;
  const nightBoostRef = useRef<boolean>(nightBoost);
  nightBoostRef.current = nightBoost;
  const torchEnabledRef = useRef<boolean>(torchEnabled);
  torchEnabledRef.current = torchEnabled;
  const pendingUserFlagsRef = useRef<{
    zoom?: boolean;
    night?: boolean;
    torch?: boolean;
  }>({});
  const isDedicatedMic = slotNumber === MIC_SLOT_NUMBER;
  const isDedicatedMicRef = useRef<boolean>(false);
  isDedicatedMicRef.current = isDedicatedMic;
  const selectedAudioDeviceIdRef = useRef<string>("");
  selectedAudioDeviceIdRef.current = selectedAudioDeviceId;
  const rawAudioModeRef = useRef<boolean>(false);
  rawAudioModeRef.current = rawAudioMode;
  const localMicMutedRef = useRef<boolean>(false);
  localMicMutedRef.current = localMicMuted;
  const heartbeatInFlightRef = useRef<boolean>(false);
  const flushHeartbeatTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const refreshAudioDevices = useCallback(async () => {
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.enumerateDevices) return;
    try {
      const list = await navigator.mediaDevices.enumerateDevices();
      const inputs = list.filter((d) => d.kind === "audioinput");
      setAudioDevices(inputs);
      if (!selectedAudioDeviceIdRef.current && inputs[0]?.deviceId) {
        setSelectedAudioDeviceId(inputs[0].deviceId);
      }
    } catch {
      // Ignore device enumeration errors prior to mic permission
    }
  }, []);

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
    if (
      data.resolution === "360p" ||
      data.resolution === "480p" ||
      data.resolution === "720p" ||
      data.resolution === "1080p" ||
      data.resolution === "max"
    ) {
      setResolution(data.resolution);
    }
    if (data.slot_number === MIC_SLOT_NUMBER) {
      refreshAudioDevices();
    }
    if (data.fps === 24 || data.fps === 30 || data.fps === 60) {
      setFps(data.fps);
    }
    if (typeof data.zoom_level === "number" && data.zoom_level >= 1) {
      setZoomLevel(Number(data.zoom_level));
    }
    if (typeof data.max_zoom === "number" && data.max_zoom >= 2) {
      setMaxZoom(Number(data.max_zoom));
    }
    if (typeof data.night_boost === "boolean") {
      setNightBoost(data.night_boost);
    }
    if (typeof data.torch_enabled === "boolean") {
      setTorchEnabled(data.torch_enabled);
    }
    if (Array.isArray(data.ice_servers_json)) {
      setCustomIce(data.ice_servers_json);
    }
    setLoading(false);
  }, [token, deviceId, refreshAudioDevices]);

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
            artist: "TCL Live Broadcast Studio",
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
      nextFacing: CameraFacingMode,
      micDeviceOverride?: string,
      rawOverride?: boolean
    ): Promise<MediaStream | null> => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError(
          "Media API unavailable. Open this URL over HTTPS in Safari (iOS) or Chrome (Android)."
        );
        return null;
      }

      if (isDedicatedMicRef.current) {
        try {
          const targetDeviceId =
            micDeviceOverride !== undefined
              ? micDeviceOverride
              : selectedAudioDeviceIdRef.current;
          const targetRaw =
            rawOverride !== undefined ? rawOverride : rawAudioModeRef.current;
          const s = await navigator.mediaDevices.getUserMedia(
            getAudioOnlyConstraints({
              deviceId: targetDeviceId || undefined,
              rawAudio: targetRaw,
            })
          );
          const track = s.getAudioTracks()[0];
          if (track) track.enabled = !localMicMutedRef.current;
          refreshAudioDevices();
          return s;
        } catch {
          try {
            const fallback = await navigator.mediaDevices.getUserMedia({
              video: false,
              audio: true,
            });
            const track = fallback.getAudioTracks()[0];
            if (track) track.enabled = !localMicMutedRef.current;
            refreshAudioDevices();
            return fallback;
          } catch (errMic) {
            const msg =
              errMic instanceof Error
                ? errMic.message
                : "Microphone permission denied or microphone busy";
            setCameraError(msg);
            return null;
          }
        }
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
    [refreshAudioDevices]
  );

  const syncTrackControls = useCallback(
    async (
      targetStream: MediaStream | null,
      nextZoom: number,
      nextNight: boolean,
      nextTorch: boolean
    ) => {
      const videoTrack = targetStream?.getVideoTracks()[0] ?? null;
      const caps = inspectCameraCapabilities(videoTrack);
      setHardwareMaxZoom(caps.hardwareMaxZoom);
      setMaxZoom(caps.effectiveMaxZoom);
      setSupportsTorch(caps.supportsTorch);

      const clampedZoom = Number(
        Math.min(caps.effectiveMaxZoom, Math.max(1, nextZoom)).toFixed(1)
      );
      setZoomLevel(clampedZoom);

      const applied = await applyTrackCameraControls(videoTrack, {
        targetZoom: clampedZoom,
        nightBoost: nextNight,
        torchEnabled: nextTorch,
      });
      setDigitalZoomFactor(applied.digitalZoomFactor);
      return { clampedZoom, caps };
    },
    []
  );

  const flushCameraStateHeartbeat = useCallback(
    async (overrides?: {
      zoom?: number;
      night?: boolean;
      torch?: boolean;
      userZoomChanged?: boolean;
      userNightChanged?: boolean;
      userTorchChanged?: boolean;
    }) => {
      if (!token) return;
      if (flushHeartbeatTimerRef.current) clearTimeout(flushHeartbeatTimerRef.current);
      flushHeartbeatTimerRef.current = setTimeout(async () => {
        if (heartbeatInFlightRef.current) return;
        heartbeatInFlightRef.current = true;
        try {
          const s = statsRef.current;
          await supabase.rpc("heartbeat_camera_slot", {
            p_token: token,
            p_device_id: deviceId,
            p_stats: {
              facing_mode: facingModeRef.current,
              resolution: resolutionRef.current,
              fps: fpsRef.current,
              zoom_level: overrides?.zoom ?? zoomLevelRef.current,
              max_zoom: maxZoomRef.current,
              hardware_max_zoom: hardwareMaxZoomRef.current,
              night_boost: overrides?.night ?? nightBoostRef.current,
              torch_enabled: overrides?.torch ?? torchEnabledRef.current,
              user_zoom_changed: Boolean(overrides?.userZoomChanged),
              user_night_changed: Boolean(overrides?.userNightChanged),
              user_torch_changed: Boolean(overrides?.userTorchChanged),
              network_quality: s.networkQuality,
              bitrate_kbps: s.bitrateKbps,
              packet_loss: s.packetLoss,
              rtt_ms: s.rttMs,
            },
          });
        } finally {
          heartbeatInFlightRef.current = false;
        }
      }, 250);
    },
    [token, deviceId]
  );

  const handleStartCamera = async () => {
    if (starting || !token) return;
    setCameraError(null);
    setStarting(true);

    try {
      const nextStream = await acquireCameraStream(resolution, fps, facingMode);
      if (!nextStream) return;

      const audioTrack = nextStream.getAudioTracks()[0];
      const videoTrack = nextStream.getVideoTracks()[0];
      const deviceLabel = isDedicatedMicRef.current
        ? audioTrack?.label || "Dedicated Microphone"
        : videoTrack?.label || "Mobile Camera";

      let clampedZoom = 1;
      let effectiveMax = 1;
      let hwMax = 1;
      if (!isDedicatedMicRef.current) {
        const synced = await syncTrackControls(
          nextStream,
          zoomLevel,
          nightBoost,
          torchEnabled
        );
        clampedZoom = synced.clampedZoom;
        effectiveMax = synced.caps.effectiveMaxZoom;
        hwMax = synced.caps.hardwareMaxZoom;
      }

      const { data, error } = await supabase.rpc("claim_camera_slot", {
        p_token: token,
        p_device_id: deviceId,
        p_device_label: deviceLabel,
        p_facing_mode: facingMode,
        p_resolution: isDedicatedMicRef.current ? "360p" : resolution,
        p_fps: isDedicatedMicRef.current ? 24 : fps,
      });

      if (error || !data?.success) {
        nextStream.getTracks().forEach((t) => t.stop());
        setCameraError(
          data?.error ||
            error?.message ||
            (isDedicatedMicRef.current
              ? "Could not claim microphone slot"
              : "Could not claim camera slot")
        );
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
      // Sync max hardware capability immediately
      supabase.rpc("heartbeat_camera_slot", {
        p_token: token,
        p_device_id: deviceId,
        p_stats: {
          facing_mode: facingMode,
          resolution: isDedicatedMicRef.current ? "360p" : resolution,
          fps: isDedicatedMicRef.current ? 24 : fps,
          zoom_level: clampedZoom,
          max_zoom: effectiveMax,
          hardware_max_zoom: hwMax,
          night_boost: isDedicatedMicRef.current ? false : nightBoost,
          torch_enabled: isDedicatedMicRef.current ? false : torchEnabled,
          user_zoom_changed: true,
          user_night_changed: true,
        },
      }).then(() => {}, () => {});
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

      if (isDedicatedMicRef.current) {
        const curAudio = stream?.getAudioTracks()[0];
        if (!curAudio || curAudio.readyState === "ended") {
          const recovered = await acquireCameraStream(resolution, fps, facingMode);
          if (recovered) {
            setStream((prev) => {
              prev?.getTracks().forEach((t) => t.stop());
              return recovered;
            });
            setOsPausedNotice(false);
          }
        }
        return;
      }

      const curVideo = stream?.getVideoTracks()[0];
      if (!curVideo || curVideo.readyState === "ended") {
        const recovered = await acquireCameraStream(resolution, fps, facingMode);
        if (recovered) {
          await syncTrackControls(
            recovered,
            zoomLevelRef.current,
            nightBoostRef.current,
            torchEnabledRef.current
          );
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
    syncTrackControls,
  ]);

  const swapStreamLive = useCallback(
    async (
      nextRes: CameraResolution,
      nextFps: CameraFps,
      nextFacing: CameraFacingMode
    ) => {
      setResolution(nextRes);
      setFps(nextFps);
      setFacingMode(nextFacing);

      if (!streamingRef.current) return;

      const prevStream = streamRef.current;
      prevStream?.getTracks().forEach((t) => t.stop());
      const nextStream = await acquireCameraStream(nextRes, nextFps, nextFacing);
      if (nextStream) {
        await syncTrackControls(
          nextStream,
          zoomLevelRef.current,
          nightBoostRef.current,
          nextFacing === "user" ? false : torchEnabledRef.current
        );
        if (nextFacing === "user") setTorchEnabled(false);
        setStream(nextStream);
      } else {
        await stopCamera();
      }
    },
    [acquireCameraStream, syncTrackControls, stopCamera]
  );

  const swapMicLive = useCallback(
    async (nextDeviceId: string, nextRawAudio: boolean) => {
      setSelectedAudioDeviceId(nextDeviceId);
      setRawAudioMode(nextRawAudio);
      if (!streamingRef.current) return;

      const prevStream = streamRef.current;
      prevStream?.getTracks().forEach((t) => t.stop());
      const nextStream = await acquireCameraStream(
        resolutionRef.current,
        fpsRef.current,
        facingModeRef.current,
        nextDeviceId,
        nextRawAudio
      );
      if (nextStream) {
        setStream(nextStream);
      } else {
        await stopCamera();
      }
    },
    [acquireCameraStream, stopCamera]
  );

  // Live audio VU level meter for Dedicated Mic slot (no speaker output = zero feedback)
  useEffect(() => {
    if (!streaming || !isDedicatedMic || !stream) {
      setAudioLevel(0);
      return;
    }
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;

    let ctx: AudioContext | null = null;
    let timer: ReturnType<typeof setInterval> | null = null;
    try {
      ctx = new Ctx();
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      src.connect(analyser);
      const buf = new Uint8Array(analyser.frequencyBinCount);
      timer = setInterval(() => {
        if (localMicMutedRef.current) {
          setAudioLevel(0);
          return;
        }
        analyser.getByteTimeDomainData(buf);
        let sum = 0;
        for (let i = 0; i < buf.length; i++) {
          const v = (buf[i] - 128) / 128;
          sum += v * v;
        }
        const rms = Math.sqrt(sum / buf.length);
        setAudioLevel(Math.min(100, Math.round(rms * 280)));
      }, 65);
    } catch {
      // Ignore if AudioContext fails
    }

    return () => {
      if (timer) clearInterval(timer);
      if (ctx) ctx.close().catch(() => {});
    };
  }, [streaming, isDedicatedMic, stream]);

  const handleLocalZoomChange = useCallback(
    (nextZoom: number) => {
      const clamped = Number(
        Math.min(maxZoomRef.current, Math.max(1, nextZoom)).toFixed(1)
      );
      setZoomLevel(clamped);
      pendingUserFlagsRef.current.zoom = true;
      syncTrackControls(
        streamRef.current,
        clamped,
        nightBoostRef.current,
        torchEnabledRef.current
      );
      if (streamingRef.current) {
        flushCameraStateHeartbeat({ zoom: clamped, userZoomChanged: true }).catch(
          () => {}
        );
      }
    },
    [syncTrackControls, flushCameraStateHeartbeat]
  );

  const handleToggleNightBoost = useCallback(() => {
    const next = !nightBoostRef.current;
    setNightBoost(next);
    pendingUserFlagsRef.current.night = true;
    syncTrackControls(
      streamRef.current,
      zoomLevelRef.current,
      next,
      torchEnabledRef.current
    );
    if (streamingRef.current) {
      flushCameraStateHeartbeat({ night: next, userNightChanged: true }).catch(
        () => {}
      );
    }
  }, [syncTrackControls, flushCameraStateHeartbeat]);

  const handleToggleTorch = useCallback(() => {
    const next = !torchEnabledRef.current;
    setTorchEnabled(next);
    pendingUserFlagsRef.current.torch = true;
    syncTrackControls(
      streamRef.current,
      zoomLevelRef.current,
      nightBoostRef.current,
      next
    );
    if (streamingRef.current) {
      flushCameraStateHeartbeat({ torch: next, userTorchChanged: true }).catch(
        () => {}
      );
    }
  }, [syncTrackControls, flushCameraStateHeartbeat]);

  const handleRemoteControl = useCallback(
    async (cmd: CameraRemoteControlPayload) => {
      let nextZoom = zoomLevelRef.current;
      let nextNight = nightBoostRef.current;
      let nextTorch = torchEnabledRef.current;
      let trackChanged = false;

      if (typeof cmd.zoom_level === "number") {
        nextZoom = Number(
          Math.min(maxZoomRef.current, Math.max(1, cmd.zoom_level)).toFixed(1)
        );
        setZoomLevel(nextZoom);
        trackChanged = true;
      }
      if (typeof cmd.night_boost === "boolean") {
        nextNight = cmd.night_boost;
        setNightBoost(nextNight);
        trackChanged = true;
      }
      if (typeof cmd.torch_enabled === "boolean") {
        nextTorch = cmd.torch_enabled;
        setTorchEnabled(nextTorch);
        trackChanged = true;
      }

      if (
        (cmd.resolution && cmd.resolution !== resolutionRef.current) ||
        (cmd.fps && cmd.fps !== fpsRef.current)
      ) {
        await swapStreamLive(
          cmd.resolution ?? resolutionRef.current,
          cmd.fps ?? fpsRef.current,
          facingModeRef.current
        );
      } else if (trackChanged) {
        await syncTrackControls(streamRef.current, nextZoom, nextNight, nextTorch);
      }
    },
    [swapStreamLive, syncTrackControls]
  );

  useCameraPublisher({
    slotNumber,
    stream,
    streaming: streaming && slotEnabled,
    signalKey,
    sessionId,
    resolution,
    iceServers,
    onStatsSample: (sample) => setStats(sample),
    onRemoteControl: handleRemoteControl,
  });

  // Heartbeat loop every 8s while streaming (serialized to avoid connection storms)
  useEffect(() => {
    if (!streaming || !token) return;

    const sendHeartbeat = async () => {
      if (heartbeatInFlightRef.current) return;
      heartbeatInFlightRef.current = true;
      try {
        const s = statsRef.current;
        const flags = pendingUserFlagsRef.current;
        pendingUserFlagsRef.current = {};

        const { data } = await supabase.rpc("heartbeat_camera_slot", {
          p_token: token,
          p_device_id: deviceId,
          p_stats: {
            facing_mode: facingMode,
            resolution,
            fps,
            zoom_level: zoomLevelRef.current,
            max_zoom: maxZoomRef.current,
            hardware_max_zoom: hardwareMaxZoomRef.current,
            night_boost: nightBoostRef.current,
            torch_enabled: torchEnabledRef.current,
            user_zoom_changed: Boolean(flags.zoom),
            user_night_changed: Boolean(flags.night),
            user_torch_changed: Boolean(flags.torch),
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

        // Apply any remote updates made from Camera Control / Studio
        const targetRes = data?.target_resolution as CameraResolution | undefined;
        const targetFps = data?.target_fps as CameraFps | undefined;
        const targetZoom =
          typeof data?.target_zoom === "number" ? Number(data.target_zoom) : undefined;
        const targetNight =
          typeof data?.target_night_boost === "boolean"
            ? Boolean(data.target_night_boost)
            : undefined;
        const targetTorch =
          typeof data?.target_torch_enabled === "boolean"
            ? Boolean(data.target_torch_enabled)
            : undefined;

        if (
          (targetRes && targetRes !== resolutionRef.current) ||
          (targetFps && targetFps !== fpsRef.current)
        ) {
          await swapStreamLive(
            targetRes ?? resolutionRef.current,
            targetFps ?? fpsRef.current,
            facingModeRef.current
          );
        } else {
          let shouldSync = false;
          let z = zoomLevelRef.current;
          let nb = nightBoostRef.current;
          let tr = torchEnabledRef.current;
          if (!flags.zoom && targetZoom !== undefined && Math.abs(targetZoom - z) > 0.05) {
            z = targetZoom;
            setZoomLevel(z);
            shouldSync = true;
          }
          if (!flags.night && targetNight !== undefined && targetNight !== nb) {
            nb = targetNight;
            setNightBoost(nb);
            shouldSync = true;
          }
          if (!flags.torch && targetTorch !== undefined && targetTorch !== tr) {
            tr = targetTorch;
            setTorchEnabled(tr);
            shouldSync = true;
          }
          if (shouldSync) {
            await syncTrackControls(streamRef.current, z, nb, tr);
          }
        }
      } finally {
        heartbeatInFlightRef.current = false;
      }
    };

    sendHeartbeat();
    const timer = setInterval(sendHeartbeat, 8000);
    return () => {
      clearInterval(timer);
      if (flushHeartbeatTimerRef.current) clearTimeout(flushHeartbeatTimerRef.current);
    };
  }, [
    streaming,
    token,
    deviceId,
    facingMode,
    resolution,
    fps,
    stopCamera,
    swapStreamLive,
    syncTrackControls,
  ]);

  if (loading) {
    return (
      <div className="min-h-screen bg-surface-primary flex items-center justify-center p-6 text-txt-secondary font-mono text-sm">
        Validating TCL Camera Link...
      </div>
    );
  }

  if (tokenError || !slotNumber) {
    return (
      <div className="min-h-screen bg-surface-primary flex items-center justify-center p-6 text-txt-primary">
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

  const slotLabel = isDedicatedMic
    ? "DEDICATED MIC 01"
    : `CAMERA ${String(slotNumber).padStart(2, "0")}`;

  return (
    <div className="min-h-screen bg-surface-primary text-txt-primary flex flex-col justify-between p-4 pb-8 max-w-md mx-auto">
      {/* Top Status Bar — Cricbuzz Emerald Header Card */}
      <header className="space-y-2">
        <div className="flex items-center justify-between rounded-xl bg-[#009270] text-white px-4 py-3 shadow-sm">
          <div>
            <p className="text-[10px] font-mono uppercase tracking-[0.2em] text-emerald-100">
              {isDedicatedMic ? "TCL AUDIO BROADCAST" : "TCL LIVE BROADCAST"}
            </p>
            <h1 className="font-display text-3xl tracking-wider text-white leading-none">
              {slotLabel}
            </h1>
            <p className="text-xs text-emerald-50">{cameraName}</p>
          </div>
          <span
            className={clsx(
              "px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider border",
              streaming
                ? "bg-white text-[#007e60] border-white"
                : "bg-white/15 border-white/30 text-white"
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
            {stats.bitrateKbps
              ? `${stats.bitrateKbps} kbps`
              : isDedicatedMic
                ? "Audio Only • ~48k"
                : `${resolution} • ${fps}fps`}
          </span>
          <span className="text-gold">
            {streaming ? `${stats.viewerCount} viewers` : "0 viewers"}
          </span>
        </div>
      </header>

      {/* Main Live Monitor (Audio Meter for Dedicated Mic OR Video Preview for Camera) */}
      <div className="my-4 flex-1 flex flex-col justify-center">
        {isDedicatedMic ? (
          <div className="relative w-full rounded-2xl border-2 border-emerald-400/50 bg-[#071124] p-6 flex flex-col items-center justify-center gap-4 shadow-2xl">
            <div
              className={clsx(
                "w-20 h-20 rounded-full flex items-center justify-center border-2 transition-all",
                streaming && !localMicMuted
                  ? "bg-emerald-500/20 border-emerald-400 text-emerald-300 shadow-[0_0_25px_rgba(16,185,129,0.4)]"
                  : streaming && localMicMuted
                    ? "bg-rose-500/20 border-rose-400 text-rose-300"
                    : "bg-surface-card border-border text-gold"
              )}
            >
              {localMicMuted ? <MicOff size={34} /> : <Mic size={34} />}
            </div>

            <div className="text-center space-y-1">
              <p className="font-display text-2xl tracking-wider text-white">
                {streaming
                  ? localMicMuted
                    ? "MICROPHONE MUTED"
                    : "AUDIO TRANSMITTING LIVE"
                  : "DEDICATED AUDIO SOURCE"}
              </p>
              <p className="text-xs font-mono text-txt-secondary truncate max-w-[280px]">
                {audioDevices.find((d) => d.deviceId === selectedAudioDeviceId)?.label ||
                  stream?.getAudioTracks()[0]?.label ||
                  "Default / External USB / Wireless Mic"}
              </p>
            </div>

            {/* Live VU Audio Level Meter */}
            <div className="w-full space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-mono text-txt-secondary">
                <span>MIC LEVEL</span>
                <span className={audioLevel > 85 ? "text-rose-400 font-bold" : "text-emerald-300"}>
                  {streaming ? (localMicMuted ? "MUTED" : `${audioLevel}%`) : "STANDBY"}
                </span>
              </div>
              <div className="w-full h-3.5 rounded-full bg-surface-primary border border-border overflow-hidden p-0.5">
                <div
                  className={clsx(
                    "h-full rounded-full transition-all duration-75",
                    audioLevel > 85
                      ? "bg-gradient-to-r from-emerald-400 via-amber-400 to-rose-500"
                      : audioLevel > 50
                        ? "bg-gradient-to-r from-emerald-400 to-amber-400"
                        : "bg-emerald-400"
                  )}
                  style={{ width: `${streaming && !localMicMuted ? Math.max(4, audioLevel) : 0}%` }}
                />
              </div>
            </div>

            {streaming && !slotEnabled && (
              <div className="absolute inset-0 rounded-2xl bg-black/75 flex items-center justify-center p-4 text-center">
                <p className="text-xs font-mono text-accent-red uppercase">
                  Mic slot temporarily disabled by Admin
                </p>
              </div>
            )}
          </div>
        ) : (
          <div className="relative w-full aspect-video rounded-2xl overflow-hidden border-2 border-gold/40 bg-[#050811] flex items-center justify-center shadow-2xl">
            {stream ? (
              <>
                <video
                  ref={previewRef}
                  autoPlay
                  playsInline
                  muted
                  className="w-full h-full object-cover transition-transform duration-150"
                  style={{
                    transform:
                      [
                        facingMode === "user" ? "scaleX(-1)" : "",
                        digitalZoomFactor > 1.01 ? `scale(${digitalZoomFactor})` : "",
                      ]
                        .filter(Boolean)
                        .join(" ") || undefined,
                    filter: nightBoost
                      ? "brightness(1.12) contrast(1.08) saturate(1.05)"
                      : undefined,
                  }}
                />
                <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5">
                  {zoomLevel > 1.05 && (
                    <span className="px-2 py-0.5 rounded-full bg-black/75 border border-gold/60 text-[11px] font-mono font-bold text-gold">
                      {zoomLevel.toFixed(1)}×
                    </span>
                  )}
                  {nightBoost && (
                    <span className="px-2 py-0.5 rounded-full bg-black/75 border border-sky-400/50 text-[10px] font-mono font-semibold text-sky-300 flex items-center gap-1">
                      <Sparkles size={10} /> NIGHT
                    </span>
                  )}
                  {torchEnabled && (
                    <span className="px-2 py-0.5 rounded-full bg-black/75 border border-yellow-400/60 text-[10px] font-mono font-semibold text-yellow-300 flex items-center gap-1">
                      <Flashlight size={10} /> TORCH
                    </span>
                  )}
                </div>
              </>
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
        )}

        {cameraError && (
          <div className="mt-3 rounded-xl bg-accent-red/15 border border-accent-red/40 p-3 text-xs text-red-200">
            {cameraError}
          </div>
        )}
      </div>

      {/* Mobile / Dedicated Mic Controls */}
      <div className="space-y-3">
        {isDedicatedMic ? (
          <>
            <div className="rounded-xl bg-surface-card border border-border p-3 space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-[11px] text-txt-secondary uppercase font-semibold">
                  Select Microphone Input
                </label>
                <button
                  type="button"
                  onClick={refreshAudioDevices}
                  className="text-[11px] text-gold hover:underline font-mono inline-flex items-center gap-1"
                >
                  <RefreshCw size={11} /> Refresh
                </button>
              </div>
              <select
                value={selectedAudioDeviceId}
                onChange={(e) => swapMicLive(e.target.value, rawAudioMode)}
                className="w-full px-3 py-2.5 bg-surface-secondary border border-border rounded-xl text-sm text-txt-primary focus:outline-none focus:border-gold"
              >
                {audioDevices.length === 0 ? (
                  <option value="">Default System / External Mic</option>
                ) : (
                  audioDevices.map((d, i) => (
                    <option key={d.deviceId || i} value={d.deviceId}>
                      {d.label || `Microphone ${i + 1}`}
                    </option>
                  ))
                )}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  const nextMuted = !localMicMuted;
                  setLocalMicMuted(nextMuted);
                  const track = stream?.getAudioTracks()[0];
                  if (track) track.enabled = !nextMuted;
                }}
                className={clsx(
                  "flex items-center justify-center gap-2 py-3 rounded-xl border text-sm font-medium transition-colors",
                  localMicMuted
                    ? "bg-rose-500/20 border-rose-400 text-rose-200"
                    : "bg-surface-card border-border text-txt-primary hover:border-emerald-500"
                )}
              >
                {localMicMuted ? <MicOff size={16} /> : <Mic size={16} className="text-emerald-400" />}
                {localMicMuted ? "Unmute Mic" : "Mute Mic"}
              </button>

              <button
                type="button"
                onClick={() => swapMicLive(selectedAudioDeviceId, !rawAudioMode)}
                className={clsx(
                  "flex items-center justify-center gap-1.5 py-3 rounded-xl border text-xs font-semibold transition-colors",
                  rawAudioMode
                    ? "bg-amber-100 border-amber-500 text-amber-900"
                    : "bg-surface-card border-border text-txt-secondary hover:text-txt-primary"
                )}
                title="Disable voice echo/noise filter when using an external DJ mixer or audio interface"
              >
                <Sparkles size={14} />
                {rawAudioMode ? "Mixer Raw: ON" : "Noise Filter: ON"}
              </button>
            </div>

            <div className="rounded-xl bg-emerald-50 border border-emerald-300 p-2.5 text-[11px] text-emerald-900 font-mono">
              Audio-only mode uses ~48 kbps (zero video upload). Make sure{" "}
              <strong>Primary Audio</strong> in Broadcast Control Room is set to Dedicated Mic 01.
            </div>
          </>
        ) : (
          <>
        {/* Night Tournament Zoom & Low-Light Deck */}
        <div className="rounded-xl bg-surface-card border border-gold/40 p-3 space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-bold uppercase tracking-wider text-gold flex items-center gap-1.5">
              <ZoomIn size={14} /> Camera Zoom ({zoomLevel.toFixed(1)}×)
            </span>
            <span className="font-mono text-[10px] text-txt-secondary">
              {hardwareMaxZoom > 1.05
                ? `Optical ${hardwareMaxZoom.toFixed(1)}× • Max ${maxZoom}×`
                : `Digital Max ${maxZoom}×`}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleLocalZoomChange(zoomLevel - 0.5)}
              className="p-2 rounded-lg bg-surface-secondary border border-border text-txt-primary hover:border-gold"
              aria-label="Zoom out"
            >
              <ZoomOut size={15} />
            </button>
            <input
              type="range"
              min={1}
              max={maxZoom}
              step={0.1}
              value={zoomLevel}
              onChange={(e) => handleLocalZoomChange(Number(e.target.value))}
              className="flex-1 accent-gold cursor-pointer"
            />
            <button
              type="button"
              onClick={() => handleLocalZoomChange(zoomLevel + 0.5)}
              className="p-2 rounded-lg bg-surface-secondary border border-border text-txt-primary hover:border-gold"
              aria-label="Zoom in"
            >
              <ZoomIn size={15} />
            </button>
          </div>

          <div className="grid grid-cols-5 gap-1.5">
            {[1, 2, 3, 5, maxZoom].map((preset, idx) => {
              const label = idx === 4 ? `MAX` : `${preset}×`;
              const active = Math.abs(zoomLevel - preset) < 0.15;
              return (
                <button
                  key={`${preset}-${idx}`}
                  type="button"
                  onClick={() => handleLocalZoomChange(preset)}
                  className={clsx(
                    "py-1.5 rounded-lg border text-[11px] font-mono font-bold transition-colors",
                    active
                      ? "bg-gold text-surface-primary border-gold"
                      : "bg-surface-secondary border-border text-txt-secondary hover:text-txt-primary"
                  )}
                >
                  {label}
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-2 gap-2 pt-0.5">
            <button
              type="button"
              onClick={handleToggleNightBoost}
              className={clsx(
                "flex items-center justify-center gap-1.5 py-2 rounded-lg border text-xs font-semibold transition-colors",
                nightBoost
                  ? "bg-sky-100 border-sky-500 text-sky-800"
                  : "bg-surface-secondary border-border text-txt-secondary hover:text-white"
              )}
            >
              <Sparkles size={14} />
              Night Boost: {nightBoost ? "ON" : "OFF"}
            </button>

            <button
              type="button"
              onClick={handleToggleTorch}
              disabled={facingMode === "user" || (streaming && !supportsTorch)}
              className={clsx(
                "flex items-center justify-center gap-1.5 py-2 rounded-lg border text-xs font-semibold transition-colors disabled:opacity-40",
                torchEnabled
                  ? "bg-amber-100 border-amber-500 text-amber-900"
                  : "bg-surface-secondary border-border text-txt-secondary hover:text-white"
              )}
            >
              <Flashlight size={14} />
              {facingMode === "user"
                ? "Torch (Rear)"
                : streaming && !supportsTorch
                  ? "No Torch LED"
                  : `Torch: ${torchEnabled ? "ON" : "OFF"}`}
            </button>
          </div>
        </div>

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
              className="w-full px-3 py-2.5 bg-surface-card border border-border rounded-xl text-sm font-mono text-txt-primary focus:outline-none focus:border-gold"
            >
              <option value="max">MAX Quality (Up to 4K)</option>
              <option value="1080p">1080p Full HD</option>
              <option value="720p">720p Balanced</option>
              <option value="480p">480p Eco (~1.1 Mbps)</option>
              <option value="360p">360p Low Data (~650 kbps)</option>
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
              className="w-full px-3 py-2.5 bg-surface-card border border-border rounded-xl text-sm font-mono text-txt-primary focus:outline-none focus:border-gold"
            >
              <option value={60}>60 FPS (Smooth)</option>
              <option value={30}>30 FPS (Night Best)</option>
              <option value={24}>24 FPS (Low-Light)</option>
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
            className="flex items-center justify-center gap-2 py-3 rounded-xl bg-surface-card border border-border text-sm font-medium text-txt-primary hover:border-gold transition-colors"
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
            className="flex items-center justify-center gap-2 py-3 rounded-xl bg-surface-card border border-border text-sm font-medium text-txt-primary hover:border-accent-blue transition-colors"
          >
            <RefreshCw size={16} className="text-accent-blue" />
            Reconnect
          </button>
        </div>
          </>
        )}

        {osPausedNotice && (
          <div className="mt-3 rounded-xl bg-amber-100 border border-amber-400 p-3 text-xs text-amber-950">
            Phone OS paused {isDedicatedMic ? "microphone" : "camera"} while locked. Use{" "}
            <strong>Screen Off Saver Mode</strong> below instead of the power button to keep it live continuously.
          </div>
        )}

        {!streaming ? (
          <button
            type="button"
            disabled={starting}
            onClick={handleStartCamera}
            className="w-full py-4 rounded-xl bg-accent-green hover:bg-accent-green/90 text-white font-display text-2xl tracking-wider flex items-center justify-center gap-2.5 shadow-lg transition-colors disabled:opacity-50"
          >
            {isDedicatedMic ? <Mic size={22} /> : <Video size={22} />}
            {starting
              ? "CONNECTING..."
              : isDedicatedMic
                ? "START MICROPHONE"
                : "START CAMERA"}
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
              {isDedicatedMic
                ? "SCREEN OFF MODE (KEEP MIC LIVE)"
                : "SCREEN OFF MODE (KEEP CAM LIVE)"}
            </button>

            <button
              type="button"
              onClick={stopCamera}
              className="w-full py-4 rounded-xl bg-accent-red hover:bg-accent-red/90 text-white font-display text-2xl tracking-wider flex items-center justify-center gap-2.5 shadow-lg transition-colors"
            >
              <Square size={20} />
              {isDedicatedMic ? "STOP MICROPHONE" : "STOP CAMERA"}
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
