"use client";

import { useCallback, useEffect, useState } from "react";
import clsx from "clsx";
import { toast } from "sonner";
import {
  Activity,
  Check,
  Clock,
  Copy,
  Eye,
  EyeOff,
  ExternalLink,
  Link2,
  MonitorSmartphone,
  RefreshCw,
} from "lucide-react";
import { TeamLogo } from "@/components/AvatarMedia";
import { useRealtime } from "@/lib/useRealtime";
import {
  fetchAllTeamActivities,
  type TeamActivityRecord,
} from "@/lib/teamActivity";
import type { Team } from "@/types";

interface TeamActivityMonitorPanelProps {
  teams: Team[];
}

function formatRelativeAge(iso: string): string {
  const diffSec = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 10) return "just now";
  if (diffSec < 60) return `${diffSec}s ago`;
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  return `${hrs}h ago`;
}

function getPresenceState(record: TeamActivityRecord | undefined): "online" | "idle" | "offline" {
  if (!record || !record.online) return "offline";
  const ageSec = (Date.now() - new Date(record.lastSeenAt).getTime()) / 1000;
  if (ageSec <= 40) return "online";
  if (ageSec <= 300) return "idle";
  return "offline";
}

export default function TeamActivityMonitorPanel({ teams }: TeamActivityMonitorPanelProps) {
  const [activities, setActivities] = useState<TeamActivityRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [origin, setOrigin] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showPasscodes, setShowPasscodes] = useState(false);

  useEffect(() => {
    if (typeof window !== "undefined") {
      setOrigin(window.location.origin);
    }
  }, []);

  const loadActivities = useCallback(async () => {
    const rows = await fetchAllTeamActivities();
    setActivities(rows);
    setLoading(false);
  }, []);

  useEffect(() => {
    loadActivities();
    const interval = setInterval(loadActivities, 3000);
    return () => clearInterval(interval);
  }, [loadActivities]);

  useRealtime("app_config", loadActivities);

  const activityByTeam = new Map(activities.map((a) => [a.teamId, a]));

  const handleCopy = async (key: string, value: string, label: string) => {
    await navigator.clipboard.writeText(value);
    setCopiedId(key);
    toast.success(`${label} copied`);
    setTimeout(() => setCopiedId((prev) => (prev === key ? null : prev)), 2000);
  };

  const generalTeamUrl = origin ? `${origin}/team` : "/team";

  const onlineCount = teams.filter(
    (t) => getPresenceState(activityByTeam.get(t.id)) === "online"
  ).length;

  return (
    <div className="space-y-6">
      {/* Shared & Per-Team Dedicated Links */}
      <section className="bg-surface-card border border-border rounded-2xl p-5 sm:p-6 shadow-sm space-y-4">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <h2 className="font-display text-2xl tracking-wider text-gold flex items-center gap-2">
              <Link2 size={20} /> SPECIAL TEAM PORTAL LINKS (ZERO ADMIN ACCESS)
            </h2>
            <p className="text-xs text-txt-secondary mt-1 max-w-2xl">
              Share the general link or each team&apos;s direct link below. Team members only see stats,
              fixtures, leaderboards, and squad sheets inside <code className="text-gold">/team</code> —
              zero Admin options are visible to them.
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => setShowPasscodes((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border text-xs text-txt-secondary hover:border-gold hover:text-gold transition-colors"
            >
              {showPasscodes ? <EyeOff size={13} /> : <Eye size={13} />}
              {showPasscodes ? "Hide Passcodes" : "Show Passcodes"}
            </button>
            <button
              type="button"
              onClick={loadActivities}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border text-xs text-txt-secondary hover:border-gold hover:text-gold transition-colors"
            >
              <RefreshCw size={13} /> Refresh
            </button>
          </div>
        </div>

        {/* General Link Bar */}
        <div className="rounded-xl bg-surface-secondary border border-border p-3.5 flex items-center justify-between gap-3 flex-wrap">
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-bold uppercase tracking-wider text-txt-secondary">
              General Team Portal Link (All Teams Pick Their Team &amp; Sign In)
            </p>
            <p className="font-mono text-xs sm:text-sm text-txt-primary truncate mt-0.5">
              {generalTeamUrl}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => handleCopy("general", generalTeamUrl, "Team Portal URL")}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-gold hover:bg-gold-dim text-surface-primary text-xs font-semibold transition-colors"
            >
              {copiedId === "general" ? <Check size={14} /> : <Copy size={14} />}
              {copiedId === "general" ? "Copied" : "Copy Link"}
            </button>
            <a
              href="/team"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-border text-xs text-txt-primary hover:border-gold hover:text-gold transition-colors"
            >
              <ExternalLink size={13} /> Open
            </a>
          </div>
        </div>

        {/* Per-Team Direct Links Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {teams.map((team) => {
            const directUrl = origin
              ? `${origin}/team?team=${team.id}`
              : `/team?team=${team.id}`;
            const rec = activityByTeam.get(team.id);
            const presence = getPresenceState(rec);

            return (
              <div
                key={team.id}
                className="rounded-xl border border-border bg-surface-secondary/50 p-3.5 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <TeamLogo
                    src={team.logo_url}
                    name={team.name}
                    color={team.primary_color}
                    size="sm"
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="font-semibold text-sm text-txt-primary truncate">
                        {team.name}
                      </p>
                      <span
                        className={clsx(
                          "inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase",
                          presence === "online"
                            ? "bg-emerald-100 text-emerald-800"
                            : presence === "idle"
                              ? "bg-amber-100 text-amber-800"
                              : "bg-slate-200 text-slate-600"
                        )}
                      >
                        <span
                          className={clsx(
                            "w-1.5 h-1.5 rounded-full",
                            presence === "online"
                              ? "bg-emerald-600 animate-pulse"
                              : presence === "idle"
                                ? "bg-amber-600"
                                : "bg-slate-400"
                          )}
                        />
                        {presence}
                      </span>
                    </div>
                    <p className="text-[11px] text-txt-secondary font-mono truncate mt-0.5">
                      Passcode:{" "}
                      <span className="font-bold text-txt-primary">
                        {showPasscodes ? team.passcode : "••••••"}
                      </span>
                      {team.captain_name ? ` · Capt: ${team.captain_name}` : ""}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      handleCopy(`link:${team.id}`, directUrl, `${team.name} direct link`)
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-border bg-surface-card hover:border-gold text-xs font-medium text-txt-primary hover:text-gold transition-colors"
                  >
                    {copiedId === `link:${team.id}` ? <Check size={12} /> : <Copy size={12} />}
                    {copiedId === `link:${team.id}` ? "Copied" : "Copy Link"}
                  </button>
                  {showPasscodes && (
                    <button
                      type="button"
                      onClick={() =>
                        handleCopy(`pass:${team.id}`, team.passcode, `${team.name} passcode`)
                      }
                      className="px-2 py-1.5 rounded-lg border border-border bg-surface-card hover:border-gold text-[11px] font-mono text-txt-secondary hover:text-gold transition-colors"
                      title="Copy Passcode"
                    >
                      {copiedId === `pass:${team.id}` ? "OK" : "Pass"}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Live What Teams Are Doing Monitor */}
      <section className="bg-surface-card border border-border rounded-2xl p-5 sm:p-6 shadow-sm space-y-4">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div>
            <h2 className="font-display text-2xl tracking-wider text-gold flex items-center gap-2">
              <Activity size={20} /> LIVE TEAM ACTIVITY MONITOR
            </h2>
            <p className="text-xs text-txt-secondary mt-0.5">
              See which teams are signed in right now, which stats/scorecards/players they are inspecting, and their recent actions.
            </p>
          </div>
          <span className="px-3 py-1 rounded-full bg-emerald-100 border border-emerald-300 text-emerald-900 font-mono text-xs font-bold">
            {onlineCount} / {teams.length} Teams Online Now
          </span>
        </div>

        {loading ? (
          <div className="skeleton h-32 rounded-xl" />
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {teams.map((team) => {
              const rec = activityByTeam.get(team.id);
              const presence = getPresenceState(rec);

              return (
                <div
                  key={team.id}
                  className={clsx(
                    "rounded-xl border p-4 space-y-3 transition-colors",
                    presence === "online"
                      ? "border-emerald-400 bg-emerald-50/40"
                      : "border-border bg-surface-secondary/40"
                  )}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <TeamLogo
                        src={team.logo_url}
                        name={team.name}
                        color={team.primary_color}
                        size="md"
                      />
                      <div className="min-w-0">
                        <h3 className="font-display text-xl tracking-wider text-txt-primary truncate">
                          {team.name}
                        </h3>
                        {rec ? (
                          <div className="flex items-center gap-2 flex-wrap text-[11px] font-mono text-txt-secondary mt-0.5">
                            <span className="inline-flex items-center gap-1">
                              <MonitorSmartphone size={11} /> {rec.deviceLabel}
                            </span>
                            <span>•</span>
                            <span className="inline-flex items-center gap-1">
                              <Clock size={11} /> {formatRelativeAge(rec.lastSeenAt)}
                            </span>
                          </div>
                        ) : (
                          <p className="text-xs text-txt-secondary mt-0.5">
                            No activity recorded yet in Team Portal
                          </p>
                        )}
                      </div>
                    </div>

                    <span
                      className={clsx(
                        "px-2.5 py-1 rounded-full text-[11px] font-bold uppercase shrink-0",
                        presence === "online"
                          ? "bg-emerald-600 text-white"
                          : presence === "idle"
                            ? "bg-amber-500 text-white"
                            : "bg-slate-200 text-slate-700"
                      )}
                    >
                      {presence === "online" ? "ACTIVE" : presence}
                    </span>
                  </div>

                  {rec && (
                    <>
                      <div className="rounded-lg bg-surface-card border border-border px-3 py-2 text-xs">
                        <p className="text-[10px] uppercase tracking-wider text-txt-secondary font-bold">
                          Current Screen / Activity
                        </p>
                        <p className="font-semibold text-gold mt-0.5">
                          {rec.currentTab} →{" "}
                          <span className="text-txt-primary">{rec.currentView}</span>
                        </p>
                      </div>

                      {rec.recentActions.length > 0 && (
                        <div className="space-y-1">
                          <p className="text-[10px] uppercase tracking-wider text-txt-secondary font-bold">
                            Recent Actions
                          </p>
                          <div className="space-y-1 max-h-32 overflow-y-auto pr-1">
                            {rec.recentActions.slice(0, 6).map((act, idx) => (
                              <div
                                key={`${act.timestamp}-${idx}`}
                                className="flex items-center justify-between gap-2 text-[11px] px-2.5 py-1 rounded bg-surface-card border border-border/70"
                              >
                                <span className="text-txt-primary truncate">
                                  <strong className="font-semibold">{act.action}</strong>
                                  {act.detail ? ` — ${act.detail}` : ""}
                                </span>
                                <span className="font-mono text-[10px] text-txt-secondary shrink-0">
                                  {new Date(act.timestamp).toLocaleTimeString([], {
                                    hour: "2-digit",
                                    minute: "2-digit",
                                    second: "2-digit",
                                  })}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
