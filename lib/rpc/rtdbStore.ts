import crypto from "crypto";
import { getAdminDb } from "@/lib/firebaseAdmin";
import {
  KEYED_TABLES,
  SINGLETON_TABLES,
  encodeRtdbKey,
  normalizeSnapshotRows,
} from "@/lib/firebaseRtdbHelper";

export function sha256Hex(input: string): string {
  return crypto.createHash("sha256").update(input).digest("hex");
}

export function randomTokenHex(bytes = 24): string {
  return crypto.randomBytes(bytes).toString("hex");
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function addHoursIso(hours: number): string {
  return new Date(Date.now() + hours * 3600_000).toISOString();
}

export function addSecondsIso(seconds: number): string {
  return new Date(Date.now() + seconds * 1000).toISOString();
}

export function isFutureIso(ts: unknown): boolean {
  if (typeof ts !== "string" || !ts) return false;
  const ms = Date.parse(ts);
  return Number.isFinite(ms) && ms > Date.now();
}

export async function readCollection<T = Record<string, unknown>>(
  table: string
): Promise<T[]> {
  const snap = await getAdminDb().ref(table).get();
  if (!snap.exists()) return [];
  return normalizeSnapshotRows<T>(snap.val());
}

export async function readRow<T = Record<string, unknown>>(
  table: string,
  key: string | number
): Promise<T | null> {
  const safeKey = encodeRtdbKey(String(key));
  const snap = await getAdminDb().ref(`${table}/${safeKey}`).get();
  if (!snap.exists()) return null;
  return snap.val() as T;
}

export async function readSingleton<T = Record<string, unknown>>(
  table: string
): Promise<T | null> {
  return readRow<T>(table, "1");
}

export async function writeRow(
  table: string,
  key: string | number,
  data: Record<string, unknown>
): Promise<void> {
  const safeKey = encodeRtdbKey(String(key));
  await getAdminDb().ref(`${table}/${safeKey}`).set(data);
}

export async function patchRow(
  table: string,
  key: string | number,
  patch: Record<string, unknown>
): Promise<void> {
  const safeKey = encodeRtdbKey(String(key));
  await getAdminDb().ref(`${table}/${safeKey}`).update(patch);
}

export async function deleteRow(table: string, key: string | number): Promise<void> {
  const safeKey = encodeRtdbKey(String(key));
  await getAdminDb().ref(`${table}/${safeKey}`).remove();
}

export function keyForRow(table: string, row: Record<string, unknown>): string {
  if (SINGLETON_TABLES.has(table)) return "1";
  const kField = KEYED_TABLES[table] ?? "id";
  return encodeRtdbKey(String(row[kField]));
}

export async function getAppConfigValue(key: string): Promise<string | null> {
  const row = await readRow<{ key: string; value: string }>("app_config", key);
  return row?.value ?? null;
}

export async function setAppConfigValue(key: string, value: string): Promise<void> {
  await writeRow("app_config", key, { key, value });
}

export async function insertBroadcastSession(params: {
  tokenHash: string;
  scope: string;
  passwordVersion: number;
  ttlHours: number;
}): Promise<string> {
  const id = crypto.randomUUID();
  const row = {
    id,
    token_hash: params.tokenHash,
    scope: params.scope,
    password_version: params.passwordVersion,
    expires_at: addHoursIso(params.ttlHours),
    created_at: nowIso(),
  };
  await writeRow("broadcast_sessions", id, row);
  return id;
}

export async function isValidAdminSession(adminToken: string | null | undefined): Promise<boolean> {
  const token = (adminToken ?? "").trim();
  if (!token) return false;
  const hash = sha256Hex(token);
  const sessions = await readCollection<Record<string, unknown>>("broadcast_sessions");
  return sessions.some(
    (s) => s.token_hash === hash && s.scope === "admin" && isFutureIso(s.expires_at)
  );
}

export async function isValidScorerSession(tokenRaw: string | null | undefined): Promise<boolean> {
  const token = (tokenRaw ?? "").trim();
  if (!token) return false;
  const hash = sha256Hex(token);
  const sessions = await readCollection<Record<string, unknown>>("broadcast_sessions");
  return sessions.some(
    (s) =>
      s.token_hash === hash &&
      (s.scope === "admin" || s.scope === "scorer") &&
      isFutureIso(s.expires_at)
  );
}

export async function isValidBroadcastSession(
  sessionToken: string | null | undefined
): Promise<boolean> {
  const sec = await readSingleton<Record<string, unknown>>("broadcast_security");
  const protectionEnabled = sec?.password_protection_enabled !== false;
  if (!protectionEnabled) return true;

  const token = (sessionToken ?? "").trim();
  if (!token) return false;
  const hash = sha256Hex(token);
  const pwVer = Number(sec?.password_version ?? 1);
  const sessions = await readCollection<Record<string, unknown>>("broadcast_sessions");
  return sessions.some(
    (s) =>
      s.token_hash === hash &&
      s.scope === "broadcast" &&
      Number(s.password_version ?? 1) === pwVer &&
      isFutureIso(s.expires_at)
  );
}

export interface ResolvedPortalUser {
  user_id: string;
  username: string;
  display_name: string;
  role: string;
  team_id: string | null;
  team_name: string | null;
  permissions: Record<string, boolean>;
  is_authorized: boolean;
  is_active: boolean;
}

export async function resolvePortalSession(
  sessionToken: string | null | undefined
): Promise<ResolvedPortalUser | null> {
  const token = (sessionToken ?? "").trim();
  if (!token) return null;
  const hash = sha256Hex(token);

  const [sessions, users, teams] = await Promise.all([
    readCollection<Record<string, unknown>>("portal_sessions"),
    readCollection<Record<string, unknown>>("portal_users"),
    readCollection<Record<string, unknown>>("teams"),
  ]);

  const sess = sessions.find(
    (s) => s.token_hash === hash && s.revoked !== true && isFutureIso(s.expires_at)
  );
  if (!sess) return null;

  const user = users.find((u) => u.id === sess.user_id);
  if (!user || user.is_active === false) return null;
  if (user.role === "player" && !user.is_authorized) return null;
  if (
    ["team_owner", "captain", "coach"].includes(String(user.role)) &&
    !user.team_id
  ) {
    return null;
  }

  const team = user.team_id ? teams.find((t) => t.id === user.team_id) : null;

  return {
    user_id: String(user.id),
    username: String(user.username ?? ""),
    display_name: String(user.display_name ?? ""),
    role: String(user.role ?? ""),
    team_id: user.team_id ? String(user.team_id) : null,
    team_name: team?.name ? String(team.name) : null,
    permissions: (user.permissions as Record<string, boolean>) ?? {},
    is_authorized: Boolean(user.is_authorized),
    is_active: Boolean(user.is_active),
  };
}
