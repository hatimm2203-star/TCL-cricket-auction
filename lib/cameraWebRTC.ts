"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import type {
  CameraFps,
  CameraNetworkQuality,
  CameraResolution,
  CameraSlotNumber,
  CameraSlotState,
} from "@/types";

export interface CameraRemoteControlPayload {
  slotNumber: CameraSlotNumber;
  zoom_level?: number;
  night_boost?: boolean;
  torch_enabled?: boolean;
  resolution?: CameraResolution;
  fps?: CameraFps;
}

export async function sendCameraRemoteControl(
  payload: CameraRemoteControlPayload
): Promise<void> {
  const topic = `tcl-camera-room-${payload.slotNumber}`;
  const fullTopic = `realtime:${topic}`;
  const existing = supabase.getChannels().find((c) => c.topic === fullTopic);
  const messagePayload = {
    type: "camera-remote-control",
    ...payload,
  };

  if (existing) {
    try {
      await existing.send({
        type: "broadcast",
        event: "signal",
        payload: messagePayload,
      });
    } catch {
      // Ignore transient broadcast errors; heartbeat DB target sync backs it up
    }
    return;
  }

  const ch = supabase.channel(topic, { config: { broadcast: { self: false } } });
  await new Promise<void>((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      resolve();
    };
    const timeout = setTimeout(() => {
      supabase.removeChannel(ch);
      finish();
    }, 2000);

    ch.subscribe((status) => {
      if (status === "SUBSCRIBED") {
        ch.send({
          type: "broadcast",
          event: "signal",
          payload: messagePayload,
        })
          .catch(() => {})
          .finally(() => {
            clearTimeout(timeout);
            setTimeout(() => {
              supabase.removeChannel(ch);
              finish();
            }, 250);
          });
      }
    });
  });
}

export interface CameraStatsSample {
  bitrateKbps: number | null;
  rttMs: number | null;
  packetLoss: number | null;
  networkQuality: CameraNetworkQuality;
  viewerCount: number;
}

interface PublisherOptions {
  slotNumber: CameraSlotNumber | null;
  stream: MediaStream | null;
  streaming: boolean;
  signalKey: string | null;
  sessionId: string | null;
  resolution: CameraResolution;
  iceServers: RTCIceServer[];
  onStatsSample?: (stats: CameraStatsSample) => void;
  onRemoteControl?: (command: CameraRemoteControlPayload) => void;
}

function classifyQuality(
  bitrateKbps: number | null,
  rttMs: number | null,
  packetLoss: number | null
): CameraNetworkQuality {
  if (bitrateKbps === null && rttMs === null) return "good";
  const loss = packetLoss ?? 0;
  const rtt = rttMs ?? 40;
  const kbps = bitrateKbps ?? 800;

  if (loss > 6 || rtt > 350 || kbps < 200) return "poor";
  if (loss > 2.5 || rtt > 180 || kbps < 500) return "fair";
  if (loss <= 0.8 && rtt <= 90 && kbps >= 900) return "excellent";
  return "good";
}

function applyBitrateCap(pc: RTCPeerConnection, resolution: CameraResolution) {
  const maxBitrate =
    resolution === "max"
      ? 5_500_000
      : resolution === "1080p"
        ? 3_400_000
        : resolution === "720p"
          ? 1_800_000
          : resolution === "480p"
            ? 1_100_000
            : 650_000;
  for (const sender of pc.getSenders()) {
    if (sender.track?.kind !== "video") continue;
    try {
      const params = sender.getParameters();
      if (!params.encodings || params.encodings.length === 0) {
        params.encodings = [{}];
      }
      params.encodings[0].maxBitrate = maxBitrate;
      params.degradationPreference = "maintain-resolution";
      sender.setParameters(params).catch(() => {});
    } catch {
      // Some mobile Safari versions restrict setParameters selectively
    }
  }
}

export function useCameraPublisher({
  slotNumber,
  stream,
  streaming,
  signalKey,
  sessionId,
  resolution,
  iceServers,
  onStatsSample,
  onRemoteControl,
}: PublisherOptions) {
  const [viewerCount, setViewerCount] = useState(0);
  const streamRef = useRef<MediaStream | null>(stream);
  const signalKeyRef = useRef<string | null>(signalKey);
  const sessionIdRef = useRef<string | null>(sessionId);
  const resolutionRef = useRef<CameraResolution>(resolution);
  const iceServersRef = useRef<RTCIceServer[]>(iceServers);
  const onStatsRef = useRef(onStatsSample);
  const onRemoteControlRef = useRef(onRemoteControl);

  streamRef.current = stream;
  signalKeyRef.current = signalKey;
  sessionIdRef.current = sessionId;
  resolutionRef.current = resolution;
  iceServersRef.current = iceServers;
  onStatsRef.current = onStatsSample;
  onRemoteControlRef.current = onRemoteControl;

  const peersRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const pendingIceRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const prevBytesRef = useRef<{ ts: number; bytes: number } | null>(null);

  // Hot-swap tracks when user switches front/rear camera or resolution mid-stream
  useEffect(() => {
    if (!stream) return;
    const videoTrack = stream.getVideoTracks()[0] ?? null;
    const audioTrack = stream.getAudioTracks()[0] ?? null;

    peersRef.current.forEach((pc) => {
      for (const sender of pc.getSenders()) {
        if (sender.track?.kind === "video" && videoTrack && sender.track !== videoTrack) {
          sender.replaceTrack(videoTrack).catch(() => {});
        } else if (sender.track?.kind === "audio" && audioTrack && sender.track !== audioTrack) {
          sender.replaceTrack(audioTrack).catch(() => {});
        }
      }
      applyBitrateCap(pc, resolution);
    });
  }, [stream, resolution]);

  useEffect(() => {
    const peersMap = peersRef.current;
    const pendingIceMap = pendingIceRef.current;

    if (!streaming || !slotNumber || !signalKey || !sessionId) {
      peersMap.forEach((pc) => pc.close());
      peersMap.clear();
      pendingIceMap.clear();
      setViewerCount(0);
      return;
    }

    const channelName = `tcl-camera-room-${slotNumber}`;
    const channel = supabase.channel(channelName, {
      config: { broadcast: { self: false } },
    });

    const syncViewerCount = () => {
      let active = 0;
      peersRef.current.forEach((pc) => {
        if (pc.connectionState !== "closed" && pc.connectionState !== "failed") {
          active += 1;
        }
      });
      setViewerCount(active);
    };

    const createOfferForViewer = async (viewerId: string, iceRestart = false) => {
      const activeStream = streamRef.current;
      const curKey = signalKeyRef.current;
      const curSess = sessionIdRef.current;
      if (!activeStream || !curKey || !curSess) return;

      let pc = peersRef.current.get(viewerId);
      if (!pc || pc.connectionState === "closed" || !iceRestart) {
        if (pc) pc.close();
        pc = new RTCPeerConnection({ iceServers: iceServersRef.current });
        peersRef.current.set(viewerId, pc);
        pendingIceRef.current.set(viewerId, []);

        for (const track of activeStream.getTracks()) {
          pc.addTrack(track, activeStream);
        }
        applyBitrateCap(pc, resolutionRef.current);

        pc.onicecandidate = (event) => {
          if (!event.candidate || !signalKeyRef.current || !sessionIdRef.current) return;
          channel.send({
            type: "broadcast",
            event: "signal",
            payload: {
              type: "ice-candidate",
              from: "publisher",
              viewerId,
              slotNumber,
              sessionId: sessionIdRef.current,
              signalKey: signalKeyRef.current,
              candidate: event.candidate.toJSON(),
            },
          });
        };

        const activePc = pc;
        activePc.onconnectionstatechange = () => {
          syncViewerCount();
          if (
            activePc.connectionState === "disconnected" ||
            activePc.connectionState === "failed"
          ) {
            setTimeout(() => {
              if (
                peersRef.current.get(viewerId) === activePc &&
                (activePc.connectionState === "disconnected" ||
                  activePc.connectionState === "failed")
              ) {
                createOfferForViewer(viewerId, true).catch(() => {});
              }
            }, 1800);
          }
        };
      }

      try {
        const offer = await pc.createOffer(iceRestart ? { iceRestart: true } : undefined);
        await pc.setLocalDescription(offer);
        channel.send({
          type: "broadcast",
          event: "signal",
          payload: {
            type: "webrtc-offer",
            viewerId,
            slotNumber,
            sessionId: curSess,
            signalKey: curKey,
            sdp: offer,
          },
        });
        syncViewerCount();
      } catch {
        // Ignore transient negotiation race
      }
    };

    channel
      .on("broadcast", { event: "signal" }, async ({ payload }) => {
        if (!payload || payload.slotNumber !== slotNumber) return;
        if (payload.type === "camera-remote-control") {
          onRemoteControlRef.current?.(payload as CameraRemoteControlPayload);
          return;
        }
        if (!signalKeyRef.current || payload.signalKey !== signalKeyRef.current) return;

        if (payload.type === "viewer-join" && payload.viewerId) {
          await createOfferForViewer(String(payload.viewerId), false);
          return;
        }

        if (payload.type === "viewer-leave" && payload.viewerId) {
          const pc = peersRef.current.get(String(payload.viewerId));
          if (pc) pc.close();
          peersRef.current.delete(String(payload.viewerId));
          pendingIceRef.current.delete(String(payload.viewerId));
          syncViewerCount();
          return;
        }

        if (payload.type === "webrtc-answer" && payload.viewerId && payload.sdp) {
          const pc = peersRef.current.get(String(payload.viewerId));
          if (!pc) return;
          try {
            await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
            const queued = pendingIceRef.current.get(String(payload.viewerId)) ?? [];
            for (const cand of queued) {
              await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
            }
            pendingIceRef.current.set(String(payload.viewerId), []);
          } catch {
            // Ignore mismatched state
          }
          return;
        }

        if (
          payload.type === "ice-candidate" &&
          payload.from === "viewer" &&
          payload.viewerId &&
          payload.candidate
        ) {
          const vId = String(payload.viewerId);
          const pc = peersRef.current.get(vId);
          if (!pc) return;
          if (pc.remoteDescription) {
            await pc.addIceCandidate(new RTCIceCandidate(payload.candidate)).catch(() => {});
          } else {
            const list = pendingIceRef.current.get(vId) ?? [];
            list.push(payload.candidate);
            pendingIceRef.current.set(vId, list);
          }
        }
      })
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          channel.send({
            type: "broadcast",
            event: "signal",
            payload: {
              type: "publisher-ready",
              slotNumber,
              sessionId: sessionIdRef.current,
              signalKey: signalKeyRef.current,
            },
          });
        }
      });

    // Periodically collect WebRTC outbound video stats
    const statsTimer = setInterval(async () => {
      const entries = Array.from(peersRef.current.entries());
      const preferred =
        entries.find(([id, pc]) => id.startsWith("obs-") && pc.connectionState === "connected") ??
        entries.find(([, pc]) => pc.connectionState === "connected") ??
        entries[0];

      if (!preferred) {
        onStatsRef.current?.({
          bitrateKbps: null,
          rttMs: null,
          packetLoss: null,
          networkQuality: "good",
          viewerCount: 0,
        });
        return;
      }

      try {
        const report = await preferred[1].getStats();
        let bytesSent = 0;
        let packetsSent = 0;
        let packetsLost = 0;
        let rttMs: number | null = null;

        report.forEach((stat) => {
          if (stat.type === "outbound-rtp" && stat.kind === "video") {
            bytesSent = stat.bytesSent ?? 0;
            packetsSent = stat.packetsSent ?? 0;
          } else if (stat.type === "remote-inbound-rtp" && stat.kind === "video") {
            if (typeof stat.roundTripTime === "number") {
              rttMs = Math.round(stat.roundTripTime * 1000);
            }
            if (typeof stat.packetsLost === "number") {
              packetsLost = Math.max(0, stat.packetsLost);
            }
          }
        });

        const now = Date.now();
        let bitrateKbps: number | null = null;
        if (prevBytesRef.current && bytesSent >= prevBytesRef.current.bytes) {
          const dtSec = (now - prevBytesRef.current.ts) / 1000;
          if (dtSec > 0.2) {
            bitrateKbps = Math.round(((bytesSent - prevBytesRef.current.bytes) * 8) / dtSec / 1000);
          }
        }
        prevBytesRef.current = { ts: now, bytes: bytesSent };

        const totalPkts = packetsSent + packetsLost;
        const packetLoss =
          totalPkts > 0 ? Number(((packetsLost / totalPkts) * 100).toFixed(2)) : 0;
        const networkQuality = classifyQuality(bitrateKbps, rttMs, packetLoss);

        onStatsRef.current?.({
          bitrateKbps,
          rttMs,
          packetLoss,
          networkQuality,
          viewerCount: peersRef.current.size,
        });
      } catch {
        // Ignore transient stats errors
      }
    }, 3000);

    return () => {
      clearInterval(statsTimer);
      peersMap.forEach((pc) => pc.close());
      peersMap.clear();
      pendingIceMap.clear();
      prevBytesRef.current = null;
      supabase.removeChannel(channel);
    };
  }, [streaming, slotNumber, signalKey, sessionId]);

  return { viewerCount };
}

interface ViewerOptions {
  slots: CameraSlotState[];
  enabled: boolean;
  iceServers: RTCIceServer[];
  viewerPrefix: string;
}

export function useCameraViewer({
  slots,
  enabled,
  iceServers,
  viewerPrefix,
}: ViewerOptions) {
  const viewerIdRef = useRef<string>(
    `${viewerPrefix}-${Math.random().toString(36).slice(2, 10)}`
  );
  const [streams, setStreams] = useState<Partial<Record<CameraSlotNumber, MediaStream>>>({});
  const [connectionStates, setConnectionStates] = useState<
    Partial<Record<CameraSlotNumber, RTCPeerConnectionState>>
  >({});
  const [reconnectTicks, setReconnectTicks] = useState<Record<CameraSlotNumber, number>>({
    1: 0,
    2: 0,
    3: 0,
    4: 0,
    5: 0,
    6: 0,
  });

  const iceServersRef = useRef<RTCIceServer[]>(iceServers);
  iceServersRef.current = iceServers;

  const reconnectSlot = useCallback((slotNumber: CameraSlotNumber) => {
    setReconnectTicks((prev) => ({
      ...prev,
      [slotNumber]: (prev[slotNumber] ?? 0) + 1,
    }));
  }, []);

  // Build stable per-slot dependency keys so unrelated UI polls never tear down WebRTC
  const slot1 = slots.find((s) => s.slot_number === 1);
  const slot2 = slots.find((s) => s.slot_number === 2);
  const slot3 = slots.find((s) => s.slot_number === 3);
  const slot4 = slots.find((s) => s.slot_number === 4);
  const slot5 = slots.find((s) => s.slot_number === 5);
  const slot6 = slots.find((s) => s.slot_number === 6);

  const slotConfigs = useMemo(
    () => [
      {
        slotNumber: 1 as CameraSlotNumber,
        active: Boolean(
          enabled && slot1?.is_connected && slot1?.enabled && slot1?.signal_key && slot1?.active_session_id
        ),
        signalKey: slot1?.signal_key ?? null,
        sessionId: slot1?.active_session_id ?? null,
        tick: reconnectTicks[1],
      },
      {
        slotNumber: 2 as CameraSlotNumber,
        active: Boolean(
          enabled && slot2?.is_connected && slot2?.enabled && slot2?.signal_key && slot2?.active_session_id
        ),
        signalKey: slot2?.signal_key ?? null,
        sessionId: slot2?.active_session_id ?? null,
        tick: reconnectTicks[2],
      },
      {
        slotNumber: 3 as CameraSlotNumber,
        active: Boolean(
          enabled && slot3?.is_connected && slot3?.enabled && slot3?.signal_key && slot3?.active_session_id
        ),
        signalKey: slot3?.signal_key ?? null,
        sessionId: slot3?.active_session_id ?? null,
        tick: reconnectTicks[3],
      },
      {
        slotNumber: 4 as CameraSlotNumber,
        active: Boolean(
          enabled && slot4?.is_connected && slot4?.enabled && slot4?.signal_key && slot4?.active_session_id
        ),
        signalKey: slot4?.signal_key ?? null,
        sessionId: slot4?.active_session_id ?? null,
        tick: reconnectTicks[4],
      },
      {
        slotNumber: 5 as CameraSlotNumber,
        active: Boolean(
          enabled && slot5?.is_connected && slot5?.enabled && slot5?.signal_key && slot5?.active_session_id
        ),
        signalKey: slot5?.signal_key ?? null,
        sessionId: slot5?.active_session_id ?? null,
        tick: reconnectTicks[5],
      },
      {
        slotNumber: 6 as CameraSlotNumber,
        active: Boolean(
          enabled && slot6?.is_connected && slot6?.enabled && slot6?.signal_key && slot6?.active_session_id
        ),
        signalKey: slot6?.signal_key ?? null,
        sessionId: slot6?.active_session_id ?? null,
        tick: reconnectTicks[6],
      },
    ],
    [
      enabled,
      slot1?.is_connected,
      slot1?.enabled,
      slot1?.signal_key,
      slot1?.active_session_id,
      slot2?.is_connected,
      slot2?.enabled,
      slot2?.signal_key,
      slot2?.active_session_id,
      slot3?.is_connected,
      slot3?.enabled,
      slot3?.signal_key,
      slot3?.active_session_id,
      slot4?.is_connected,
      slot4?.enabled,
      slot4?.signal_key,
      slot4?.active_session_id,
      slot5?.is_connected,
      slot5?.enabled,
      slot5?.signal_key,
      slot5?.active_session_id,
      slot6?.is_connected,
      slot6?.enabled,
      slot6?.signal_key,
      slot6?.active_session_id,
      reconnectTicks,
    ]
  );

  // Manage 6 completely independent peer effects (5 video cameras + 1 dedicated audio mic)
  useSlotPeer({
    ...slotConfigs[0],
    viewerId: viewerIdRef.current,
    iceServersRef,
    onStream: (s) => setStreams((prev) => ({ ...prev, 1: s ?? undefined })),
    onState: (st) => setConnectionStates((prev) => ({ ...prev, 1: st })),
  });
  useSlotPeer({
    ...slotConfigs[1],
    viewerId: viewerIdRef.current,
    iceServersRef,
    onStream: (s) => setStreams((prev) => ({ ...prev, 2: s ?? undefined })),
    onState: (st) => setConnectionStates((prev) => ({ ...prev, 2: st })),
  });
  useSlotPeer({
    ...slotConfigs[2],
    viewerId: viewerIdRef.current,
    iceServersRef,
    onStream: (s) => setStreams((prev) => ({ ...prev, 3: s ?? undefined })),
    onState: (st) => setConnectionStates((prev) => ({ ...prev, 3: st })),
  });
  useSlotPeer({
    ...slotConfigs[3],
    viewerId: viewerIdRef.current,
    iceServersRef,
    onStream: (s) => setStreams((prev) => ({ ...prev, 4: s ?? undefined })),
    onState: (st) => setConnectionStates((prev) => ({ ...prev, 4: st })),
  });
  useSlotPeer({
    ...slotConfigs[4],
    viewerId: viewerIdRef.current,
    iceServersRef,
    onStream: (s) => setStreams((prev) => ({ ...prev, 5: s ?? undefined })),
    onState: (st) => setConnectionStates((prev) => ({ ...prev, 5: st })),
  });
  useSlotPeer({
    ...slotConfigs[5],
    viewerId: viewerIdRef.current,
    iceServersRef,
    onStream: (s) => setStreams((prev) => ({ ...prev, 6: s ?? undefined })),
    onState: (st) => setConnectionStates((prev) => ({ ...prev, 6: st })),
  });

  return {
    streams,
    connectionStates,
    viewerId: viewerIdRef.current,
    reconnectSlot,
  };
}

function useSlotPeer({
  slotNumber,
  active,
  signalKey,
  sessionId,
  tick,
  viewerId,
  iceServersRef,
  onStream,
  onState,
}: {
  slotNumber: CameraSlotNumber;
  active: boolean;
  signalKey: string | null;
  sessionId: string | null;
  tick: number;
  viewerId: string;
  iceServersRef: React.MutableRefObject<RTCIceServer[]>;
  onStream: (stream: MediaStream | null) => void;
  onState: (state: RTCPeerConnectionState) => void;
}) {
  const onStreamRef = useRef(onStream);
  const onStateRef = useRef(onState);
  onStreamRef.current = onStream;
  onStateRef.current = onState;

  useEffect(() => {
    if (!active || !signalKey || !sessionId) {
      onStreamRef.current(null);
      onStateRef.current("closed");
      return;
    }

    let pc: RTCPeerConnection | null = null;
    let pendingIce: RTCIceCandidateInit[] = [];
    let isConnected = false;

    const channel = supabase.channel(`tcl-camera-room-${slotNumber}`, {
      config: { broadcast: { self: false } },
    });

    const announceJoin = () => {
      channel.send({
        type: "broadcast",
        event: "signal",
        payload: {
          type: "viewer-join",
          viewerId,
          slotNumber,
          signalKey,
        },
      });
    };

    channel
      .on("broadcast", { event: "signal" }, async ({ payload }) => {
        if (!payload || payload.slotNumber !== slotNumber) return;
        if (payload.signalKey !== signalKey) return;

        if (payload.type === "publisher-ready") {
          isConnected = false;
          announceJoin();
          return;
        }

        if (payload.viewerId !== viewerId) return;

        if (payload.type === "webrtc-offer" && payload.sdp) {
          if (pc) pc.close();
          pendingIce = [];
          isConnected = false;

          pc = new RTCPeerConnection({ iceServers: iceServersRef.current });
          const nextPc = pc;
          onStateRef.current(nextPc.connectionState);

          nextPc.ontrack = (event) => {
            const remoteStream = event.streams?.[0] ?? new MediaStream([event.track]);
            onStreamRef.current(remoteStream);
          };

          nextPc.onicecandidate = (event) => {
            if (!event.candidate) return;
            channel.send({
              type: "broadcast",
              event: "signal",
              payload: {
                type: "ice-candidate",
                from: "viewer",
                viewerId,
                slotNumber,
                signalKey,
                candidate: event.candidate.toJSON(),
              },
            });
          };

          nextPc.onconnectionstatechange = () => {
            onStateRef.current(nextPc.connectionState);
            if (nextPc.connectionState === "connected") {
              isConnected = true;
            } else if (
              nextPc.connectionState === "failed" ||
              nextPc.connectionState === "disconnected"
            ) {
              isConnected = false;
            }
          };

          try {
            await nextPc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
            for (const cand of pendingIce) {
              await nextPc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
            }
            pendingIce = [];

            const answer = await nextPc.createAnswer();
            await nextPc.setLocalDescription(answer);
            channel.send({
              type: "broadcast",
              event: "signal",
              payload: {
                type: "webrtc-answer",
                viewerId,
                slotNumber,
                signalKey,
                sdp: answer,
              },
            });
          } catch {
            // Retry via periodic join beacon
          }
          return;
        }

        if (
          payload.type === "ice-candidate" &&
          payload.from === "publisher" &&
          payload.candidate
        ) {
          if (pc && pc.remoteDescription) {
            await pc.addIceCandidate(new RTCIceCandidate(payload.candidate)).catch(() => {});
          } else {
            pendingIce.push(payload.candidate);
          }
        }
      })
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          announceJoin();
        }
      });

    // Retry joining if phone finished connecting slightly later or negotiation stalled
    const joinRetry = setInterval(() => {
      if (!isConnected) {
        announceJoin();
      }
    }, 4000);

    return () => {
      clearInterval(joinRetry);
      channel.send({
        type: "broadcast",
        event: "signal",
        payload: {
          type: "viewer-leave",
          viewerId,
          slotNumber,
          signalKey,
        },
      });
      if (pc) pc.close();
      supabase.removeChannel(channel);
      onStreamRef.current(null);
    };
  }, [slotNumber, active, signalKey, sessionId, tick, viewerId, iceServersRef]);
}
