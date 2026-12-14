"use client";

import { Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ShieldAlert, Video } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { getEffectiveIceServers } from "@/lib/cameraLayouts";
import { useCameraViewer } from "@/lib/cameraWebRTC";
import CameraStageView from "@/components/CameraStageView";
import type { CameraBroadcastConfig, CameraSlotState } from "@/types";

function ObsCameraOutputInner() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token")?.trim() ?? "";

  const [checking, setChecking] = useState(true);
  const [authorized, setAuthorized] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [slots, setSlots] = useState<CameraSlotState[]>([]);
  const [config, setConfig] = useState<CameraBroadcastConfig | null>(null);
  const camOutInFlightRef = useRef(false);

  useLayoutEffect(() => {
    const html = document.documentElement;
    const body = document.body;
    html.classList.add("obs-overlay-mode");
    html.style.background = "rgba(0, 0, 0, 0)";
    body.style.background = "rgba(0, 0, 0, 0)";
    return () => {
      html.classList.remove("obs-overlay-mode");
      html.style.background = "";
      body.style.background = "";
    };
  }, []);

  const fetchCameraOutputState = useCallback(async () => {
    if (!token) {
      setAuthorized(false);
      setAuthError("Missing OBS Camera Output token");
      setChecking(false);
      return;
    }
    if (camOutInFlightRef.current) return;
    camOutInFlightRef.current = true;
    try {
      const { data, error } = await supabase.rpc("get_obs_camera_output_state", {
        p_obs_token: token,
      });

      if (error || !data?.authorized || !data?.config) {
        setAuthorized(false);
        setSlots([]);
        setConfig(null);
        setAuthError(
          data?.error || error?.message || "OBS Camera Output access denied or revoked"
        );
        setChecking(false);
        return;
      }

      setAuthorized(true);
      setAuthError(null);
      setSlots((data.slots ?? []) as CameraSlotState[]);
      setConfig(data.config as CameraBroadcastConfig);
      setChecking(false);
    } finally {
      camOutInFlightRef.current = false;
    }
  }, [token]);

  // Poll every 4s with overlap guard so layout & camera switches happen smoothly without saturating PostgREST
  useEffect(() => {
    fetchCameraOutputState();
    const interval = setInterval(fetchCameraOutputState, 4000);
    return () => clearInterval(interval);
  }, [fetchCameraOutputState]);

  const iceServers = useMemo(
    () => getEffectiveIceServers(config?.ice_servers_json ?? null),
    [config?.ice_servers_json]
  );

  const { streams } = useCameraViewer({
    slots,
    enabled: authorized,
    iceServers,
    viewerPrefix: "obs",
  });

  if (checking) {
    return (
      <div className="w-screen h-screen bg-transparent flex items-end justify-end p-6 pointer-events-none">
        <div
          className="inline-flex items-center gap-2 px-4 py-2 rounded-full border border-border text-xs font-mono text-txt-secondary"
          style={{ backgroundColor: "rgba(11, 18, 34, 0.94)" }}
        >
          <Video size={14} className="text-gold animate-pulse" />
          Connecting OBS Camera Output...
        </div>
      </div>
    );
  }

  if (!authorized || !config) {
    return (
      <div className="w-screen h-screen bg-transparent flex items-center justify-center p-6 text-white">
        <div
          className="max-w-md w-full border border-accent-red/60 rounded-2xl p-8 text-center space-y-3 shadow-2xl"
          style={{ backgroundColor: "rgba(20, 29, 49, 0.96)" }}
        >
          <div className="w-14 h-14 mx-auto rounded-full bg-accent-red/15 flex items-center justify-center">
            <ShieldAlert size={28} className="text-accent-red" />
          </div>
          <h1 className="font-display text-2xl tracking-wider text-white">
            OBS CAMERA OUTPUT LOCKED
          </h1>
          <p className="text-sm text-txt-secondary">
            {authError || "Generate a valid OBS Camera Output URL inside TCL Camera Studio."}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div
      className="w-screen h-screen overflow-hidden"
      style={{ backgroundColor: "rgba(0, 0, 0, 0)" }}
    >
      <CameraStageView
        slots={slots}
        config={config}
        streams={streams}
        forceMuteAll={false}
        transparentOffline={true}
      />
    </div>
  );
}

export default function ObsCameraOutputPage() {
  return (
    <Suspense
      fallback={
        <div className="w-screen h-screen bg-transparent flex items-end justify-end p-6 text-xs font-mono text-txt-secondary">
          Loading OBS Camera Output...
        </div>
      }
    >
      <ObsCameraOutputInner />
    </Suspense>
  );
}
