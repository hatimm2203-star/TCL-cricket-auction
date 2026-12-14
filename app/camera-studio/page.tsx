"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import { toast } from "sonner";
import QRCode from "qrcode";
import {
  Ban,
  Camera,
  Check,
  Copy,
  Eye,
  Flashlight,
  LogOut,
  Maximize2,
  Mic,
  MicOff,
  MonitorPlay,
  Power,
  QrCode,
  Radio,
  RefreshCw,
  Settings,
  Shield,
  Sliders,
  Sparkles,
  Star,
  Video,
  Wifi,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import { clearSession, getSession } from "@/lib/session";
import { CAMERA_SLOTS, getEffectiveIceServers, MIC_SLOT_NUMBER } from "@/lib/cameraLayouts";
import { sendCameraRemoteControl, useCameraViewer } from "@/lib/cameraWebRTC";
import CameraVideoFeed from "@/components/CameraVideoFeed";
import type {
  CameraBroadcastConfig,
  CameraFps,
  CameraResolution,
  CameraSlotNumber,
  CameraSlotState,
} from "@/types";

export default function CameraStudioPage() {
  const router = useRouter();
  const [adminToken, setAdminToken] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [slots, setSlots] = useState<CameraSlotState[]>([]);
  const [config, setConfig] = useState<CameraBroadcastConfig | null>(null);

  // Per-slot UI state
  const [editingNameSlot, setEditingNameSlot] = useState<CameraSlotNumber | null>(null);
  const [nameDraft, setNameDraft] = useState("");
  const [settingsSlot, setSettingsSlot] = useState<CameraSlotNumber | null>(null);
  const [previewSlotModal, setPreviewSlotModal] = useState<CameraSlotNumber | null>(null);

  // QR Connection Modal state
  const [qrModal, setQrModal] = useState<{
    slotNumber: CameraSlotNumber;
    url: string;
    qrDataUrl: string;
    expiresAt: string;
  } | null>(null);
  const [copiedQrUrl, setCopiedQrUrl] = useState(false);

  // One-time OBS Camera Output URL state
  const [issuedObsCamUrl, setIssuedObsCamUrl] = useState<string | null>(null);
  const [copiedObsUrl, setCopiedObsUrl] = useState(false);
  const [obsBusy, setObsBusy] = useState(false);

  // Custom TURN Server settings modal state
  const [showTurnModal, setShowTurnModal] = useState(false);
  const [turnUrl, setTurnUrl] = useState("");
  const [turnUser, setTurnUser] = useState("");
  const [turnCredential, setTurnCredential] = useState("");
  const [savingTurn, setSavingTurn] = useState(false);
  const [bandwidthSaver, setBandwidthSaver] = useState(false);
  const studioInFlightRef = useRef(false);

  useEffect(() => {
    const session = getSession();
    if (!session || session.role !== "admin" || !session.adminToken) {
      clearSession();
      router.push("/");
      return;
    }
    setAdminToken(session.adminToken);
  }, [router]);

  const fetchStudioState = useCallback(async () => {
    if (!adminToken || studioInFlightRef.current) return;
    studioInFlightRef.current = true;
    try {
      const { data, error } = await supabase.rpc("get_camera_studio_state", {
        p_admin_token: adminToken,
      });

      if (error || !data?.authorized) {
        toast.error(data?.error || error?.message || "Admin authentication expired");
        clearSession();
        router.push("/");
        return;
      }

      setSlots((data.slots ?? []) as CameraSlotState[]);
      setConfig(data.config as CameraBroadcastConfig);
      setLoading(false);
    } finally {
      studioInFlightRef.current = false;
    }
  }, [adminToken, router]);

  useEffect(() => {
    if (!adminToken) return;
    fetchStudioState();
    const timer = setInterval(() => {
      if (typeof document === "undefined" || !document.hidden) {
        fetchStudioState();
      }
    }, 5000);
    const onVis = () => {
      if (typeof document !== "undefined" && !document.hidden) {
        fetchStudioState();
      }
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [adminToken, fetchStudioState]);

  const iceServers = useMemo(
    () => getEffectiveIceServers(config?.ice_servers_json ?? null),
    [config?.ice_servers_json]
  );

  const { streams, connectionStates, reconnectSlot } = useCameraViewer({
    slots,
    enabled: Boolean(adminToken && !loading && !bandwidthSaver),
    iceServers,
    viewerPrefix: "studio",
  });

  const handleConnectSlot = async (slotNumber: CameraSlotNumber) => {
    if (!adminToken) return;
    const { data, error } = await supabase.rpc("issue_camera_qr_token", {
      p_admin_token: adminToken,
      p_slot_number: slotNumber,
      p_ttl_hours: 12,
    });

    if (error || !data?.success || !data?.token) {
      toast.error(data?.error || error?.message || "Could not create camera connection link");
      return;
    }

    const url = `${window.location.origin}/camera/connect/${data.token}`;
    const qrDataUrl = await QRCode.toDataURL(url, {
      width: 320,
      margin: 2,
      color: { dark: "#090e1a", light: "#ffffff" },
    });

    setQrModal({
      slotNumber,
      url,
      qrDataUrl,
      expiresAt: data.expires_at,
    });
    setCopiedQrUrl(false);
    await fetchStudioState();
  };

  const handleDisconnectSlot = async (slotNumber: CameraSlotNumber) => {
    if (!adminToken) return;
    const label = slotNumber === MIC_SLOT_NUMBER ? "Dedicated Mic 01" : `Camera 0${slotNumber}`;
    if (
      !confirm(
        `Disconnect ${label} and revoke its QR session token? Other devices will keep running.`
      )
    ) {
      return;
    }

    const { data, error } = await supabase.rpc("revoke_camera_slot_session", {
      p_admin_token: adminToken,
      p_slot_number: slotNumber,
    });

    if (error || !data?.success) {
      toast.error(data?.error || error?.message || "Failed to disconnect device");
      return;
    }

    if (qrModal?.slotNumber === slotNumber) setQrModal(null);
    toast.success(`${label} disconnected and token revoked`);
    await fetchStudioState();
  };

  const handleUpdateSlot = async (
    slotNumber: CameraSlotNumber,
    payload: {
      camera_name?: string;
      enabled?: boolean;
      resolution?: CameraResolution;
      fps?: CameraFps;
      audio_muted?: boolean;
    }
  ) => {
    if (!adminToken) return;
    const { data, error } = await supabase.rpc("update_camera_slot_settings", {
      p_admin_token: adminToken,
      p_slot_number: slotNumber,
      p_payload: payload,
    });
    if (error || !data?.success) {
      toast.error(data?.error || error?.message || "Update failed");
      return;
    }
    if (payload.resolution !== undefined || payload.fps !== undefined) {
      sendCameraRemoteControl({
        slotNumber,
        resolution: payload.resolution,
        fps: payload.fps,
      }).catch(() => {});
    }
    await fetchStudioState();
  };

  const handleRemoteSlotControl = async (
    slotNumber: CameraSlotNumber,
    patch: {
      zoom_level?: number;
      night_boost?: boolean;
      torch_enabled?: boolean;
    }
  ) => {
    if (!adminToken) return;
    setSlots((prev) =>
      prev.map((s) =>
        s.slot_number === slotNumber
          ? {
              ...s,
              ...(patch.zoom_level !== undefined ? { zoom_level: patch.zoom_level } : {}),
              ...(patch.night_boost !== undefined ? { night_boost: patch.night_boost } : {}),
              ...(patch.torch_enabled !== undefined ? { torch_enabled: patch.torch_enabled } : {}),
            }
          : s
      )
    );
    sendCameraRemoteControl({ slotNumber, ...patch }).catch(() => {});
    const { error } = await supabase.rpc("update_live_camera_control", {
      p_session_token: adminToken,
      p_payload: {
        control_slot: slotNumber,
        ...patch,
      },
    });
    if (error) {
      toast.error(error.message);
    }
  };

  const handleAssignmentsChange = async (
    mainSlot: CameraSlotNumber,
    secondarySlot: CameraSlotNumber,
    thirdSlot: CameraSlotNumber,
    fourthSlot: CameraSlotNumber = (config?.fourth_slot ?? 4) as CameraSlotNumber,
    fifthSlot: CameraSlotNumber = (config?.fifth_slot ?? 5) as CameraSlotNumber
  ) => {
    if (!adminToken) return;
    const { data, error } = await supabase.rpc("update_camera_assignments", {
      p_admin_token: adminToken,
      p_main_slot: mainSlot,
      p_secondary_slot: secondarySlot,
      p_third_slot: thirdSlot,
      p_fourth_slot: fourthSlot,
      p_fifth_slot: fifthSlot,
    });
    if (error || !data?.success) {
      toast.error(data?.error || error?.message || "Failed to update assignments");
      return;
    }
    toast.success("Broadcast camera assignments updated");
    await fetchStudioState();
  };

  const handleSetPrimaryMic = async (slotNumber: CameraSlotNumber | null) => {
    if (!adminToken) return;
    const { data, error } = await supabase.rpc("update_live_camera_control", {
      p_session_token: adminToken,
      p_payload: { primary_mic_slot: slotNumber },
    });
    if (error || !data?.success) {
      toast.error(data?.error || error?.message || "Failed to update primary microphone");
      return;
    }
    toast.success(
      slotNumber
        ? slotNumber === MIC_SLOT_NUMBER
          ? "Primary Mic set to Dedicated Mic 01 (all camera mics muted to prevent echo)"
          : `Primary Mic set to Camera 0${slotNumber} (others muted to prevent echo)`
        : "All camera microphones muted"
    );
    await fetchStudioState();
  };

  const handleRegenerateObsToken = async () => {
    if (!adminToken || obsBusy) return;
    if (
      config?.has_obs_token &&
      !confirm("Regenerating the OBS Camera Output URL invalidates the previous URL. Continue?")
    ) {
      return;
    }
    setObsBusy(true);
    try {
      const { data, error } = await supabase.rpc("regenerate_obs_camera_token", {
        p_admin_token: adminToken,
      });
      if (error || !data?.success || !data?.token) {
        toast.error(data?.error || error?.message || "Failed to issue OBS camera token");
        return;
      }
      setIssuedObsCamUrl(`${window.location.origin}/live/final-output?token=${data.token}`);
      setCopiedObsUrl(false);
      toast.success("OBS Final Output link generated — copy URL now");
      await fetchStudioState();
    } finally {
      setObsBusy(false);
    }
  };

  const handleRevokeObsToken = async () => {
    if (!adminToken || obsBusy) return;
    if (!confirm("Revoke OBS Camera Output access immediately?")) return;
    setObsBusy(true);
    try {
      const { data, error } = await supabase.rpc("revoke_obs_camera_token", {
        p_admin_token: adminToken,
      });
      if (error || !data?.success) {
        toast.error(data?.error || error?.message || "Failed to revoke OBS output");
        return;
      }
      setIssuedObsCamUrl(null);
      toast.success("OBS Camera Output access revoked");
      await fetchStudioState();
    } finally {
      setObsBusy(false);
    }
  };

  const handleSaveTurnServer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;
    setSavingTurn(true);
    try {
      const payload = turnUrl.trim()
        ? [
            {
              urls: turnUrl.trim(),
              ...(turnUser.trim() ? { username: turnUser.trim() } : {}),
              ...(turnCredential.trim() ? { credential: turnCredential.trim() } : {}),
            },
          ]
        : null;

      const { data, error } = await supabase.rpc("update_camera_ice_config", {
        p_admin_token: adminToken,
        p_ice_servers_json: payload,
      });
      if (error || !data?.success) {
        toast.error(data?.error || error?.message || "Failed to save TURN settings");
        return;
      }
      toast.success(
        payload ? "Custom TURN server saved for all cameras" : "Cleared custom TURN server (STUN only)"
      );
      setShowTurnModal(false);
      await fetchStudioState();
    } finally {
      setSavingTurn(false);
    }
  };

  if (loading || !config) {
    return (
      <div className="min-h-screen bg-surface-primary flex items-center justify-center text-txt-secondary font-mono text-sm">
        Loading Camera Studio...
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-surface-primary text-txt-primary relative z-10">
      {/* Header — Cricbuzz Emerald */}
      <header className="sticky top-0 z-40 bg-[#009270] text-white border-b border-[#007458] shadow-sm">
        <div className="max-w-[1600px] mx-auto px-6 py-3 flex items-center justify-between gap-4 flex-wrap">
          <div className="flex items-center gap-3 flex-wrap">
            <h1 className="font-display text-3xl text-white tracking-wider flex items-center gap-2">
              <Video size={24} className="text-white" /> TCL CAMERA STUDIO
            </h1>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-mono bg-white/15 border border-white/25 text-white">
              {slots.filter((s) => s.slot_number <= 5 && s.is_connected).length} / 5 Cams •{" "}
              {slots.find((s) => s.slot_number === MIC_SLOT_NUMBER)?.is_connected ? "Mic ON" : "Mic Off"}
            </span>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            <button
              type="button"
              onClick={() => {
                setBandwidthSaver((prev) => {
                  const next = !prev;
                  toast.info(
                    next
                      ? "Bandwidth Saver ON: Studio video previews paused to save phone hotspot upload. OBS stays 100% live."
                      : "Studio live video previews resumed."
                  );
                  return next;
                });
              }}
              className={clsx(
                "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors",
                bandwidthSaver
                  ? "bg-amber-400 border-amber-300 text-slate-950"
                  : "bg-white/15 border-white/25 text-white hover:bg-white/25"
              )}
              title="Pause heavy video previews in this admin tab so phones only upload to OBS"
            >
              <Wifi size={14} /> {bandwidthSaver ? "Eco Mode: Previews Paused" : "Save Bandwidth"}
            </button>
            <button
              type="button"
              onClick={() => {
                const existingTurn = config.ice_servers_json?.[0];
                setTurnUrl(
                  typeof existingTurn?.urls === "string"
                    ? existingTurn.urls
                    : Array.isArray(existingTurn?.urls)
                      ? existingTurn.urls[0] ?? ""
                      : ""
                );
                setTurnUser(existingTurn?.username ?? "");
                setTurnCredential(existingTurn?.credential ?? "");
                setShowTurnModal(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/15 border border-white/25 text-xs text-white hover:bg-white/25 transition-colors"
            >
              <Sliders size={14} /> STUN / TURN Network
            </button>
            <Link
              href="/broadcast"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white text-[#007e60] hover:bg-emerald-50 text-xs font-bold transition-colors"
            >
              <Radio size={14} /> Broadcast Control Room
            </Link>
            <Link
              href="/auction/admin"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/15 border border-white/25 text-white hover:bg-white/25 text-xs transition-colors"
            >
              <Shield size={14} /> Auction Admin
            </Link>
            <button
              type="button"
              onClick={() => {
                clearSession();
                router.push("/");
              }}
              className="inline-flex items-center gap-1.5 text-sm text-emerald-50 hover:text-white transition-colors"
            >
              <LogOut size={15} /> Exit
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-[1600px] mx-auto px-6 py-6 space-y-8">
        {/* FIVE PERMANENT CAMERA SLOTS */}
        <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
          {CAMERA_SLOTS.map((slotNum) => {
            const slot = slots.find((s) => s.slot_number === slotNum) ?? {
              slot_number: slotNum,
              camera_name: `Camera 0${slotNum}`,
              enabled: true,
              is_connected: false,
              device_label: null,
              facing_mode: "environment" as const,
              resolution: "1080p" as const,
              fps: 30 as const,
              zoom_level: 1,
              max_zoom: 8,
              hardware_max_zoom: 1,
              night_boost: true,
              torch_enabled: false,
              network_quality: "offline" as const,
              bitrate_kbps: null,
              packet_loss: null,
              rtt_ms: null,
              audio_muted: slotNum !== 1,
              active_session_id: null,
              signal_key: null,
            };

            const stream = streams[slotNum];
            const peerState = connectionStates[slotNum] ?? "closed";
            const isMain = config.main_slot === slotNum;
            const isSecondary = config.secondary_slot === slotNum;
            const isThird = config.third_slot === slotNum;
            const isFourth = (config.fourth_slot ?? 4) === slotNum;
            const isFifth = (config.fifth_slot ?? 5) === slotNum;
            const isPrimaryMic = config.primary_mic_slot === slotNum;
            const roleBadges = [
              isMain ? "MAIN CAM" : null,
              isSecondary ? "2ND CAM" : null,
              isThird ? "3RD CAM" : null,
              isFourth ? "4TH CAM" : null,
              isFifth ? "5TH CAM" : null,
            ].filter(Boolean);
            const curZoom = Number(slot.zoom_level ?? 1);
            const maxZoom = Math.max(8, Number(slot.max_zoom ?? 8));
            const hwMaxZoom = Number(slot.hardware_max_zoom ?? 1);
            const nightBoost = Boolean(slot.night_boost);
            const torchOn = Boolean(slot.torch_enabled);

            return (
              <div
                key={slotNum}
                className={clsx(
                  "bg-surface-card border rounded-2xl overflow-hidden flex flex-col transition-all",
                  isMain
                    ? "border-gold/70 shadow-lg"
                    : slot.is_connected
                      ? "border-accent-green/40"
                      : "border-border"
                )}
              >
                {/* Card Header */}
                <div className="px-4 py-3 bg-surface-secondary/70 border-b border-border flex items-center justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-gold/15 text-gold">
                        CAMERA 0{slotNum}
                      </span>
                      <span
                        className={clsx(
                          "inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold",
                          slot.is_connected
                            ? "bg-accent-green/20 text-accent-green"
                            : "bg-border text-txt-secondary"
                        )}
                      >
                        <span
                          className={clsx(
                            "w-1.5 h-1.5 rounded-full",
                            slot.is_connected ? "bg-accent-green animate-pulse" : "bg-slate-400"
                          )}
                        />
                        {slot.is_connected ? "ONLINE" : "OFFLINE"}
                      </span>
                    </div>

                    {editingNameSlot === slotNum ? (
                      <div className="flex items-center gap-2 mt-1.5">
                        <input
                          value={nameDraft}
                          onChange={(e) => setNameDraft(e.target.value)}
                          className="flex-1 px-2.5 py-1 bg-surface-primary border border-gold rounded text-xs text-txt-primary focus:outline-none"
                          autoFocus
                        />
                        <button
                          type="button"
                          onClick={async () => {
                            await handleUpdateSlot(slotNum, { camera_name: nameDraft });
                            setEditingNameSlot(null);
                          }}
                          className="px-2 py-1 bg-gold text-surface-primary rounded text-xs font-semibold"
                        >
                          Save
                        </button>
                      </div>
                    ) : (
                      <p className="font-display text-xl tracking-wider text-txt-primary truncate mt-1">
                        {slot.camera_name}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-col items-end gap-1 shrink-0">
                    {roleBadges.map((badge) => (
                      <span
                        key={badge}
                        className={clsx(
                          "px-2 py-0.5 rounded text-[10px] font-bold tracking-wider",
                          badge === "MAIN CAM"
                            ? "bg-gold text-surface-primary"
                            : "bg-accent-blue/20 text-accent-blue"
                        )}
                      >
                        {badge}
                      </span>
                    ))}
                  </div>
                </div>

                {/* Live Video Preview */}
                <div className="relative aspect-video bg-[#060a13] border-b border-border">
                  <CameraVideoFeed
                    stream={stream}
                    slot={slot}
                    muted={true}
                    className="w-full h-full"
                    compact
                  />
                  {slot.is_connected && (
                    <button
                      type="button"
                      onClick={() => setPreviewSlotModal(slotNum)}
                      className="absolute bottom-2.5 right-2.5 p-2 rounded-lg bg-black/70 text-white hover:text-gold border border-white/15 transition-colors"
                      title="Expand Preview"
                    >
                      <Maximize2 size={14} />
                    </button>
                  )}
                </div>

                {/* Telemetry & Device Info */}
                <div className="p-4 space-y-3 flex-1 flex flex-col justify-between">
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="rounded-lg bg-surface-secondary/60 border border-border px-3 py-2">
                      <p className="text-[10px] uppercase text-txt-secondary">Device / Lens</p>
                      <p className="font-medium text-txt-primary truncate mt-0.5">
                        {slot.is_connected
                          ? `${slot.facing_mode === "user" ? "Front" : "Rear"} • ${slot.device_label || "Phone"}`
                          : "No phone linked"}
                      </p>
                    </div>
                    <div className="rounded-lg bg-surface-secondary/60 border border-border px-3 py-2">
                      <p className="text-[10px] uppercase text-txt-secondary">Video / WebRTC</p>
                      <p className="font-mono text-txt-primary mt-0.5">
                        {slot.resolution} • {slot.fps}fps{" "}
                        {slot.is_connected ? `(${peerState})` : ""}
                      </p>
                    </div>
                    <div className="rounded-lg bg-surface-secondary/60 border border-border px-3 py-2">
                      <p className="text-[10px] uppercase text-txt-secondary">Network Quality</p>
                      <p className="font-mono flex items-center gap-1.5 mt-0.5 capitalize">
                        <Wifi
                          size={12}
                          className={clsx(
                            slot.network_quality === "excellent" || slot.network_quality === "good"
                              ? "text-accent-green"
                              : slot.network_quality === "fair"
                                ? "text-yellow-400"
                                : slot.network_quality === "poor"
                                  ? "text-accent-red"
                                  : "text-txt-secondary"
                          )}
                        />
                        <span>{slot.network_quality}</span>
                        {slot.bitrate_kbps ? (
                          <span className="text-gold">{slot.bitrate_kbps}k</span>
                        ) : null}
                      </p>
                    </div>
                    <div className="rounded-lg bg-surface-secondary/60 border border-border px-3 py-2">
                      <p className="text-[10px] uppercase text-txt-secondary">Token / Audio</p>
                      <p className="font-mono text-txt-primary mt-0.5">
                        {slot.has_active_token ? `...${slot.token_hint}` : "No QR"} •{" "}
                        <span className={isPrimaryMic && !slot.audio_muted ? "text-accent-green" : "text-txt-secondary"}>
                          {isPrimaryMic && !slot.audio_muted ? "Primary Mic" : "Muted"}
                        </span>
                      </p>
                    </div>
                  </div>

                  {/* Per-Card Zoom & Night Tournament Controls */}
                  <div className="rounded-xl bg-surface-secondary/60 border border-gold/25 p-3 space-y-2 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-gold flex items-center gap-1">
                        <ZoomIn size={13} /> Zoom ({curZoom.toFixed(1)}×)
                      </span>
                      <span className="text-[10px] font-mono text-txt-secondary">
                        {hwMaxZoom > 1.05 ? `Optical ${hwMaxZoom.toFixed(1)}× / ` : ""}Max {maxZoom}×
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          handleRemoteSlotControl(slotNum, {
                            zoom_level: Math.max(1, Number((curZoom - 0.5).toFixed(1))),
                          })
                        }
                        className="p-1.5 rounded bg-surface-primary border border-border text-txt-primary hover:border-gold"
                        title="Zoom Out"
                      >
                        <ZoomOut size={12} />
                      </button>
                      <input
                        type="range"
                        min={1}
                        max={maxZoom}
                        step={0.1}
                        value={curZoom}
                        onChange={(e) =>
                          handleRemoteSlotControl(slotNum, {
                            zoom_level: Number(e.target.value),
                          })
                        }
                        className="flex-1 accent-gold cursor-pointer"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          handleRemoteSlotControl(slotNum, {
                            zoom_level: Math.min(maxZoom, Number((curZoom + 0.5).toFixed(1))),
                          })
                        }
                        className="p-1.5 rounded bg-surface-primary border border-border text-txt-primary hover:border-gold"
                        title="Zoom In"
                      >
                        <ZoomIn size={12} />
                      </button>
                    </div>
                    <div className="flex items-center justify-between gap-1.5 flex-wrap">
                      <div className="flex items-center gap-1">
                        {[1, 2, 3, maxZoom].map((preset, idx) => (
                          <button
                            key={`${preset}-${idx}`}
                            type="button"
                            onClick={() =>
                              handleRemoteSlotControl(slotNum, { zoom_level: preset })
                            }
                            className={clsx(
                              "px-2 py-0.5 rounded border text-[10px] font-mono font-bold",
                              Math.abs(curZoom - preset) < 0.15
                                ? "bg-gold text-surface-primary border-gold"
                                : "bg-surface-primary border-border text-txt-secondary hover:text-txt-primary"
                            )}
                          >
                            {idx === 3 ? "MAX" : `${preset}×`}
                          </button>
                        ))}
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            handleRemoteSlotControl(slotNum, { night_boost: !nightBoost })
                          }
                          className={clsx(
                            "px-2 py-0.5 rounded border text-[10px] font-semibold inline-flex items-center gap-1",
                            nightBoost
                              ? "bg-sky-100 border-sky-500 text-sky-800"
                              : "bg-surface-primary border-border text-txt-secondary hover:text-white"
                          )}
                        >
                          <Sparkles size={10} /> Night
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            handleRemoteSlotControl(slotNum, { torch_enabled: !torchOn })
                          }
                          className={clsx(
                            "px-2 py-0.5 rounded border text-[10px] font-semibold inline-flex items-center gap-1",
                            torchOn
                              ? "bg-amber-100 border-amber-500 text-amber-900"
                              : "bg-surface-primary border-border text-txt-secondary hover:text-white"
                          )}
                        >
                          <Flashlight size={10} /> Torch
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Optional Settings Drawer */}
                  {settingsSlot === slotNum && (
                    <div className="rounded-xl bg-surface-secondary border border-gold/40 p-3 space-y-2.5 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-gold">Camera 0{slotNum} Settings</span>
                        <button
                          type="button"
                          onClick={() => setSettingsSlot(null)}
                          className="text-txt-secondary hover:text-txt-primary"
                        >
                          <X size={14} />
                        </button>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[10px] text-txt-secondary mb-1">
                            Target Resolution
                          </label>
                          <select
                            value={slot.resolution}
                            onChange={(e) =>
                              handleUpdateSlot(slotNum, {
                                resolution: e.target.value as CameraResolution,
                              })
                            }
                            className="w-full px-2 py-1.5 bg-surface-primary border border-border rounded text-xs font-mono"
                          >
                            <option value="max">MAX (Up to 4K)</option>
                            <option value="1080p">1080p Full HD</option>
                            <option value="720p">720p Balanced</option>
                            <option value="480p">480p Eco (~1.1 Mbps)</option>
                            <option value="360p">360p Low Data (~650 kbps)</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[10px] text-txt-secondary mb-1">
                            Target FPS
                          </label>
                          <select
                            value={slot.fps}
                            onChange={(e) =>
                              handleUpdateSlot(slotNum, {
                                fps: Number(e.target.value) as CameraFps,
                              })
                            }
                            className="w-full px-2 py-1.5 bg-surface-primary border border-border rounded text-xs font-mono"
                          >
                            <option value={60}>60 FPS (Smooth)</option>
                            <option value={30}>30 FPS (Night Best)</option>
                            <option value={24}>24 FPS (Low-Light)</option>
                          </select>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Primary Action Buttons */}
                  <div className="space-y-2 pt-1">
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => handleConnectSlot(slotNum)}
                        className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-gold hover:bg-gold-dim text-surface-primary font-display text-sm tracking-wider transition-colors"
                      >
                        <QrCode size={15} /> Connect Camera 0{slotNum}
                      </button>

                      <button
                        type="button"
                        disabled={isMain}
                        onClick={() =>
                          handleAssignmentsChange(
                            slotNum,
                            config.secondary_slot,
                            config.third_slot
                          )
                        }
                        className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl border border-gold/50 text-gold hover:bg-gold/10 font-display text-sm tracking-wider transition-colors disabled:opacity-40"
                      >
                        <Star size={14} /> {isMain ? "Main Active" : "Select as Main"}
                      </button>
                    </div>

                    <div className="grid grid-cols-5 gap-1.5 text-[11px]">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingNameSlot(slotNum);
                          setNameDraft(slot.camera_name);
                        }}
                        className="py-1.5 rounded-lg border border-border hover:border-gold text-txt-secondary hover:text-txt-primary transition-colors"
                        title="Rename Camera"
                      >
                        Rename
                      </button>
                      <button
                        type="button"
                        onClick={() => setPreviewSlotModal(slotNum)}
                        className="py-1.5 rounded-lg border border-border hover:border-gold text-txt-secondary hover:text-txt-primary transition-colors inline-flex items-center justify-center gap-1"
                        title="Preview"
                      >
                        <Eye size={12} /> View
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          reconnectSlot(slotNum);
                          toast.info(`Reconnecting Camera 0${slotNum} WebRTC...`);
                        }}
                        className="py-1.5 rounded-lg border border-border hover:border-accent-blue text-txt-secondary hover:text-accent-blue transition-colors inline-flex items-center justify-center"
                        title="Reconnect WebRTC"
                      >
                        <RefreshCw size={12} />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleUpdateSlot(slotNum, { enabled: !slot.enabled })
                        }
                        className={clsx(
                          "py-1.5 rounded-lg border transition-colors inline-flex items-center justify-center",
                          slot.enabled
                            ? "border-accent-green/40 text-accent-green hover:bg-accent-green/10"
                            : "border-accent-red/40 text-accent-red hover:bg-accent-red/10"
                        )}
                        title={slot.enabled ? "Disable Camera" : "Enable Camera"}
                      >
                        <Power size={12} />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setSettingsSlot(settingsSlot === slotNum ? null : slotNum)
                        }
                        className="py-1.5 rounded-lg border border-border hover:border-gold text-txt-secondary hover:text-txt-primary transition-colors inline-flex items-center justify-center"
                        title="Camera Settings"
                      >
                        <Settings size={12} />
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          handleSetPrimaryMic(isPrimaryMic ? null : slotNum)
                        }
                        className={clsx(
                          "flex items-center justify-center gap-1.5 py-2 rounded-lg border text-xs transition-colors",
                          isPrimaryMic && !slot.audio_muted
                            ? "border-accent-green/50 bg-accent-green/15 text-accent-green"
                            : "border-border text-txt-secondary hover:text-txt-primary"
                        )}
                      >
                        {isPrimaryMic && !slot.audio_muted ? (
                          <Mic size={13} />
                        ) : (
                          <MicOff size={13} />
                        )}
                        {isPrimaryMic && !slot.audio_muted ? "Primary Mic ON" : "Use As Mic"}
                      </button>

                      <button
                        type="button"
                        disabled={!slot.is_connected && !slot.has_active_token}
                        onClick={() => handleDisconnectSlot(slotNum)}
                        className="flex items-center justify-center gap-1.5 py-2 rounded-lg border border-accent-red/40 text-accent-red hover:bg-accent-red/15 text-xs transition-colors disabled:opacity-40"
                      >
                        <Ban size={13} /> Disconnect
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </section>

        {/* DEDICATED AUDIO-ONLY MICROPHONE DEVICE (SLOT 6) */}
        {(() => {
          const micSlot = slots.find((s) => s.slot_number === MIC_SLOT_NUMBER) ?? {
            slot_number: MIC_SLOT_NUMBER,
            camera_name: "Dedicated Mic 01",
            device_kind: "audio_only" as const,
            enabled: true,
            is_connected: false,
            device_label: null,
            facing_mode: "environment" as const,
            resolution: "360p" as const,
            fps: 24 as const,
            zoom_level: 1,
            max_zoom: 1,
            hardware_max_zoom: 1,
            night_boost: false,
            torch_enabled: false,
            network_quality: "offline" as const,
            bitrate_kbps: null,
            packet_loss: null,
            rtt_ms: null,
            audio_muted: false,
            active_session_id: null,
            signal_key: null,
          };
          const micPeerState = connectionStates[MIC_SLOT_NUMBER] ?? "closed";
          const isMicPrimary = config.primary_mic_slot === MIC_SLOT_NUMBER;

          return (
            <section
              className={clsx(
                "bg-surface-card border rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-5",
                isMicPrimary
                  ? "border-accent-green/70 shadow-lg"
                  : micSlot.is_connected
                    ? "border-gold/40"
                    : "border-border"
              )}
            >
              <div className="space-y-2 min-w-0 flex-1">
                <div className="flex items-center gap-2.5 flex-wrap">
                  <span className="inline-flex items-center gap-1.5 font-mono text-xs font-bold px-2.5 py-1 rounded bg-emerald-100 text-emerald-800 border border-emerald-300">
                    <Mic size={13} /> DEDICATED MIC 01 (AUDIO ONLY)
                  </span>
                  <span
                    className={clsx(
                      "inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold",
                      micSlot.is_connected
                        ? "bg-accent-green/20 text-accent-green"
                        : "bg-border text-txt-secondary"
                    )}
                  >
                    <span
                      className={clsx(
                        "w-1.5 h-1.5 rounded-full",
                        micSlot.is_connected ? "bg-accent-green animate-pulse" : "bg-slate-400"
                      )}
                    />
                    {micSlot.is_connected ? "ONLINE" : "OFFLINE"}
                  </span>
                  {isMicPrimary && (
                    <span className="px-2.5 py-0.5 rounded bg-accent-green text-surface-primary text-[11px] font-bold tracking-wider">
                      PRIMARY AUDIO ON AIR
                    </span>
                  )}
                  <span className="text-xs font-mono text-txt-secondary">
                    ~48 kbps Opus • Zero video load
                  </span>
                </div>

                {editingNameSlot === MIC_SLOT_NUMBER ? (
                  <div className="flex items-center gap-2 max-w-sm">
                    <input
                      value={nameDraft}
                      onChange={(e) => setNameDraft(e.target.value)}
                      className="flex-1 px-2.5 py-1 bg-surface-primary border border-gold rounded text-xs text-white focus:outline-none"
                      autoFocus
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        await handleUpdateSlot(MIC_SLOT_NUMBER, { camera_name: nameDraft });
                        setEditingNameSlot(null);
                      }}
                      className="px-2.5 py-1 bg-gold text-surface-primary rounded text-xs font-semibold"
                    >
                      Save
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="font-display text-2xl tracking-wider text-txt-primary">
                      {micSlot.camera_name}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingNameSlot(MIC_SLOT_NUMBER);
                        setNameDraft(micSlot.camera_name);
                      }}
                      className="text-xs text-txt-secondary hover:text-gold underline"
                    >
                      Rename
                    </button>
                  </div>
                )}

                <p className="text-xs text-txt-secondary font-mono">
                  Input: {micSlot.is_connected ? micSlot.device_label || "Dedicated Mic" : "Scan QR on a spare phone or laptop plugged into commentary/USB/wireless mic"} •{" "}
                  WebRTC: {micSlot.is_connected ? micPeerState : "standby"}
                  {micSlot.bitrate_kbps ? ` • ${micSlot.bitrate_kbps} kbps` : ""}
                </p>
              </div>

              <div className="flex items-center gap-2 flex-wrap shrink-0">
                <button
                  type="button"
                  onClick={() => handleConnectSlot(MIC_SLOT_NUMBER)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-gold hover:bg-gold-dim text-surface-primary font-semibold text-xs transition-colors"
                >
                  <QrCode size={14} /> Connect Mic QR
                </button>
                <button
                  type="button"
                  onClick={() => handleSetPrimaryMic(isMicPrimary ? null : MIC_SLOT_NUMBER)}
                  className={clsx(
                    "inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border text-xs font-semibold transition-colors",
                    isMicPrimary
                      ? "bg-accent-green/20 border-accent-green text-accent-green"
                      : "bg-surface-secondary border-border text-txt-primary hover:border-gold hover:text-gold"
                  )}
                >
                  {isMicPrimary ? <Mic size={14} /> : <Star size={14} />}
                  {isMicPrimary ? "Primary Mic Active" : "Set as Primary Mic"}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleUpdateSlot(MIC_SLOT_NUMBER, { audio_muted: !micSlot.audio_muted })
                  }
                  className={clsx(
                    "inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs transition-colors",
                    micSlot.audio_muted
                      ? "border-accent-red/40 text-accent-red"
                      : "border-accent-green/40 text-accent-green"
                  )}
                >
                  {micSlot.audio_muted ? <MicOff size={13} /> : <Mic size={13} />}
                  {micSlot.audio_muted ? "Muted" : "Unmuted"}
                </button>
                <button
                  type="button"
                  onClick={() => reconnectSlot(MIC_SLOT_NUMBER)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-border text-xs text-txt-secondary hover:text-accent-blue hover:border-accent-blue/50 transition-colors"
                >
                  <RefreshCw size={13} /> Reconnect
                </button>
                <button
                  type="button"
                  onClick={() => handleDisconnectSlot(MIC_SLOT_NUMBER)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-border text-xs text-txt-secondary hover:text-accent-red hover:border-accent-red/50 transition-colors"
                >
                  <Ban size={13} /> Disconnect
                </button>
              </div>
            </section>
          );
        })()}

        {/* BROADCAST CAMERA ASSIGNMENT + OBS OUTPUT TOKEN */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Broadcast Camera Assignment */}
          <section className="bg-surface-card border border-border rounded-2xl p-6 space-y-4">
            <div>
              <h2 className="font-display text-2xl tracking-wider text-gold">
                BROADCAST CAMERA ASSIGNMENT
              </h2>
              <p className="text-xs text-txt-secondary mt-1">
                Assign any camera to Main, Secondary, or Third broadcast positions anytime without disconnecting phones.
              </p>
            </div>

            <div className="overflow-hidden rounded-xl border border-border">
              <table className="w-full text-sm">
                <thead className="bg-surface-secondary text-txt-secondary text-left text-xs uppercase">
                  <tr>
                    <th className="py-3 px-4">Broadcast Position</th>
                    <th className="py-3 px-4">Assigned Camera</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  <tr>
                    <td className="py-3 px-4 font-semibold text-gold">Main Camera</td>
                    <td className="py-3 px-4">
                      <select
                        value={config.main_slot}
                        onChange={(e) =>
                          handleAssignmentsChange(
                            Number(e.target.value) as CameraSlotNumber,
                            config.secondary_slot,
                            config.third_slot
                          )
                        }
                        className="w-full px-3 py-2 bg-surface-secondary border border-border rounded-lg text-sm text-txt-primary focus:outline-none focus:border-gold"
                      >
                        {slots
                          .filter((s) => s.slot_number <= 5)
                          .map((s) => (
                            <option key={s.slot_number} value={s.slot_number}>
                              Camera 0{s.slot_number} — {s.camera_name}
                            </option>
                          ))}
                      </select>
                    </td>
                  </tr>
                  <tr>
                    <td className="py-3 px-4 font-semibold text-txt-primary">
                      Secondary Camera
                    </td>
                    <td className="py-3 px-4">
                      <select
                        value={config.secondary_slot}
                        onChange={(e) =>
                          handleAssignmentsChange(
                            config.main_slot,
                            Number(e.target.value) as CameraSlotNumber,
                            config.third_slot
                          )
                        }
                        className="w-full px-3 py-2 bg-surface-secondary border border-border rounded-lg text-sm text-txt-primary focus:outline-none focus:border-gold"
                      >
                        {slots
                          .filter((s) => s.slot_number <= 5)
                          .map((s) => (
                            <option key={s.slot_number} value={s.slot_number}>
                              Camera 0{s.slot_number} — {s.camera_name}
                            </option>
                          ))}
                      </select>
                    </td>
                  </tr>
                  <tr>
                    <td className="py-3 px-4 font-semibold text-txt-primary">Third Camera</td>
                    <td className="py-3 px-4">
                      <select
                        value={config.third_slot}
                        onChange={(e) =>
                          handleAssignmentsChange(
                            config.main_slot,
                            config.secondary_slot,
                            Number(e.target.value) as CameraSlotNumber
                          )
                        }
                        className="w-full px-3 py-2 bg-surface-secondary border border-border rounded-lg text-sm text-txt-primary focus:outline-none focus:border-gold"
                      >
                        {slots
                          .filter((s) => s.slot_number <= 5)
                          .map((s) => (
                            <option key={s.slot_number} value={s.slot_number}>
                              Camera 0{s.slot_number} — {s.camera_name}
                            </option>
                          ))}
                      </select>
                    </td>
                  </tr>
                  <tr>
                    <td className="py-3 px-4 font-semibold text-txt-primary">Fourth Camera</td>
                    <td className="py-3 px-4">
                      <select
                        value={config.fourth_slot ?? 4}
                        onChange={(e) =>
                          handleAssignmentsChange(
                            config.main_slot,
                            config.secondary_slot,
                            config.third_slot,
                            Number(e.target.value) as CameraSlotNumber,
                            config.fifth_slot ?? 5
                          )
                        }
                        className="w-full px-3 py-2 bg-surface-secondary border border-border rounded-lg text-sm text-txt-primary focus:outline-none focus:border-gold"
                      >
                        {slots
                          .filter((s) => s.slot_number <= 5)
                          .map((s) => (
                            <option key={s.slot_number} value={s.slot_number}>
                              Camera 0{s.slot_number} — {s.camera_name}
                            </option>
                          ))}
                      </select>
                    </td>
                  </tr>
                  <tr>
                    <td className="py-3 px-4 font-semibold text-txt-primary">Fifth Camera</td>
                    <td className="py-3 px-4">
                      <select
                        value={config.fifth_slot ?? 5}
                        onChange={(e) =>
                          handleAssignmentsChange(
                            config.main_slot,
                            config.secondary_slot,
                            config.third_slot,
                            config.fourth_slot ?? 4,
                            Number(e.target.value) as CameraSlotNumber
                          )
                        }
                        className="w-full px-3 py-2 bg-surface-secondary border border-border rounded-lg text-sm text-txt-primary focus:outline-none focus:border-gold"
                      >
                        {slots
                          .filter((s) => s.slot_number <= 5)
                          .map((s) => (
                            <option key={s.slot_number} value={s.slot_number}>
                              Camera 0{s.slot_number} — {s.camera_name}
                            </option>
                          ))}
                      </select>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          {/* Dedicated OBS Camera Output Token Control */}
          <section className="bg-surface-card border border-border rounded-2xl p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-2xl tracking-wider text-gold flex items-center gap-2">
                  <MonitorPlay size={20} className="text-accent-blue" /> OBS CAMERA OUTPUT SOURCE
                </h2>
                <p className="text-xs text-txt-secondary mt-1">
                  Generates a dedicated 1920×1080 transparent OBS Browser Source URL (`/live/camera-output`) separate from `/overlay`.
                </p>
              </div>
              <span
                className={clsx(
                  "px-2.5 py-1 rounded-full text-xs font-semibold shrink-0",
                  config.obs_output_enabled && config.has_obs_token
                    ? "bg-accent-green/15 text-accent-green"
                    : "bg-accent-red/15 text-accent-red"
                )}
              >
                {config.obs_output_enabled && config.has_obs_token
                  ? `Active (...${config.obs_token_hint ?? ""})`
                  : "Disabled"}
              </span>
            </div>

            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                disabled={obsBusy}
                onClick={handleRegenerateObsToken}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-accent-blue hover:bg-accent-blue/85 text-white font-display tracking-wider transition-colors disabled:opacity-50"
              >
                <RefreshCw size={15} />
                {config.has_obs_token
                  ? "REGENERATE OBS CAMERA URL"
                  : "GENERATE OBS CAMERA URL"}
              </button>
              {config.has_obs_token && (
                <button
                  type="button"
                  disabled={obsBusy}
                  onClick={handleRevokeObsToken}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-accent-red/50 bg-accent-red/15 text-accent-red hover:bg-accent-red/25 font-display tracking-wider transition-colors disabled:opacity-50"
                >
                  <Ban size={15} /> REVOKE ACCESS
                </button>
              )}
            </div>

            {issuedObsCamUrl && (
              <div className="rounded-xl bg-surface-primary border border-gold/40 p-4 space-y-2">
                <p className="text-xs font-semibold text-gold">
                  One-Link Final OBS Broadcast URL (Cameras + Auction Overlay Combined, 1920×1080):
                </p>
                <div className="flex items-center gap-2">
                  <input
                    readOnly
                    value={issuedObsCamUrl}
                    className="flex-1 px-3 py-2 bg-surface-secondary border border-border rounded-lg text-xs font-mono text-txt-primary select-all"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      await navigator.clipboard.writeText(issuedObsCamUrl);
                      setCopiedObsUrl(true);
                      toast.success("OBS Final Broadcast URL copied");
                      setTimeout(() => setCopiedObsUrl(false), 2500);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-gold hover:bg-gold-dim text-surface-primary text-xs font-semibold shrink-0"
                  >
                    {copiedObsUrl ? <Check size={14} /> : <Copy size={14} />}
                    {copiedObsUrl ? "Copied" : "Copy"}
                  </button>
                </div>
                <p className="text-[11px] text-txt-secondary">
                  Prefer camera-only feed? Swap <code className="text-gold">/live/final-output</code> with <code className="text-gold">/live/camera-output</code> using the same token.
                </p>
              </div>
            )}

            <div className="rounded-xl bg-surface-secondary/50 border border-border p-3.5 text-xs text-txt-secondary space-y-1">
              <p className="font-semibold text-txt-primary">Single OBS Link Setup (Recommended):</p>
              <p>
                Add just <strong>one Browser Source</strong> (<code className="text-gold">1920×1080</code>) pointing to <code className="text-gold">/live/final-output?token=...</code> — it already overlays the auction graphics directly on top of your switched cameras and mic audio.
              </p>
            </div>
          </section>
        </div>
      </main>

      {/* QR Connection Modal */}
      {qrModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
          onClick={() => setQrModal(null)}
        >
          <div
            className="w-full max-w-md bg-surface-card border border-gold/50 rounded-2xl p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-2xl tracking-wider text-gold">
                {qrModal.slotNumber === MIC_SLOT_NUMBER
                  ? "CONNECT DEDICATED MIC 01"
                  : `CONNECT CAMERA 0${qrModal.slotNumber}`}
              </h3>
              <button
                type="button"
                onClick={() => setQrModal(null)}
                className="text-txt-secondary hover:text-white"
              >
                <X size={20} />
              </button>
            </div>

            <p className="text-xs text-txt-secondary">
              Scan this QR code with the smartphone camera (Safari on iOS or Chrome on Android). No admin login needed.
            </p>

            <div className="bg-white rounded-2xl p-4 w-fit mx-auto shadow-lg">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={qrModal.qrDataUrl}
                alt={`QR for Camera 0${qrModal.slotNumber}`}
                className="w-60 h-60"
              />
            </div>

            <div className="space-y-2">
              <p className="text-[11px] font-mono text-txt-secondary">
                Temporary link expires: {new Date(qrModal.expiresAt).toLocaleString()}
              </p>
              <div className="flex items-center gap-2">
                <input
                  readOnly
                  value={qrModal.url}
                  className="flex-1 px-3 py-2 bg-surface-secondary border border-border rounded-lg text-xs font-mono text-txt-primary select-all"
                />
                <button
                  type="button"
                  onClick={async () => {
                    await navigator.clipboard.writeText(qrModal.url);
                    setCopiedQrUrl(true);
                    toast.success("Camera connection URL copied");
                    setTimeout(() => setCopiedQrUrl(false), 2500);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-gold text-surface-primary text-xs font-semibold shrink-0"
                >
                  {copiedQrUrl ? <Check size={14} /> : <Copy size={14} />}
                  {copiedQrUrl ? "Copied" : "Copy"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Expanded Camera Preview Modal */}
      {previewSlotModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-6"
          onClick={() => setPreviewSlotModal(null)}
        >
          <div
            className="w-full max-w-5xl bg-surface-card border border-gold/50 rounded-2xl overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3 border-b border-border flex items-center justify-between">
              <span className="font-display text-xl tracking-wider text-gold flex items-center gap-2">
                <Camera size={18} /> CAMERA 0{previewSlotModal} LIVE PREVIEW
              </span>
              <button
                type="button"
                onClick={() => setPreviewSlotModal(null)}
                className="text-txt-secondary hover:text-white"
              >
                <X size={20} />
              </button>
            </div>
            <div className="aspect-video bg-black">
              <CameraVideoFeed
                stream={streams[previewSlotModal]}
                slot={slots.find((s) => s.slot_number === previewSlotModal)}
                muted={true}
                className="w-full h-full"
                labelOverlay
              />
            </div>
          </div>
        </div>
      )}

      {/* STUN / TURN Server Settings Modal */}
      {showTurnModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
          onClick={() => setShowTurnModal(false)}
        >
          <form
            onSubmit={handleSaveTurnServer}
            className="w-full max-w-lg bg-surface-card border border-border rounded-2xl p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-2xl tracking-wider text-gold">
                STUN / TURN RELAY SETTINGS
              </h3>
              <button
                type="button"
                onClick={() => setShowTurnModal(false)}
                className="text-txt-secondary hover:text-white"
              >
                <X size={20} />
              </button>
            </div>

            <p className="text-xs text-txt-secondary leading-relaxed">
              Google &amp; Cloudflare STUN servers are enabled automatically. Add a TURN relay URL below when phones run on separate mobile hotspots or strict corporate Wi-Fi NATs. Leave blank for STUN only.
            </p>

            <div className="space-y-3">
              <div>
                <label className="block text-xs text-txt-secondary mb-1">TURN Server URL</label>
                <input
                  value={turnUrl}
                  onChange={(e) => setTurnUrl(e.target.value)}
                  placeholder="turn:your-turn-host.com:3478 or turns:...:5349"
                  className="w-full px-3 py-2 bg-surface-secondary border border-border rounded-lg text-xs font-mono text-txt-primary focus:outline-none focus:border-gold"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-txt-secondary mb-1">TURN Username</label>
                  <input
                    value={turnUser}
                    onChange={(e) => setTurnUser(e.target.value)}
                    className="w-full px-3 py-2 bg-surface-secondary border border-border rounded-lg text-xs font-mono text-txt-primary focus:outline-none focus:border-gold"
                  />
                </div>
                <div>
                  <label className="block text-xs text-txt-secondary mb-1">TURN Credential</label>
                  <input
                    type="password"
                    value={turnCredential}
                    onChange={(e) => setTurnCredential(e.target.value)}
                    className="w-full px-3 py-2 bg-surface-secondary border border-border rounded-lg text-xs font-mono text-txt-primary focus:outline-none focus:border-gold"
                  />
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowTurnModal(false)}
                className="px-4 py-2 border border-border rounded-lg text-xs text-txt-secondary hover:text-txt-primary"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingTurn}
                className="px-5 py-2 bg-gold hover:bg-gold-dim text-surface-primary font-display tracking-wider rounded-lg text-sm disabled:opacity-50"
              >
                {savingTurn ? "SAVING..." : "SAVE NETWORK CONFIG"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
