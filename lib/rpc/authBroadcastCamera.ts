import crypto from "crypto";
import bcrypt from "bcryptjs";
import {
  addHoursIso,
  getAppConfigValue,
  insertBroadcastSession,
  isFutureIso,
  isValidAdminSession,
  isValidBroadcastSession,
  isValidScorerSession,
  nowIso,
  patchRow,
  randomTokenHex,
  readCollection,
  readRow,
  readSingleton,
  setAppConfigValue,
  sha256Hex,
  writeRow,
} from "@/lib/rpc/rtdbStore";

type RpcArgs = Record<string, unknown>;

function strOrNull(val: unknown): string | null {
  if (typeof val !== "string") return null;
  const trimmed = val.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function clampZoom(val: unknown, maxZoom = 50): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return 1;
  return Math.max(1, Math.min(maxZoom, Math.round(num * 100) / 100));
}

function getStaleOfflineUpdates(slots: Record<string, unknown>[]): Record<string, unknown>[] {
  const cutoff = Date.now() - 18_000;
  return slots.filter((s) => {
    if (s.is_connected !== true || !s.last_heartbeat_at) return false;
    const ms = Date.parse(String(s.last_heartbeat_at));
    return Number.isFinite(ms) && ms < cutoff;
  });
}

async function markStaleSlotsOfflineIfNeeded(slots: Record<string, unknown>[]) {
  const stale = getStaleOfflineUpdates(slots);
  if (stale.length === 0) return;
  const ts = nowIso();
  await Promise.all(
    stale.map((s) => {
      s.is_connected = false;
      s.network_quality = "offline";
      s.updated_at = ts;
      return patchRow("camera_slots", String(s.slot_number), {
        is_connected: false,
        network_quality: "offline",
        updated_at: ts,
      });
    })
  );
}

export async function verifyAdminLogin(args: RpcArgs) {
  const passcode = typeof args.p_passcode === "string" ? args.p_passcode : "";
  const expected = await getAppConfigValue("admin_passcode");
  if (!expected || !passcode || expected !== passcode) {
    return { valid: false, error: "Invalid admin passcode" };
  }
  const rawToken = randomTokenHex(24);
  await insertBroadcastSession({
    tokenHash: sha256Hex(rawToken),
    scope: "admin",
    passwordVersion: 1,
    ttlHours: 12,
  });
  return { valid: true, admin_token: rawToken };
}

export async function verifyScoringLogin(args: RpcArgs) {
  const passcode = typeof args.p_passcode === "string" ? args.p_passcode : "";
  if (!passcode.trim()) {
    return { valid: false, error: "Passcode is required" };
  }
  const [adminPass, scorerPass] = await Promise.all([
    getAppConfigValue("admin_passcode"),
    getAppConfigValue("scorer_passcode"),
  ]);
  let scope: "admin" | "scorer" | null = null;
  if (adminPass && passcode === adminPass) scope = "admin";
  else if (scorerPass && passcode === scorerPass) scope = "scorer";
  else return { valid: false, error: "Invalid Admin or Scorer passcode" };

  const rawToken = randomTokenHex(24);
  await insertBroadcastSession({
    tokenHash: sha256Hex(rawToken),
    scope,
    passwordVersion: 1,
    ttlHours: 12,
  });
  return { valid: true, role: scope, token: rawToken };
}

export async function verifyScoringSession(args: RpcArgs) {
  const valid = await isValidScorerSession(strOrNull(args.p_token));
  return { valid };
}

export async function getBroadcastGateStatus() {
  const sec = await readSingleton<Record<string, unknown>>("broadcast_security");
  return {
    protection_enabled: sec?.password_protection_enabled !== false,
    password_configured: Boolean(sec?.password_hash),
  };
}

export async function verifyBroadcastPassword(args: RpcArgs) {
  const sec = await readSingleton<Record<string, unknown>>("broadcast_security");
  const protectionEnabled = sec?.password_protection_enabled !== false;
  if (protectionEnabled) {
    const hash = strOrNull(sec?.password_hash);
    if (!hash) {
      return { unlocked: false, error: "Broadcast password has not been set by Admin yet" };
    }
    const pw = typeof args.p_password === "string" ? args.p_password : "";
    if (!pw || !bcrypt.compareSync(pw, hash)) {
      return { unlocked: false, error: "Incorrect broadcast password" };
    }
  }
  const rawToken = randomTokenHex(24);
  await insertBroadcastSession({
    tokenHash: sha256Hex(rawToken),
    scope: "broadcast",
    passwordVersion: Number(sec?.password_version ?? 1),
    ttlHours: 12,
  });
  return {
    unlocked: true,
    session_token: rawToken,
    protection_enabled: protectionEnabled,
  };
}

export async function verifyBroadcastSession(args: RpcArgs) {
  const sec = await readSingleton<Record<string, unknown>>("broadcast_security");
  const valid = await isValidBroadcastSession(strOrNull(args.p_session_token));
  return {
    valid,
    protection_enabled: sec?.password_protection_enabled !== false,
    password_configured: Boolean(sec?.password_hash),
  };
}

export async function getBroadcastControlSettings(args: RpcArgs) {
  if (!(await isValidBroadcastSession(strOrNull(args.p_session_token)))) {
    return { authorized: false, error: "Broadcast authentication required" };
  }
  const [cfg, sec] = await Promise.all([
    readSingleton<Record<string, unknown>>("broadcast_settings"),
    readSingleton<Record<string, unknown>>("broadcast_security"),
  ]);
  return {
    authorized: true,
    settings: cfg ?? {},
    obs_access_enabled: Boolean(sec?.obs_access_enabled),
    has_obs_token: Boolean(sec?.obs_token_hash),
    obs_token_hint: sec?.obs_token_hint ?? null,
    protection_enabled: sec?.password_protection_enabled !== false,
  };
}

export async function getBroadcastSecurityStatus(args: RpcArgs) {
  if (!(await isValidAdminSession(strOrNull(args.p_admin_token)))) {
    return { error: "Unauthorized: Admin authentication required" };
  }
  const sec = await readSingleton<Record<string, unknown>>("broadcast_security");
  return {
    has_password: Boolean(sec?.password_hash),
    password_protection_enabled: sec?.password_protection_enabled !== false,
    password_updated_at: sec?.password_updated_at ?? null,
    obs_access_enabled: Boolean(sec?.obs_access_enabled),
    has_obs_token: Boolean(sec?.obs_token_hash),
    obs_token_hint: sec?.obs_token_hint ?? null,
    obs_token_updated_at: sec?.obs_token_updated_at ?? null,
  };
}

export async function updateBroadcastSecurityToggles(args: RpcArgs) {
  if (!(await isValidAdminSession(strOrNull(args.p_admin_token)))) {
    return { error: "Unauthorized: Admin authentication required" };
  }
  const sec = (await readSingleton<Record<string, unknown>>("broadcast_security")) ?? { id: 1 };
  const pwEnabled = Boolean(args.p_password_protection_enabled);
  const obsEnabled = Boolean(args.p_obs_access_enabled);
  if (pwEnabled && !sec.password_hash) {
    return { error: "Set a broadcast password first before turning protection ON" };
  }
  const prevVersion = Number(sec.password_version ?? 1);
  const nextVersion =
    pwEnabled && sec.password_protection_enabled === false ? prevVersion + 1 : prevVersion;

  await patchRow("broadcast_security", "1", {
    id: 1,
    password_protection_enabled: pwEnabled,
    obs_access_enabled: obsEnabled,
    password_version: nextVersion,
    updated_at: nowIso(),
  });
  return {
    success: true,
    password_protection_enabled: pwEnabled,
    obs_access_enabled: obsEnabled,
  };
}

export async function changeBroadcastPassword(args: RpcArgs) {
  if (!(await isValidAdminSession(strOrNull(args.p_admin_token)))) {
    return { error: "Unauthorized: Admin authentication required" };
  }
  const newPw = typeof args.p_new_password === "string" ? args.p_new_password : "";
  if (newPw.trim().length < 6) {
    return { error: "New broadcast password must be at least 6 characters" };
  }
  const sec = (await readSingleton<Record<string, unknown>>("broadcast_security")) ?? { id: 1 };
  if (sec.password_hash) {
    const curPw = typeof args.p_current_password === "string" ? args.p_current_password : "";
    if (!curPw || !bcrypt.compareSync(curPw, String(sec.password_hash))) {
      return { error: "Current broadcast password is incorrect" };
    }
  }
  const ts = nowIso();
  await patchRow("broadcast_security", "1", {
    id: 1,
    password_hash: bcrypt.hashSync(newPw, 10),
    password_version: Number(sec.password_version ?? 1) + 1,
    password_updated_at: ts,
    updated_at: ts,
  });
  return { success: true, has_password: true, password_updated_at: ts };
}

export async function regenerateObsOverlayToken(args: RpcArgs) {
  if (!(await isValidAdminSession(strOrNull(args.p_admin_token)))) {
    return { error: "Unauthorized: Admin authentication required" };
  }
  const raw = randomTokenHex(24);
  const hint = raw.slice(-4);
  const ts = nowIso();
  await patchRow("broadcast_security", "1", {
    id: 1,
    obs_token_hash: sha256Hex(raw),
    obs_token_hint: hint,
    obs_access_enabled: true,
    obs_token_updated_at: ts,
    updated_at: ts,
  });
  return {
    success: true,
    token: raw,
    hint,
    obs_access_enabled: true,
    obs_token_updated_at: ts,
  };
}

export async function revokeObsOverlayToken(args: RpcArgs) {
  if (!(await isValidAdminSession(strOrNull(args.p_admin_token)))) {
    return { error: "Unauthorized: Admin authentication required" };
  }
  const ts = nowIso();
  await patchRow("broadcast_security", "1", {
    id: 1,
    obs_token_hash: null,
    obs_token_hint: null,
    obs_access_enabled: false,
    obs_token_updated_at: ts,
    updated_at: ts,
  });
  return { success: true, obs_access_enabled: false, has_obs_token: false };
}

export async function getObsOverlayPayload(args: RpcArgs) {
  const sec = await readSingleton<Record<string, unknown>>("broadcast_security");
  if (!sec?.obs_access_enabled || !sec?.obs_token_hash) {
    return { authorized: false, error: "OBS Overlay access is disabled or revoked" };
  }
  const token = strOrNull(args.p_token);
  if (!token) {
    return { authorized: false, error: "Missing OBS Overlay access token" };
  }
  if (sha256Hex(token) !== sec.obs_token_hash) {
    return { authorized: false, error: "Invalid or revoked OBS Overlay access token" };
  }
  const cfg = await readSingleton<Record<string, unknown>>("broadcast_settings");
  return { authorized: true, settings: cfg ?? {} };
}

export async function updateBroadcastSettings(args: RpcArgs) {
  if (!(await isValidBroadcastSession(strOrNull(args.p_session_token)))) {
    return { authorized: false, error: "Broadcast authentication required" };
  }
  const payload = (args.p_payload as Record<string, unknown>) ?? {};
  const cur = (await readSingleton<Record<string, unknown>>("broadcast_settings")) ?? { id: 1 };
  const next: Record<string, unknown> = { ...cur, id: 1, updated_at: nowIso() };

  const stringFields = ["broadcast_mode", "overlay_theme", "ground_mode"];
  for (const f of stringFields) {
    if (typeof payload[f] === "string" && payload[f]) next[f] = payload[f];
  }
  const boolFields = [
    "show_player_card",
    "show_incoming_player_card",
    "show_team_strip",
    "show_recent_bids",
    "show_timer",
    "show_round_banner",
    "show_sponsor",
  ];
  for (const f of boolFields) {
    if (typeof payload[f] === "boolean") next[f] = payload[f];
  }
  if ("sponsor_name" in payload) next.sponsor_name = strOrNull(payload.sponsor_name);
  if ("sponsor_tagline" in payload) next.sponsor_tagline = strOrNull(payload.sponsor_tagline);
  if ("sponsor_logo_url" in payload) next.sponsor_logo_url = strOrNull(payload.sponsor_logo_url);
  if ("ticker_text" in payload) next.ticker_text = String(payload.ticker_text ?? "");
  if ("standby_title" in payload) next.standby_title = String(payload.standby_title ?? "");
  if ("ai_window_spec" in payload) next.ai_window_spec = payload.ai_window_spec ?? null;
  if ("ai_saved_windows" in payload) {
    next.ai_saved_windows = Array.isArray(payload.ai_saved_windows)
      ? payload.ai_saved_windows
      : [];
  }
  if (payload.ground_width !== undefined) {
    const w = Number(payload.ground_width);
    if (Number.isFinite(w)) next.ground_width = Math.max(320, Math.min(3840, Math.trunc(w)));
  }
  if (payload.ground_height !== undefined) {
    const h = Number(payload.ground_height);
    if (Number.isFinite(h)) next.ground_height = Math.max(240, Math.min(2160, Math.trunc(h)));
  }
  if ("featured_player_id" in payload) {
    const fp = strOrNull(payload.featured_player_id);
    next.featured_player_id = fp;
    next.featured_player_at = fp ? nowIso() : null;
  }
  if ("featured_player_role" in payload) {
    next.featured_player_role = strOrNull(payload.featured_player_role);
  }

  await writeRow("broadcast_settings", "1", next);
  return { authorized: true, success: true, settings: next };
}

export async function getGroundDisplaySettings() {
  const cfg = await readSingleton<Record<string, unknown>>("broadcast_settings");
  return {
    ground_width: cfg?.ground_width ?? 800,
    ground_height: cfg?.ground_height ?? 600,
    ground_mode: cfg?.ground_mode ?? "stadium_scorecard",
    broadcast_mode: cfg?.broadcast_mode ?? "live_scoring",
    show_sponsor: Boolean(cfg?.show_sponsor),
    sponsor_name: cfg?.sponsor_name ?? null,
    sponsor_tagline: cfg?.sponsor_tagline ?? null,
    sponsor_logo_url: cfg?.sponsor_logo_url ?? null,
    ticker_text: cfg?.ticker_text ?? null,
  };
}

export async function getTclRuleConfig() {
  const row = await readSingleton<Record<string, unknown>>("tcl_rule_config");
  return row?.config ?? null;
}

export async function updateTclRuleConfig(args: RpcArgs) {
  if (!(await isValidScorerSession(strOrNull(args.p_token)))) {
    return { error: "Scoring Admin authentication required" };
  }
  const row = await readSingleton<Record<string, unknown>>("tcl_rule_config");
  const cur = (row?.config as Record<string, unknown>) ?? {};
  const incoming = (args.p_config as Record<string, unknown>) ?? {};
  const next = { ...cur, ...incoming, lbw_enabled: false };
  await writeRow("tcl_rule_config", "1", { id: 1, config: next, updated_at: nowIso() });
  return { success: true, config: next };
}

// =========================================================================
// Camera Studio & OBS Multi-Cam
// =========================================================================

export async function getCameraStudioState(args: RpcArgs) {
  if (!(await isValidAdminSession(strOrNull(args.p_admin_token)))) {
    return { error: "Unauthorized: Admin authentication required" };
  }
  const [slotsRaw, cfg, sessions] = await Promise.all([
    readCollection<Record<string, unknown>>("camera_slots"),
    readSingleton<Record<string, unknown>>("camera_broadcast_config"),
    readCollection<Record<string, unknown>>("camera_sessions"),
  ]);
  await markStaleSlotsOfflineIfNeeded(slotsRaw);
  const slotsSorted = [...slotsRaw].sort(
    (a, b) => Number(a.slot_number ?? 0) - Number(b.slot_number ?? 0)
  );
  const slots = slotsSorted.map((s) => {
    const activeSessions = sessions
      .filter(
        (cs) =>
          Number(cs.slot_number) === Number(s.slot_number) &&
          cs.revoked !== true &&
          isFutureIso(cs.expires_at)
      )
      .sort((a, b) => String(b.created_at ?? "").localeCompare(String(a.created_at ?? "")));
    const latest = activeSessions[0];
    return {
      slot_number: s.slot_number,
      camera_name: s.camera_name,
      enabled: s.enabled,
      is_connected: s.is_connected,
      device_label: s.device_label ?? null,
      facing_mode: s.facing_mode,
      resolution: s.resolution,
      fps: s.fps,
      zoom_level: s.zoom_level ?? 1,
      max_zoom: s.max_zoom ?? 8,
      hardware_max_zoom: s.hardware_max_zoom ?? 8,
      night_boost: Boolean(s.night_boost),
      torch_enabled: Boolean(s.torch_enabled),
      network_quality: s.network_quality ?? "offline",
      bitrate_kbps: s.bitrate_kbps ?? null,
      packet_loss: s.packet_loss ?? null,
      rtt_ms: s.rtt_ms ?? null,
      audio_muted: Boolean(s.audio_muted),
      active_session_id: s.active_session_id ?? null,
      signal_key: s.signal_key ?? null,
      last_heartbeat_at: s.last_heartbeat_at ?? null,
      has_active_token: activeSessions.length > 0,
      token_hint: latest?.token_hint ?? null,
      token_expires_at: latest?.expires_at ?? null,
    };
  });

  return {
    authorized: true,
    slots,
    config: {
      main_slot: cfg?.main_slot ?? 1,
      secondary_slot: cfg?.secondary_slot ?? 2,
      third_slot: cfg?.third_slot ?? 3,
      fourth_slot: cfg?.fourth_slot ?? 4,
      fifth_slot: cfg?.fifth_slot ?? 5,
      active_layout: cfg?.active_layout ?? "cam1_full",
      primary_mic_slot: cfg?.primary_mic_slot ?? null,
      obs_output_enabled: Boolean(cfg?.obs_output_enabled),
      has_obs_token: Boolean(cfg?.obs_token_hash),
      obs_token_hint: cfg?.obs_token_hint ?? null,
      ice_servers_json: cfg?.ice_servers_json ?? null,
    },
  };
}

export async function getLiveCameraControlState(args: RpcArgs) {
  const token = strOrNull(args.p_session_token);
  const ok =
    (await isValidBroadcastSession(token)) || (await isValidAdminSession(token));
  if (!ok) {
    return { authorized: false, error: "Broadcast or Admin authentication required" };
  }
  const [slotsRaw, cfg] = await Promise.all([
    readCollection<Record<string, unknown>>("camera_slots"),
    readSingleton<Record<string, unknown>>("camera_broadcast_config"),
  ]);
  await markStaleSlotsOfflineIfNeeded(slotsRaw);
  const slots = [...slotsRaw]
    .sort((a, b) => Number(a.slot_number ?? 0) - Number(b.slot_number ?? 0))
    .map((s) => ({
      slot_number: s.slot_number,
      camera_name: s.camera_name,
      enabled: s.enabled,
      is_connected: s.is_connected,
      device_label: s.device_label ?? null,
      facing_mode: s.facing_mode,
      resolution: s.resolution,
      fps: s.fps,
      zoom_level: s.zoom_level ?? 1,
      max_zoom: s.max_zoom ?? 8,
      hardware_max_zoom: s.hardware_max_zoom ?? 8,
      night_boost: Boolean(s.night_boost),
      torch_enabled: Boolean(s.torch_enabled),
      network_quality: s.network_quality ?? "offline",
      bitrate_kbps: s.bitrate_kbps ?? null,
      audio_muted: Boolean(s.audio_muted),
      active_session_id: s.active_session_id ?? null,
      signal_key: s.signal_key ?? null,
    }));

  return {
    authorized: true,
    slots,
    config: {
      main_slot: cfg?.main_slot ?? 1,
      secondary_slot: cfg?.secondary_slot ?? 2,
      third_slot: cfg?.third_slot ?? 3,
      fourth_slot: cfg?.fourth_slot ?? 4,
      fifth_slot: cfg?.fifth_slot ?? 5,
      active_layout: cfg?.active_layout ?? "cam1_full",
      primary_mic_slot: cfg?.primary_mic_slot ?? null,
      obs_output_enabled: Boolean(cfg?.obs_output_enabled),
      has_obs_token: Boolean(cfg?.obs_token_hash),
      obs_token_hint: cfg?.obs_token_hint ?? null,
      ice_servers_json: cfg?.ice_servers_json ?? null,
    },
  };
}

function projectObsSlot(s: Record<string, unknown>) {
  return {
    slot_number: s.slot_number,
    camera_name: s.camera_name,
    enabled: s.enabled,
    is_connected: s.is_connected,
    resolution: s.resolution,
    fps: s.fps,
    zoom_level: s.zoom_level ?? 1,
    max_zoom: s.max_zoom ?? 8,
    hardware_max_zoom: s.hardware_max_zoom ?? 8,
    night_boost: Boolean(s.night_boost),
    torch_enabled: Boolean(s.torch_enabled),
    network_quality: s.network_quality ?? "offline",
    audio_muted: Boolean(s.audio_muted),
    active_session_id: s.active_session_id ?? null,
    signal_key: s.signal_key ?? null,
  };
}

export async function getObsCameraOutputState(args: RpcArgs) {
  const cfg = await readSingleton<Record<string, unknown>>("camera_broadcast_config");
  if (!cfg?.obs_output_enabled || !cfg?.obs_token_hash) {
    return { authorized: false, error: "OBS Camera Output is disabled or revoked" };
  }
  const token = strOrNull(args.p_obs_token);
  if (!token) {
    return { authorized: false, error: "Missing OBS Camera Output token" };
  }
  if (sha256Hex(token) !== cfg.obs_token_hash) {
    return { authorized: false, error: "Invalid or revoked OBS Camera Output token" };
  }
  const slotsRaw = await readCollection<Record<string, unknown>>("camera_slots");
  await markStaleSlotsOfflineIfNeeded(slotsRaw);
  const slots = [...slotsRaw]
    .sort((a, b) => Number(a.slot_number ?? 0) - Number(b.slot_number ?? 0))
    .map(projectObsSlot);

  return {
    authorized: true,
    slots,
    config: {
      main_slot: cfg.main_slot ?? 1,
      secondary_slot: cfg.secondary_slot ?? 2,
      third_slot: cfg.third_slot ?? 3,
      fourth_slot: cfg.fourth_slot ?? 4,
      fifth_slot: cfg.fifth_slot ?? 5,
      active_layout: cfg.active_layout ?? "cam1_full",
      primary_mic_slot: cfg.primary_mic_slot ?? null,
      ice_servers_json: cfg.ice_servers_json ?? null,
    },
  };
}

export async function getObsFinalOutputState(args: RpcArgs) {
  const token = strOrNull(args.p_obs_token);
  if (!token) {
    return { authorized: false, error: "Missing OBS Final Output access token" };
  }
  const hash = sha256Hex(token);
  const [bSec, camCfg, bCfg, slotsRaw] = await Promise.all([
    readSingleton<Record<string, unknown>>("broadcast_security"),
    readSingleton<Record<string, unknown>>("camera_broadcast_config"),
    readSingleton<Record<string, unknown>>("broadcast_settings"),
    readCollection<Record<string, unknown>>("camera_slots"),
  ]);

  const authorized =
    (Boolean(camCfg?.obs_output_enabled) && camCfg?.obs_token_hash === hash) ||
    (Boolean(bSec?.obs_access_enabled) && bSec?.obs_token_hash === hash);

  if (!authorized) {
    return { authorized: false, error: "Invalid, disabled, or revoked OBS Final Output token" };
  }

  await markStaleSlotsOfflineIfNeeded(slotsRaw);
  const camera_slots = [...slotsRaw]
    .sort((a, b) => Number(a.slot_number ?? 0) - Number(b.slot_number ?? 0))
    .map(projectObsSlot);

  return {
    authorized: true,
    broadcast_settings: bCfg ?? {},
    camera_slots,
    camera_config: {
      main_slot: camCfg?.main_slot ?? 1,
      secondary_slot: camCfg?.secondary_slot ?? 2,
      third_slot: camCfg?.third_slot ?? 3,
      fourth_slot: camCfg?.fourth_slot ?? 4,
      fifth_slot: camCfg?.fifth_slot ?? 5,
      active_layout: camCfg?.active_layout ?? "cam1_full",
      primary_mic_slot: camCfg?.primary_mic_slot ?? null,
      ice_servers_json: camCfg?.ice_servers_json ?? null,
    },
  };
}

export async function issueCameraQrToken(args: RpcArgs) {
  if (!(await isValidAdminSession(strOrNull(args.p_admin_token)))) {
    return { error: "Unauthorized: Admin authentication required" };
  }
  const slotNumber = Number(args.p_slot_number);
  if (![1, 2, 3, 4, 5, 6].includes(slotNumber)) {
    return { error: "Invalid device slot (must be 1-6)" };
  }
  const ttlHours = Math.max(1, Math.min(72, Number(args.p_ttl_hours ?? 12) || 12));

  const sessions = await readCollection<Record<string, unknown>>("camera_sessions");
  await Promise.all(
    sessions
      .filter((cs) => Number(cs.slot_number) === slotNumber && cs.revoked !== true)
      .map((cs) => patchRow("camera_sessions", String(cs.id), { revoked: true }))
  );

  const rawToken = randomTokenHex(24);
  const hint = rawToken.slice(-4);
  const signalKey = randomTokenHex(16);
  const expiresAt = addHoursIso(ttlHours);
  const sessId = crypto.randomUUID();

  await writeRow("camera_sessions", sessId, {
    id: sessId,
    slot_number: slotNumber,
    token_hash: sha256Hex(rawToken),
    token_hint: hint,
    revoked: false,
    claimed_device_id: null,
    expires_at: expiresAt,
    last_seen_at: null,
    created_at: nowIso(),
  });

  await patchRow("camera_slots", String(slotNumber), {
    is_connected: false,
    active_session_id: sessId,
    claimed_device_id: null,
    signal_key: signalKey,
    network_quality: "offline",
    updated_at: nowIso(),
  });

  return {
    success: true,
    slot_number: slotNumber,
    token: rawToken,
    hint,
    expires_at: expiresAt,
  };
}

export async function revokeCameraSlotSession(args: RpcArgs) {
  if (!(await isValidAdminSession(strOrNull(args.p_admin_token)))) {
    return { error: "Unauthorized: Admin authentication required" };
  }
  const slotNumber = Number(args.p_slot_number);
  if (![1, 2, 3, 4, 5, 6].includes(slotNumber)) {
    return { error: "Invalid device slot" };
  }
  const sessions = await readCollection<Record<string, unknown>>("camera_sessions");
  await Promise.all(
    sessions
      .filter((cs) => Number(cs.slot_number) === slotNumber && cs.revoked !== true)
      .map((cs) => patchRow("camera_sessions", String(cs.id), { revoked: true }))
  );
  await patchRow("camera_slots", String(slotNumber), {
    is_connected: false,
    active_session_id: null,
    claimed_device_id: null,
    signal_key: null,
    network_quality: "offline",
    bitrate_kbps: null,
    rtt_ms: null,
    packet_loss: null,
    updated_at: nowIso(),
  });
  return { success: true, slot_number: slotNumber };
}

export async function validateCameraConnectToken(args: RpcArgs) {
  const token = strOrNull(args.p_token);
  if (!token) {
    return { valid: false, error: "Missing camera connection token" };
  }
  const hash = sha256Hex(token);
  const sessions = await readCollection<Record<string, unknown>>("camera_sessions");
  const sess = sessions.find((s) => s.token_hash === hash);
  if (!sess || sess.revoked) {
    return { valid: false, error: "This camera link has been revoked or does not exist" };
  }
  if (!isFutureIso(sess.expires_at)) {
    return { valid: false, error: "This camera connection link has expired" };
  }
  const [slot, cfg] = await Promise.all([
    readRow<Record<string, unknown>>("camera_slots", String(sess.slot_number)),
    readSingleton<Record<string, unknown>>("camera_broadcast_config"),
  ]);
  if (!slot) {
    return { valid: false, error: "Camera slot not found" };
  }
  if (slot.active_session_id && slot.active_session_id !== sess.id) {
    return { valid: false, error: "This camera slot has been reassigned to a newer session" };
  }
  const devId = strOrNull(args.p_device_id) ?? "";
  const hbMs = slot.last_heartbeat_at ? Date.parse(String(slot.last_heartbeat_at)) : 0;
  if (
    slot.is_connected &&
    hbMs > Date.now() - 15_000 &&
    sess.claimed_device_id &&
    devId &&
    sess.claimed_device_id !== devId
  ) {
    const padded = String(slot.slot_number).padStart(2, "0");
    return { valid: false, error: `Camera ${padded} is currently active on another phone` };
  }

  return {
    valid: true,
    slot_number: slot.slot_number,
    camera_name: slot.camera_name,
    enabled: slot.enabled,
    resolution: slot.resolution,
    fps: slot.fps,
    zoom_level: slot.zoom_level ?? 1,
    max_zoom: slot.max_zoom ?? 8,
    night_boost: Boolean(slot.night_boost),
    torch_enabled: Boolean(slot.torch_enabled),
    audio_muted: Boolean(slot.audio_muted),
    session_id: sess.id,
    signal_key: slot.signal_key,
    ice_servers_json: cfg?.ice_servers_json ?? null,
  };
}

export async function claimCameraSlot(args: RpcArgs) {
  const token = strOrNull(args.p_token);
  const devId = strOrNull(args.p_device_id);
  if (!token || !devId) {
    return { success: false, error: "Missing token or device ID" };
  }
  const hash = sha256Hex(token);
  const sessions = await readCollection<Record<string, unknown>>("camera_sessions");
  const sess = sessions.find((s) => s.token_hash === hash);
  if (!sess || sess.revoked || !isFutureIso(sess.expires_at)) {
    return { success: false, error: "Device session is invalid, expired, or revoked" };
  }
  const slot = await readRow<Record<string, unknown>>("camera_slots", String(sess.slot_number));
  if (!slot) return { success: false, error: "Camera slot not found" };

  const hbMs = slot.last_heartbeat_at ? Date.parse(String(slot.last_heartbeat_at)) : 0;
  if (
    slot.is_connected &&
    hbMs > Date.now() - 15_000 &&
    slot.claimed_device_id &&
    slot.claimed_device_id !== devId
  ) {
    return { success: false, error: "Slot is currently occupied by another active device" };
  }

  const ts = nowIso();
  const facing = ["user", "environment"].includes(String(args.p_facing_mode))
    ? String(args.p_facing_mode)
    : String(slot.facing_mode ?? "environment");
  const res = ["360p", "480p", "720p", "1080p", "max"].includes(String(args.p_resolution))
    ? String(args.p_resolution)
    : String(slot.resolution ?? "1080p");
  const fpsVal = Number(args.p_fps);
  const fps = [24, 30, 60].includes(fpsVal) ? fpsVal : Number(slot.fps ?? 30);

  await Promise.all([
    patchRow("camera_sessions", String(sess.id), {
      claimed_device_id: devId,
      last_seen_at: ts,
    }),
    patchRow("camera_slots", String(sess.slot_number), {
      is_connected: true,
      active_session_id: sess.id,
      claimed_device_id: devId,
      device_label: strOrNull(args.p_device_label) ?? slot.device_label ?? "Connected Device",
      facing_mode: facing,
      resolution: res,
      fps,
      network_quality: "good",
      last_heartbeat_at: ts,
      updated_at: ts,
    }),
  ]);

  return {
    success: true,
    slot_number: sess.slot_number,
    session_id: sess.id,
    signal_key: slot.signal_key,
  };
}

export async function heartbeatCameraSlot(args: RpcArgs) {
  const token = strOrNull(args.p_token) ?? "";
  const devId = strOrNull(args.p_device_id);
  const stats = (args.p_stats as Record<string, unknown>) ?? {};
  const hash = sha256Hex(token);
  const sessions = await readCollection<Record<string, unknown>>("camera_sessions");
  const sess = sessions.find((s) => s.token_hash === hash);
  if (!sess || sess.revoked || !isFutureIso(sess.expires_at)) {
    return { active: false, error: "Session revoked or expired" };
  }
  const slot = await readRow<Record<string, unknown>>("camera_slots", String(sess.slot_number));
  if (!slot || slot.active_session_id !== sess.id || slot.claimed_device_id !== devId) {
    return { active: false, error: "Disconnected by administrator" };
  }
  const ts = nowIso();
  const patch: Record<string, unknown> = {
    is_connected: true,
    last_heartbeat_at: ts,
    updated_at: ts,
  };
  if (["user", "environment"].includes(String(stats.facing_mode))) {
    patch.facing_mode = stats.facing_mode;
  }
  if (["360p", "480p", "720p", "1080p", "max"].includes(String(stats.resolution))) {
    patch.resolution = stats.resolution;
  }
  if ([24, 30, 60].includes(Number(stats.fps))) {
    patch.fps = Number(stats.fps);
  }
  if ("max_zoom" in stats) patch.max_zoom = clampZoom(stats.max_zoom, 50);
  if ("hardware_max_zoom" in stats) {
    patch.hardware_max_zoom = clampZoom(stats.hardware_max_zoom, 50);
  }
  if (stats.user_zoom_changed === true && "zoom_level" in stats) {
    patch.zoom_level = clampZoom(stats.zoom_level, 50);
  }
  if (stats.user_night_changed === true && "night_boost" in stats) {
    patch.night_boost = Boolean(stats.night_boost);
  }
  if (stats.user_torch_changed === true && "torch_enabled" in stats) {
    patch.torch_enabled = Boolean(stats.torch_enabled);
  }
  if (strOrNull(stats.network_quality)) {
    patch.network_quality = strOrNull(stats.network_quality);
  }
  if (stats.bitrate_kbps !== undefined && stats.bitrate_kbps !== null) {
    patch.bitrate_kbps = Math.trunc(Number(stats.bitrate_kbps));
  }
  if (stats.packet_loss !== undefined && stats.packet_loss !== null) {
    patch.packet_loss = Number(stats.packet_loss);
  }
  if (stats.rtt_ms !== undefined && stats.rtt_ms !== null) {
    patch.rtt_ms = Math.trunc(Number(stats.rtt_ms));
  }

  await Promise.all([
    patchRow("camera_sessions", String(sess.id), { last_seen_at: ts }),
    patchRow("camera_slots", String(sess.slot_number), patch),
  ]);

  const merged = { ...slot, ...patch };
  return {
    active: true,
    enabled: merged.enabled,
    audio_muted: merged.audio_muted,
    target_resolution: merged.resolution,
    target_fps: merged.fps,
    target_zoom: merged.zoom_level,
    target_night_boost: merged.night_boost,
    target_torch_enabled: merged.torch_enabled,
  };
}

export async function releaseCameraSlot(args: RpcArgs) {
  const token = strOrNull(args.p_token) ?? "";
  const devId = strOrNull(args.p_device_id);
  const hash = sha256Hex(token);
  const sessions = await readCollection<Record<string, unknown>>("camera_sessions");
  const sess = sessions.find((s) => s.token_hash === hash);
  if (!sess) return { success: true };

  const slot = await readRow<Record<string, unknown>>("camera_slots", String(sess.slot_number));
  if (slot && slot.active_session_id === sess.id && slot.claimed_device_id === devId) {
    await patchRow("camera_slots", String(sess.slot_number), {
      is_connected: false,
      network_quality: "offline",
      bitrate_kbps: null,
      rtt_ms: null,
      packet_loss: null,
      updated_at: nowIso(),
    });
  }
  return { success: true };
}

export async function updateCameraSlotSettings(args: RpcArgs) {
  if (!(await isValidAdminSession(strOrNull(args.p_admin_token)))) {
    return { error: "Unauthorized: Admin authentication required" };
  }
  const slotNumber = Number(args.p_slot_number);
  if (![1, 2, 3, 4, 5, 6].includes(slotNumber)) {
    return { error: "Invalid device slot" };
  }
  const payload = (args.p_payload as Record<string, unknown>) ?? {};
  const slot = (await readRow<Record<string, unknown>>("camera_slots", String(slotNumber))) ?? {};
  const maxZ = Number(slot.max_zoom ?? 8);
  const patch: Record<string, unknown> = { updated_at: nowIso() };
  if ("camera_name" in payload && strOrNull(payload.camera_name)) {
    patch.camera_name = strOrNull(payload.camera_name);
  }
  if (typeof payload.enabled === "boolean") patch.enabled = payload.enabled;
  if (["360p", "480p", "720p", "1080p", "max"].includes(String(payload.resolution))) {
    patch.resolution = payload.resolution;
  }
  if ([24, 30, 60].includes(Number(payload.fps))) patch.fps = Number(payload.fps);
  if (typeof payload.audio_muted === "boolean") patch.audio_muted = payload.audio_muted;
  if ("zoom_level" in payload) patch.zoom_level = clampZoom(payload.zoom_level, maxZ);
  if (typeof payload.night_boost === "boolean") patch.night_boost = payload.night_boost;
  if (typeof payload.torch_enabled === "boolean") patch.torch_enabled = payload.torch_enabled;

  await patchRow("camera_slots", String(slotNumber), patch);
  return { success: true };
}

export async function updateCameraAssignments(args: RpcArgs) {
  if (!(await isValidAdminSession(strOrNull(args.p_admin_token)))) {
    return { error: "Unauthorized: Admin authentication required" };
  }
  const main = Number(args.p_main_slot);
  const secondary = Number(args.p_secondary_slot);
  const third = Number(args.p_third_slot);
  const fourth = Number(args.p_fourth_slot ?? 4);
  const fifth = Number(args.p_fifth_slot ?? 5);
  const valid = [1, 2, 3, 4, 5];
  if (
    !valid.includes(main) ||
    !valid.includes(secondary) ||
    !valid.includes(third) ||
    !valid.includes(fourth) ||
    !valid.includes(fifth)
  ) {
    return { error: "Camera slots must be between 1 and 5" };
  }
  await patchRow("camera_broadcast_config", "1", {
    main_slot: main,
    secondary_slot: secondary,
    third_slot: third,
    fourth_slot: fourth,
    fifth_slot: fifth,
    updated_at: nowIso(),
  });
  return { success: true };
}

export async function updateCameraIceConfig(args: RpcArgs) {
  if (!(await isValidAdminSession(strOrNull(args.p_admin_token)))) {
    return { error: "Unauthorized: Admin authentication required" };
  }
  await patchRow("camera_broadcast_config", "1", {
    ice_servers_json: args.p_ice_servers_json ?? null,
    updated_at: nowIso(),
  });
  return { success: true };
}

export async function regenerateObsCameraToken(args: RpcArgs) {
  if (!(await isValidAdminSession(strOrNull(args.p_admin_token)))) {
    return { error: "Unauthorized: Admin authentication required" };
  }
  const raw = randomTokenHex(24);
  const hint = raw.slice(-4);
  await patchRow("camera_broadcast_config", "1", {
    obs_token_hash: sha256Hex(raw),
    obs_token_hint: hint,
    obs_output_enabled: true,
    updated_at: nowIso(),
  });
  return { success: true, token: raw, hint };
}

export async function revokeObsCameraToken(args: RpcArgs) {
  if (!(await isValidAdminSession(strOrNull(args.p_admin_token)))) {
    return { error: "Unauthorized: Admin authentication required" };
  }
  await patchRow("camera_broadcast_config", "1", {
    obs_token_hash: null,
    obs_token_hint: null,
    obs_output_enabled: false,
    updated_at: nowIso(),
  });
  return { success: true };
}

export async function updateLiveCameraControl(args: RpcArgs) {
  const token = strOrNull(args.p_session_token);
  const ok =
    (await isValidBroadcastSession(token)) || (await isValidAdminSession(token));
  if (!ok) {
    return { authorized: false, error: "Broadcast or Admin authentication required" };
  }
  const payload = (args.p_payload as Record<string, unknown>) ?? {};
  const ts = nowIso();
  const cfgPatch: Record<string, unknown> = { updated_at: ts };

  for (const key of [
    "main_slot",
    "secondary_slot",
    "third_slot",
    "fourth_slot",
    "fifth_slot",
  ]) {
    if ([1, 2, 3, 4, 5].includes(Number(payload[key]))) {
      cfgPatch[key] = Number(payload[key]);
    }
  }
  if ("active_layout" in payload && strOrNull(payload.active_layout)) {
    cfgPatch.active_layout = strOrNull(payload.active_layout);
  }
  await patchRow("camera_broadcast_config", "1", cfgPatch);

  if ("primary_mic_slot" in payload) {
    const rawMic = payload.primary_mic_slot;
    if (rawMic === null || rawMic === "") {
      await patchRow("camera_broadcast_config", "1", { primary_mic_slot: null, updated_at: ts });
      await Promise.all(
        [1, 2, 3, 4, 5, 6].map((sn) =>
          patchRow("camera_slots", String(sn), { audio_muted: true, updated_at: ts })
        )
      );
    } else {
      const micSlot = Number(rawMic);
      if ([1, 2, 3, 4, 5, 6].includes(micSlot)) {
        await patchRow("camera_broadcast_config", "1", { primary_mic_slot: micSlot, updated_at: ts });
        await Promise.all(
          [1, 2, 3, 4, 5, 6].map((sn) =>
            patchRow("camera_slots", String(sn), {
              audio_muted: sn !== micSlot,
              updated_at: ts,
            })
          )
        );
      }
    }
  }

  if ("mute_slot" in payload && "audio_muted" in payload) {
    const muteSlot = Number(payload.mute_slot);
    const muted = Boolean(payload.audio_muted);
    if ([1, 2, 3, 4, 5, 6].includes(muteSlot)) {
      await patchRow("camera_slots", String(muteSlot), { audio_muted: muted, updated_at: ts });
      if (muted) {
        const cfg = await readSingleton<Record<string, unknown>>("camera_broadcast_config");
        if (Number(cfg?.primary_mic_slot) === muteSlot) {
          await patchRow("camera_broadcast_config", "1", { primary_mic_slot: null, updated_at: ts });
        }
      }
    }
  }

  if ("control_slot" in payload) {
    const targetSlot = Number(payload.control_slot);
    if ([1, 2, 3, 4, 5, 6].includes(targetSlot)) {
      const slot = (await readRow<Record<string, unknown>>("camera_slots", String(targetSlot))) ?? {};
      const maxZ = Number(slot.max_zoom ?? 8);
      const slotPatch: Record<string, unknown> = { updated_at: ts };
      if ("zoom_level" in payload) slotPatch.zoom_level = clampZoom(payload.zoom_level, maxZ);
      if (typeof payload.night_boost === "boolean") slotPatch.night_boost = payload.night_boost;
      if (typeof payload.torch_enabled === "boolean") slotPatch.torch_enabled = payload.torch_enabled;
      if (["360p", "480p", "720p", "1080p", "max"].includes(String(payload.resolution))) {
        slotPatch.resolution = payload.resolution;
      }
      if ([24, 30, 60].includes(Number(payload.fps))) slotPatch.fps = Number(payload.fps);
      await patchRow("camera_slots", String(targetSlot), slotPatch);
    }
  }

  return { authorized: true, success: true };
}

export async function updateScorerPasscode(args: RpcArgs) {
  if (!(await isValidScorerSession(strOrNull(args.p_token)))) {
    return { error: "Scoring Admin authentication required" };
  }
  const newPass = strOrNull(args.p_new_passcode);
  if (!newPass || newPass.length < 4) {
    return { error: "Passcode must be at least 4 characters" };
  }
  await setAppConfigValue("scorer_passcode", newPass);
  return { success: true };
}
