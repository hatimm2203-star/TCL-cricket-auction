"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BarChart3,
  Crosshair,
  LayoutGrid,
  LogOut,
  Menu,
  RefreshCw,
  Shield,
  Users,
  X,
} from "lucide-react";
import clsx from "clsx";
import { clearSession } from "@/lib/session";
import type { PortalSessionUser } from "@/types";
import type { TeamStrengthSummary } from "@/lib/teamPortalAnalytics";

interface TeamPortalShellProps {
  user: PortalSessionUser;
  team: TeamStrengthSummary | null;
  allTeamsForSuperAdmin?: TeamStrengthSummary[];
  selectedTeamOverride?: string | null;
  onChangeSuperAdminTeam?: (teamId: string) => void;
  onRefresh?: () => void;
  children: React.ReactNode;
}

const NAV_ITEMS = [
  { href: "/team", label: "Team Overview", icon: LayoutGrid },
  { href: "/team/players", label: "Player Intelligence", icon: Users },
  { href: "/team/opposition", label: "Opposition Analysis", icon: Crosshair },
];

const ROLE_LABELS: Record<string, string> = {
  team_owner: "Team Owner",
  captain: "Captain",
  coach: "Coach",
  player: "Authorised Player",
  super_admin: "Super Admin Preview",
};

export default function TeamPortalShell({
  user,
  team,
  allTeamsForSuperAdmin,
  selectedTeamOverride,
  onChangeSuperAdminTeam,
  onRefresh,
  children,
}: TeamPortalShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const accentColor = team?.team.primary_color || "#1E3A8A";

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await fetch("/api/portal/auth/logout", { method: "POST" });
    } finally {
      clearSession();
      router.replace("/team/login");
      router.refresh();
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-[#0F172A]">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          {/* Team Identity */}
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="w-10 h-10 rounded-xl flex items-center justify-center text-white font-bold text-sm shadow-sm shrink-0 overflow-hidden border border-slate-200"
              style={{ backgroundColor: accentColor }}
            >
              {team?.team.logo_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={team.team.logo_url}
                  alt={team.team.name}
                  className="w-full h-full object-cover bg-white"
                />
              ) : (
                (team?.team.name || user.teamName || "TCL")
                  .slice(0, 2)
                  .toUpperCase()
              )}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-bold text-base sm:text-lg text-[#0F172A] truncate">
                  {team?.team.name || user.teamName || "TCL Team Portal"}
                </span>
                <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                  <Shield className="w-3 h-3" />
                  {ROLE_LABELS[user.role] || user.role}
                </span>
              </div>
              <p className="text-xs text-slate-500 truncate">
                TCL Cricket Analytics &amp; Squad Portal · Signed in as {user.displayName}
              </p>
            </div>
          </div>

          {/* Desktop Navigation */}
          <nav className="hidden md:flex items-center gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200">
            {NAV_ITEMS.map((item) => {
              const active =
                item.href === "/team"
                  ? pathname === "/team"
                  : pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={clsx(
                    "inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition-all",
                    active
                      ? "bg-white text-[#0F172A] shadow-sm border border-slate-200/80"
                      : "text-slate-600 hover:text-[#0F172A] hover:bg-white/60"
                  )}
                >
                  <item.icon
                    className={clsx(
                      "w-4 h-4",
                      active ? "text-blue-600" : "text-slate-500"
                    )}
                  />
                  {item.label}
                </Link>
              );
            })}
          </nav>

          {/* Right Controls */}
          <div className="flex items-center gap-2 shrink-0">
            {user.role === "super_admin" &&
              allTeamsForSuperAdmin &&
              allTeamsForSuperAdmin.length > 0 &&
              onChangeSuperAdminTeam && (
                <select
                  value={selectedTeamOverride || team?.team.id || ""}
                  onChange={(e) => onChangeSuperAdminTeam(e.target.value)}
                  className="hidden lg:block text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-slate-700 outline-none focus:ring-2 focus:ring-blue-500/30"
                  aria-label="Inspect Team"
                >
                  {allTeamsForSuperAdmin.map((t) => (
                    <option key={t.team.id} value={t.team.id}>
                      Team: {t.team.name}
                    </option>
                  ))}
                </select>
              )}

            {onRefresh && (
              <button
                type="button"
                onClick={onRefresh}
                title="Refresh team data"
                className="p-2 rounded-lg border border-slate-200 bg-white text-slate-600 hover:text-[#0F172A] hover:bg-slate-50 transition-colors cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
              </button>
            )}

            <button
              type="button"
              onClick={handleLogout}
              disabled={loggingOut}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:text-red-600 transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              {loggingOut ? "Signing out..." : "Sign Out"}
            </button>

            <button
              type="button"
              onClick={() => setMobileOpen(!mobileOpen)}
              className="md:hidden p-2 rounded-lg border border-slate-200 bg-white text-slate-700"
              aria-label="Toggle Menu"
            >
              {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Drawer */}
        {mobileOpen && (
          <div className="md:hidden border-t border-slate-200 bg-white px-4 py-3 space-y-2">
            <div className="flex items-center justify-between text-xs text-slate-500 pb-2 border-b border-slate-100">
              <span>{ROLE_LABELS[user.role] || user.role}</span>
              <span>{user.username}</span>
            </div>
            {NAV_ITEMS.map((item) => {
              const active =
                item.href === "/team"
                  ? pathname === "/team"
                  : pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className={clsx(
                    "flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm font-semibold",
                    active
                      ? "bg-blue-50 text-blue-700"
                      : "text-slate-700 hover:bg-slate-50"
                  )}
                >
                  <item.icon className="w-4 h-4" />
                  {item.label}
                </Link>
              );
            })}
            <button
              type="button"
              onClick={handleLogout}
              disabled={loggingOut}
              className="w-full flex items-center gap-2 px-3 py-2.5 rounded-xl text-sm font-semibold text-red-600 hover:bg-red-50"
            >
              <LogOut className="w-4 h-4" />
              {loggingOut ? "Signing out..." : "Sign Out"}
            </button>
          </div>
        )}
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8">
        {children}
      </main>

      {/* Clean Footer */}
      <footer className="border-t border-slate-200 bg-white py-4 px-4 sm:px-6">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <div className="flex items-center gap-2">
            <BarChart3 className="w-3.5 h-3.5 text-blue-600" />
            <span>TCL Team Strategy &amp; Performance Portal</span>
          </div>
          <span>Only observed TCL match records &amp; imported career profiles are shown.</span>
        </div>
      </footer>
    </div>
  );
}
