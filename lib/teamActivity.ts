import { supabase } from "@/lib/supabase";

export const TEAM_ACTIVITY_KEY_PREFIX = "team_portal_activity:";

export interface TeamActivityEntry {
  timestamp: string;
  action: string;
  detail?: string;
}

export interface TeamActivityRecord {
  teamId: string;
  teamName: string;
  online: boolean;
  lastSeenAt: string;
  sessionStartedAt: string;
  currentTab: string;
  currentView: string;
  deviceLabel: string;
  recentActions: TeamActivityEntry[];
}

export function detectDeviceSummary(): string {
  if (typeof navigator === "undefined") return "Browser";
  const ua = navigator.userAgent || "";
  const os = /Android/i.test(ua)
    ? "Android"
    : /iPhone|iPad|iPod/i.test(ua)
      ? "iOS"
      : /Windows/i.test(ua)
        ? "Windows"
        : /Mac OS X/i.test(ua)
          ? "macOS"
          : /Linux/i.test(ua)
            ? "Linux"
            : "Device";

  const browser = /Edg\//i.test(ua)
    ? "Edge"
    : /Chrome\//i.test(ua) && !/Edg\//i.test(ua)
      ? "Chrome"
      : /Safari\//i.test(ua) && !/Chrome\//i.test(ua)
        ? "Safari"
        : /Firefox\//i.test(ua)
          ? "Firefox"
          : "Web";

  return `${os} · ${browser}`;
}

export async function upsertTeamActivityRecord(params: {
  teamId: string;
  teamName: string;
  currentTab: string;
  currentView: string;
  action?: string;
  detail?: string;
  online?: boolean;
  deviceLabel?: string;
  resetSession?: boolean;
}): Promise<void> {
  const key = `${TEAM_ACTIVITY_KEY_PREFIX}${params.teamId}`;
  const now = new Date().toISOString();

  let prev: TeamActivityRecord | null = null;
  const { data: existingRow } = await supabase
    .from("app_config")
    .select("value")
    .eq("key", key)
    .maybeSingle();

  if (existingRow?.value) {
    try {
      prev = JSON.parse(existingRow.value) as TeamActivityRecord;
    } catch {
      prev = null;
    }
  }

  const nextEntries: TeamActivityEntry[] = [...(prev?.recentActions ?? [])];
  if (params.action) {
    const last = nextEntries[0];
    const isDuplicateInstant =
      last &&
      last.action === params.action &&
      (last.detail ?? "") === (params.detail ?? "") &&
      Date.now() - new Date(last.timestamp).getTime() < 5000;

    if (!isDuplicateInstant) {
      nextEntries.unshift({
        timestamp: now,
        action: params.action,
        ...(params.detail ? { detail: params.detail } : {}),
      });
    }
  }

  const nextRecord: TeamActivityRecord = {
    teamId: params.teamId,
    teamName: params.teamName,
    online: params.online ?? true,
    lastSeenAt: now,
    sessionStartedAt:
      params.resetSession || !prev?.sessionStartedAt ? now : prev.sessionStartedAt,
    currentTab: params.currentTab,
    currentView: params.currentView,
    deviceLabel: params.deviceLabel || prev?.deviceLabel || detectDeviceSummary(),
    recentActions: nextEntries.slice(0, 25),
  };

  await supabase
    .from("app_config")
    .upsert({ key, value: JSON.stringify(nextRecord) }, { onConflict: "key" });
}

export function sendTeamOfflineBeacon(params: {
  teamId: string;
  teamName: string;
  currentTab: string;
  currentView: string;
}): void {
  if (typeof navigator === "undefined" || !navigator.sendBeacon) return;
  try {
    const blob = new Blob(
      [
        JSON.stringify({
          teamId: params.teamId,
          teamName: params.teamName,
          currentTab: params.currentTab,
          currentView: params.currentView,
          action: "Left Team Portal",
          online: false,
          deviceLabel: detectDeviceSummary(),
        }),
      ],
      { type: "application/json" }
    );
    navigator.sendBeacon("/api/team-activity", blob);
  } catch {
    // Ignore beacon failure on unload
  }
}

export async function fetchAllTeamActivities(): Promise<TeamActivityRecord[]> {
  const { data, error } = await supabase
    .from("app_config")
    .select("key, value")
    .like("key", `${TEAM_ACTIVITY_KEY_PREFIX}%`);

  if (error || !data) return [];

  const rows: TeamActivityRecord[] = [];
  for (const row of data) {
    if (!row.value) continue;
    try {
      const parsed = JSON.parse(row.value) as TeamActivityRecord;
      if (parsed && parsed.teamId) {
        rows.push(parsed);
      }
    } catch {
      // Ignore malformed rows
    }
  }

  return rows.sort(
    (a, b) => new Date(b.lastSeenAt).getTime() - new Date(a.lastSeenAt).getTime()
  );
}
