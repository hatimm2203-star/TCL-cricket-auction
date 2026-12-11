"use client";

import { useState, useRef } from "react";
import { useRouter } from "next/navigation";
import {
  Radio,
  Video,
  ClipboardEdit,
  CalendarDays,
  FolderKanban,
  ArrowRight,
  Trophy,
} from "lucide-react";
import clsx from "clsx";
import { supabase } from "@/lib/supabase";
import { getSession, setSession } from "@/lib/session";
import PasscodeGate from "@/components/PasscodeGate";

type GateMode = null | "camera_studio" | "scoring";

export default function Home() {
  const router = useRouter();
  const [gateMode, setGateMode] = useState<GateMode>(null);
  const pendingAdminTokenRef = useRef<string | null>(null);
  const pendingScoringAuthRef = useRef<{ token: string; role: "admin" | "scorer" } | null>(
    null
  );

  const openCameraStudio = () => {
    const existing = getSession();
    if (existing?.role === "admin" && existing.adminToken) {
      router.push("/camera-studio");
      return;
    }
    setGateMode("camera_studio");
  };

  const openScoringAdmin = () => {
    const existing = getSession();
    if (existing?.scoringToken || (existing?.role === "admin" && existing.adminToken)) {
      router.push("/scoring");
      return;
    }
    setGateMode("scoring");
  };

  const validateAdminPasscode = async (passcode: string) => {
    const { data, error } = await supabase.rpc("verify_admin_login", {
      p_passcode: passcode,
    });
    if (!error && data?.valid && data?.admin_token) {
      pendingAdminTokenRef.current = data.admin_token;
      return true;
    }
    pendingAdminTokenRef.current = null;
    return false;
  };

  const validateScoringPasscode = async (passcode: string) => {
    const { data, error } = await supabase.rpc("verify_scoring_login", {
      p_passcode: passcode,
    });
    if (!error && data?.valid && data?.token) {
      pendingScoringAuthRef.current = {
        token: data.token,
        role: data.role === "admin" ? "admin" : "scorer",
      };
      return true;
    }
    pendingScoringAuthRef.current = null;
    return false;
  };

  const handleCameraStudioSuccess = () => {
    setSession({
      role: "admin",
      adminToken: pendingAdminTokenRef.current ?? undefined,
    });
    pendingAdminTokenRef.current = null;
    router.push("/camera-studio");
  };

  const handleScoringSuccess = () => {
    const auth = pendingScoringAuthRef.current;
    pendingScoringAuthRef.current = null;
    if (!auth) return;

    setSession({
      role: "scorer",
      scoringToken: auth.token,
      scoringRole: auth.role,
    });
    router.push("/scoring");
  };

  return (
    <div className="relative min-h-screen flex flex-col bg-surface-primary text-txt-primary z-10">
      {/* Classic Cricbuzz Emerald Navigation Bar */}
      <header className="sticky top-0 z-30 bg-[#009270] text-white border-b border-[#007458] shadow-sm">
        <div className="max-w-5xl mx-auto px-5 py-3 flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-3">
            <span className="font-display text-3xl tracking-wider text-white leading-none">
              TCL ALIRAJPUR
            </span>
            <span className="px-2.5 py-0.5 rounded-full bg-white/15 border border-white/25 text-[11px] font-mono uppercase tracking-wider text-white">
              CRICKET HUB
            </span>
          </div>
          <div className="flex items-center gap-2 text-xs font-semibold">
            <button
              type="button"
              onClick={() => router.push("/fixtures")}
              className="px-3 py-1.5 rounded-md bg-white/15 hover:bg-white/25 text-white transition-colors"
            >
              Live Scores &amp; Fixtures
            </button>
            <button
              type="button"
              onClick={() => router.push("/broadcast")}
              className="px-3 py-1.5 rounded-md bg-white text-[#007e60] hover:bg-emerald-50 font-bold transition-colors"
            >
              Broadcast Studio
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 flex flex-col items-center justify-center px-5 py-8">
      {/* TCL BRANDING */}
      <div className="text-center mb-8 sm:mb-10">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#009270]/10 border border-[#009270]/30 text-[#007e60] text-xs font-mono font-bold tracking-widest uppercase mb-3">
          <Trophy size={13} /> TCL ALIRAJPUR • OFFICIAL PLATFORM
        </div>
        <h1 className="font-display text-6xl sm:text-8xl tracking-wider text-[#009270] leading-none">
          TCL CRICKET
        </h1>
        <p className="text-txt-secondary text-sm sm:text-base mt-3 tracking-[0.18em] uppercase font-body font-medium">
          Live Cricket Scoring, Fixtures &amp; Broadcast Studio
        </p>
        <div className="w-20 h-1 bg-[#009270] mx-auto mt-5 rounded-full" />
      </div>

      {/* PRIMARY CONTROLS: BROADCAST + CAMERA STUDIO + SCORING ADMIN + FIXTURES */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-4xl w-full">
        {/* LIVE BROADCAST CONTROL */}
        <button
          onClick={() => router.push("/broadcast")}
          className={clsx(
            "group relative overflow-hidden flex flex-col items-center gap-4",
            "p-7 sm:p-8 rounded-xl border border-border shadow-sm hover:shadow-md",
            "bg-surface-card hover:border-accent-blue hover:-translate-y-0.5 transition-all duration-200"
          )}
        >
          <div className="absolute top-0 left-0 w-full h-1 bg-accent-blue scale-x-0 group-hover:scale-x-100 transition-transform duration-300 origin-left" />
          <div className="w-16 h-16 rounded-2xl bg-surface-secondary border border-border flex items-center justify-center group-hover:bg-accent-blue/10 transition-colors">
            <Radio size={32} className="text-accent-blue" />
          </div>
          <div className="text-center">
            <h2 className="font-display text-2xl sm:text-3xl tracking-wider mb-1.5 text-txt-primary group-hover:text-accent-blue transition-colors">
              LIVE BROADCAST
            </h2>
            <p className="text-txt-secondary text-sm leading-relaxed">
              Control room, live cricket scorebug & OBS final output
            </p>
          </div>
          <span className="font-display text-xs tracking-wider px-3 py-1 rounded-full bg-accent-blue/15 text-accent-blue">
            CONTROL ROOM
          </span>
        </button>

        {/* CAMERA STUDIO */}
        <button
          onClick={openCameraStudio}
          className={clsx(
            "group relative overflow-hidden flex flex-col items-center gap-4",
            "p-7 sm:p-8 rounded-xl border border-border shadow-sm hover:shadow-md",
            "bg-surface-card hover:border-accent-green hover:-translate-y-0.5 transition-all duration-200"
          )}
        >
          <div className="absolute top-0 left-0 w-full h-1 bg-accent-green scale-x-0 group-hover:scale-x-100 transition-transform duration-300 origin-left" />
          <div className="w-16 h-16 rounded-2xl bg-surface-secondary border border-border flex items-center justify-center group-hover:bg-accent-green/10 transition-colors">
            <Video size={32} className="text-accent-green" />
          </div>
          <div className="text-center">
            <h2 className="font-display text-2xl sm:text-3xl tracking-wider mb-1.5 text-txt-primary group-hover:text-accent-green transition-colors">
              CAMERA STUDIO
            </h2>
            <p className="text-txt-secondary text-sm leading-relaxed">
              Wireless cameras, dedicated mic, QR pairing &amp; studio setup
            </p>
          </div>
          <span className="font-display text-xs tracking-wider px-3 py-1 rounded-full bg-accent-green/15 text-accent-green">
            CAMERAS
          </span>
        </button>

        {/* SCORING ADMIN */}
        <button
          onClick={openScoringAdmin}
          className={clsx(
            "group relative overflow-hidden flex flex-col items-center gap-4",
            "p-7 sm:p-8 rounded-xl border border-border shadow-sm hover:shadow-md",
            "bg-surface-card hover:border-gold hover:-translate-y-0.5 transition-all duration-200"
          )}
        >
          <div className="absolute top-0 left-0 w-full h-1 bg-gold scale-x-0 group-hover:scale-x-100 transition-transform duration-300 origin-left" />
          <div className="w-16 h-16 rounded-2xl bg-surface-secondary border border-border flex items-center justify-center group-hover:bg-gold/10 transition-colors">
            <ClipboardEdit size={32} className="text-gold" />
          </div>
          <div className="text-center">
            <h2 className="font-display text-2xl sm:text-3xl tracking-wider mb-1.5 text-txt-primary group-hover:text-gold transition-colors">
              SCORING ADMIN
            </h2>
            <p className="text-txt-secondary text-sm leading-relaxed">
              Ball-by-ball live cricket scorer, fixtures & innings console
            </p>
          </div>
          <span className="font-display text-xs tracking-wider px-3 py-1 rounded-full bg-gold/15 text-gold">
            ADMIN / SCORER
          </span>
        </button>

        {/* MATCH FIXTURES & LIVE CENTER */}
        <button
          onClick={() => router.push("/fixtures")}
          className={clsx(
            "group relative overflow-hidden flex flex-col items-center gap-4",
            "p-7 sm:p-8 rounded-xl border border-border shadow-sm hover:shadow-md",
            "bg-surface-card hover:border-gold hover:-translate-y-0.5 transition-all duration-200"
          )}
        >
          <div className="absolute top-0 left-0 w-full h-1 bg-gold scale-x-0 group-hover:scale-x-100 transition-transform duration-300 origin-left" />
          <div className="w-16 h-16 rounded-2xl bg-surface-secondary border border-border flex items-center justify-center group-hover:bg-gold/10 transition-colors">
            <CalendarDays size={32} className="text-txt-secondary group-hover:text-gold transition-colors" />
          </div>
          <div className="text-center">
            <h2 className="font-display text-2xl sm:text-3xl tracking-wider mb-1.5 text-txt-primary group-hover:text-gold transition-colors">
              MATCH FIXTURES &amp; SCORES
            </h2>
            <p className="text-txt-secondary text-sm leading-relaxed">
              Schedule, live scorecards, points table, stats & team squads
            </p>
          </div>
          <span className="font-display text-xs tracking-wider px-3 py-1 rounded-full bg-surface-secondary text-txt-secondary group-hover:text-gold">
            MATCH CENTER
          </span>
        </button>
      </div>

      {/* AUCTION SUB-MODULE FOLDER */}
      <div className="max-w-4xl w-full mt-4">
        <button
          onClick={() => router.push("/auction")}
          className="group relative overflow-hidden w-full flex items-center justify-between gap-4 p-5 rounded-xl border border-border shadow-sm hover:shadow-md bg-surface-card hover:border-gold hover:-translate-y-0.5 transition-all duration-200 text-left"
        >
          <div className="flex items-center gap-4 min-w-0">
            <div className="w-12 h-12 rounded-xl bg-surface-secondary border border-border flex items-center justify-center group-hover:bg-gold/10 transition-colors shrink-0">
              <FolderKanban size={22} className="text-gold" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-xl sm:text-2xl tracking-wider text-txt-primary group-hover:text-gold transition-colors">
                AUCTION MODULE
              </h2>
              <p className="text-txt-secondary text-xs sm:text-sm truncate">
                Auction Admin, Auctioneer, Team Bidding &amp; Sheets, Spectator &amp; Projector Display
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 font-display text-xs tracking-wider px-3 py-1.5 rounded-full bg-surface-secondary text-txt-secondary group-hover:text-gold shrink-0">
            OPEN FOLDER <ArrowRight size={14} />
          </span>
        </button>
      </div>

      {/* ORGANIZER FOOTER */}
      <footer className="mt-10 text-center">
        <p className="text-txt-secondary text-xs tracking-[0.25em] uppercase mb-1.5">
          Organized By
        </p>
        <p className="font-display text-lg sm:text-xl tracking-[0.15em] text-[#007e60]">
          TKM ALIRAJPUR
        </p>
        <p className="text-txt-secondary/70 text-xs mt-2">
          TCL · Live Cricket Scoring &amp; Broadcast
        </p>
      </footer>
      </main>

      {/* CAMERA STUDIO PASSCODE (ADMIN AUTH) */}
      {gateMode === "camera_studio" && (
        <PasscodeGate
          title="CAMERA STUDIO ACCESS"
          onSuccess={handleCameraStudioSuccess}
          onCancel={() => setGateMode(null)}
          validatePasscode={validateAdminPasscode}
        />
      )}

      {/* SCORING ADMIN PASSCODE (ADMIN OR SCORER) */}
      {gateMode === "scoring" && (
        <PasscodeGate
          title="SCORING ADMIN ACCESS"
          onSuccess={handleScoringSuccess}
          onCancel={() => setGateMode(null)}
          validatePasscode={validateScoringPasscode}
        />
      )}
    </div>
  );
}
