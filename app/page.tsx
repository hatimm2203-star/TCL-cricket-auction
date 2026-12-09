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
  ShieldCheck,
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
    <div className="relative min-h-screen flex flex-col items-center justify-center px-5 py-10 bg-surface-primary text-txt-primary z-10">
      {/* TCL BRANDING */}
      <div className="text-center mb-10 sm:mb-14">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-gold/10 border border-gold/30 text-gold text-xs font-mono tracking-widest uppercase mb-4">
          <Trophy size={13} /> TCL ALIRAJPUR • OFFICIAL PLATFORM
        </div>
        <h1 className="font-display text-7xl sm:text-8xl md:text-9xl tracking-wider text-gold leading-none">
          TCL
        </h1>
        <p className="text-txt-secondary text-sm sm:text-lg mt-4 tracking-[0.22em] uppercase font-body">
          Live Cricket Scoring, Fixtures & Broadcast Studio
        </p>
        <div className="w-20 h-1 bg-gold mx-auto mt-6 rounded-full" />
      </div>

      {/* PRIMARY CONTROLS: BROADCAST + CAMERA STUDIO + SCORING ADMIN + FIXTURES */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 max-w-4xl w-full">
        {/* LIVE BROADCAST CONTROL */}
        <button
          onClick={() => router.push("/broadcast")}
          className={clsx(
            "group relative overflow-hidden flex flex-col items-center gap-4",
            "p-7 sm:p-8 rounded-2xl border border-accent-blue/40",
            "bg-surface-card hover:border-accent-blue hover:-translate-y-1 transition-all duration-300"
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
            "p-7 sm:p-8 rounded-2xl border border-accent-green/40",
            "bg-surface-card hover:border-accent-green hover:-translate-y-1 transition-all duration-300"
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
              3-phone wireless cameras, QR pairing & studio feed setup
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
            "p-7 sm:p-8 rounded-2xl border border-gold/45",
            "bg-surface-card hover:border-gold hover:-translate-y-1 transition-all duration-300"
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
            "p-7 sm:p-8 rounded-2xl border border-border",
            "bg-surface-card hover:border-gold/60 hover:-translate-y-1 transition-all duration-300"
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
      <div className="max-w-4xl w-full mt-5 space-y-3">
        <button
          onClick={() => router.push("/auction")}
          className="group relative overflow-hidden w-full flex items-center justify-between gap-4 p-5 rounded-2xl border border-border bg-surface-card hover:border-gold/50 hover:-translate-y-0.5 transition-all duration-300 text-left"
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

        {/* SEPARATE TEAM PORTAL ENTRY */}
        <button
          onClick={() => router.push("/team")}
          className="group relative overflow-hidden w-full flex items-center justify-between gap-4 p-5 rounded-2xl border border-accent-blue/35 bg-surface-card hover:border-accent-blue hover:-translate-y-0.5 transition-all duration-300 text-left"
        >
          <div className="flex items-center gap-4 min-w-0">
            <div className="w-12 h-12 rounded-xl bg-surface-secondary border border-border flex items-center justify-center group-hover:bg-accent-blue/10 transition-colors shrink-0">
              <ShieldCheck size={22} className="text-accent-blue" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-xl sm:text-2xl tracking-wider text-txt-primary group-hover:text-accent-blue transition-colors">
                TEAM PORTAL
              </h2>
              <p className="text-txt-secondary text-xs sm:text-sm truncate">
                Separate login for Team Owners, Captains &amp; Coaches — Squad Stats &amp; Opposition Scouting
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 font-display text-xs tracking-wider px-3 py-1.5 rounded-full bg-accent-blue/15 text-accent-blue shrink-0">
            TEAM SIGN IN <ArrowRight size={14} />
          </span>
        </button>
      </div>

      {/* ORGANIZER FOOTER */}
      <footer className="mt-14 text-center">
        <p className="text-txt-secondary text-xs tracking-[0.25em] uppercase mb-2">
          Organized By
        </p>
        <p className="font-display text-lg sm:text-xl tracking-[0.15em] text-gold">
          TKM ALIRAJPUR
        </p>
        <p className="text-txt-secondary/60 text-xs mt-3">
          TCL · Live Cricket Scoring &amp; Broadcast
        </p>
      </footer>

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
