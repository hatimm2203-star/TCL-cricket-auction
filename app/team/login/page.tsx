"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Lock, ShieldCheck, UserCheck, AlertCircle } from "lucide-react";
import { clearSession, setSession } from "@/lib/session";

export default function TeamPortalLoginPage() {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const res = await fetch("/api/portal/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });

      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        redirectTo?: string;
        user?: {
          role: string;
          teamId: string | null;
          teamName: string | null;
        };
        legacyTokens?: {
          adminToken?: string | null;
          broadcastToken?: string | null;
          scoringToken?: string | null;
        } | null;
      };

      if (!res.ok || !data.ok || !data.user) {
        setError(data.error || "Sign in failed. Please check your credentials.");
        return;
      }

      // Never grant legacy admin sessionStorage tokens to team accounts
      if (data.user.role === "super_admin" || data.user.role === "admin") {
        setSession({
          role: "admin",
          adminToken: data.legacyTokens?.adminToken ?? undefined,
          broadcastToken: data.legacyTokens?.broadcastToken ?? undefined,
          scoringToken: data.legacyTokens?.scoringToken ?? undefined,
          scoringRole: data.user.role === "super_admin" ? "admin" : undefined,
        });
      } else {
        clearSession();
      }

      router.replace(data.redirectTo || "/team");
      router.refresh();
    } catch {
      setError("Network error during login. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] px-4 py-12">
      <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-sm p-7 sm:p-8 space-y-6">
        <div className="text-center space-y-2">
          <div className="w-12 h-12 rounded-2xl bg-[#0F172A] text-white flex items-center justify-center mx-auto shadow-sm">
            <ShieldCheck className="w-6 h-6 text-emerald-400" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0F172A]">
            TCL Team Portal
          </h1>
          <p className="text-sm text-slate-500">
            Sign in with your team owner, captain, or coach account to access squad analytics and opposition scouting.
          </p>
        </div>

        {error && (
          <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-medium">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="username"
              className="block text-xs font-semibold uppercase tracking-wider text-slate-600"
            >
              Username or Email
            </label>
            <div className="relative">
              <UserCheck className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                id="username"
                type="text"
                required
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="e.g. captain@fakhriclub.tcl"
                className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-sm text-[#0F172A] placeholder:text-slate-400 outline-none focus:bg-white focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="password"
              className="block text-xs font-semibold uppercase tracking-wider text-slate-600"
            >
              Password
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                id="password"
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-sm text-[#0F172A] placeholder:text-slate-400 outline-none focus:bg-white focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 px-4 rounded-xl bg-[#0F172A] hover:bg-slate-800 disabled:opacity-50 text-white font-semibold text-sm transition-colors cursor-pointer shadow-sm"
          >
            {loading ? "Verifying Access..." : "Sign In to Portal"}
          </button>
        </form>

        <div className="pt-4 border-t border-slate-100 text-center space-y-1">
          <p className="text-xs text-slate-500">
            Access is provisioned by the TCL Tournament Admin.
          </p>
          <p className="text-[11px] text-slate-400">
            Role-based server isolation ensures each team only sees its own private data.
          </p>
        </div>
      </div>
    </div>
  );
}
