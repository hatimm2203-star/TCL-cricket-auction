
"use client";

import { useState, useRef } from "react";
import { useRouter } from "next/navigation";
import { Shield, Gavel, Users, Eye, Monitor, Radio, Video } from "lucide-react";
import clsx from "clsx";
import { supabase } from "@/lib/supabase";
import { getSession, setSession } from "@/lib/session";
import PasscodeGate from "@/components/PasscodeGate";
import type { Team } from "@/types";

type GateMode = null | "admin" | "camera_studio" | "auctioneer" | "team_step1" | "team_step2";

const MODE_CARDS = [
  {
    id: "admin" as const,
    label: "ADMIN",
    description: "Manage players, teams & auction settings",
    icon: Shield,
  },
  {
    id: "auctioneer" as const,
    label: "AUCTIONEER",
    description: "Control the auction flow & sell players",
    icon: Gavel,
  },
  {
    id: "team" as const,
    label: "TEAM",
    description: "Place bids & build your squad",
    icon: Users,
  },
  {
    id: "spectator" as const,
    label: "SPECTATOR",
    description: "Watch the auction live",
    icon: Eye,
  },
];

export default function Home() {
  const router = useRouter();
  const [gateMode, setGateMode] = useState<GateMode>(null);
  const [teams, setTeams] = useState<Team[]>([]);
  const [selectedTeamId, setSelectedTeamId] = useState<string>("");
  const [selectedTeam, setSelectedTeam] = useState<Team | null>(null);
  const pendingAdminTokenRef = useRef<string | null>(null);

  const handleModeClick = async (mode: string) => {
    if (mode === "spectator") {
      setSession({ role: "spectator" });
      router.push("/spectator");
      return;
    }

    if (mode === "camera_studio") {
      const existing = getSession();
      if (existing?.role === "admin" && existing.adminToken) {
        router.push("/camera-studio");
        return;
      }
      setGateMode("camera_studio");
      return;
    }

    if (mode === "team") {
      setGateMode("team_step1");
      return;
    }

    setGateMode(mode as GateMode);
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

  const validateAuctioneerPasscode = async (passcode: string) => {
    const { data } = await supabase
      .from("app_config")
      .select("value")
      .eq("key", "auctioneer_passcode")
      .single();

    return data?.value === passcode;
  };

  const validateTeamPasscode = async (passcode: string) => {
    if (!selectedTeam) return false;
    return selectedTeam.passcode === passcode;
  };

  const handleAdminSuccess = () => {
    setSession({
      role: "admin",
      adminToken: pendingAdminTokenRef.current ?? undefined,
    });
    pendingAdminTokenRef.current = null;
    router.push("/admin");
  };

  const handleCameraStudioSuccess = () => {
    setSession({
      role: "admin",
      adminToken: pendingAdminTokenRef.current ?? undefined,
    });
    pendingAdminTokenRef.current = null;
    router.push("/camera-studio");
  };

  const handleAuctioneerSuccess = () => {
    setSession({ role: "auctioneer" });
    router.push("/auctioneer");
  };

  const handleTeamStep1Success = async () => {
    const { data } = await supabase.from("teams").select("*").order("name");
    if (data) setTeams(data);
    setGateMode("team_step2");
  };

  const handleTeamSelect = () => {
    const team = teams.find((t) => t.id === selectedTeamId);
    if (team) setSelectedTeam(team);
  };

  const handleTeamPasscodeSuccess = () => {
    if (!selectedTeam) return;

    setSession({
      role: "team",
      teamId: selectedTeam.id,
      teamName: selectedTeam.name,
    });

    router.push("/team");
  };

  return (
    <div className="relative min-h-screen flex flex-col items-center justify-center px-5 py-10 bg-surface-primary text-txt-primary z-10">

      {/* TCL BRANDING */}
      <div className="text-center mb-12 sm:mb-16">
        <h1 className="font-display text-7xl sm:text-8xl md:text-9xl tracking-wider text-gold leading-none">
          TCL
        </h1>

        <p className="text-txt-secondary text-sm sm:text-lg mt-4 tracking-[0.25em] uppercase font-body">
          Cricket Auction Platform
        </p>

        <div className="w-20 h-1 bg-gold mx-auto mt-6 rounded-full" />
      </div>

      {/* MODE CARDS */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 max-w-3xl w-full">
        {MODE_CARDS.map((card) => (
          <button
            key={card.id}
            onClick={() => handleModeClick(card.id)}
            className={clsx(
              "group relative overflow-hidden flex flex-col items-center gap-5",
              "p-7 sm:p-9 rounded-2xl border border-border",
              "bg-surface-card hover:bg-surface-card/90",
              "hover:border-gold/60 hover:-translate-y-1",
              "transition-all duration-300",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"
            )}
          >
            {/* Hover accent */}
            <div className="absolute top-0 left-0 w-full h-1 bg-gold scale-x-0 group-hover:scale-x-100 transition-transform duration-300 origin-left" />

            {/* Icon */}
            <div className="relative z-10 w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-surface-secondary border border-border flex items-center justify-center group-hover:bg-gold/10 transition-colors">
              <card.icon
                size={32}
                className="text-txt-secondary group-hover:text-gold transition-colors"
              />
            </div>

            {/* Text */}
            <div className="relative z-10 text-center">
              <h2 className="font-display text-2xl sm:text-3xl tracking-wider mb-2 text-txt-primary group-hover:text-gold transition-colors">
                {card.label}
              </h2>

              <p className="text-txt-secondary text-sm leading-relaxed">
                {card.description}
              </p>
            </div>
          </button>
        ))}
      </div>

      {/* PROJECTOR DISPLAY (16:9), LIVE BROADCAST & CAMERA STUDIO */}
      <div className="max-w-3xl w-full mt-5 grid grid-cols-1 sm:grid-cols-3 gap-4">
        <button
          onClick={() => router.push("/display")}
          className="group relative overflow-hidden w-full flex items-center justify-between gap-3 p-5 rounded-2xl border border-gold/40 bg-surface-card hover:border-gold hover:-translate-y-0.5 transition-all duration-300 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"
        >
          <div className="absolute top-0 left-0 w-full h-1 bg-gold scale-x-0 group-hover:scale-x-100 transition-transform duration-300 origin-left" />
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-surface-secondary border border-border flex items-center justify-center group-hover:bg-gold/10 transition-colors shrink-0">
              <Monitor size={20} className="text-gold" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-lg tracking-wider text-txt-primary group-hover:text-gold transition-colors truncate">
                PROJECTOR DISPLAY
              </h2>
              <p className="text-txt-secondary text-xs truncate">
                16:9 hall big-screen
              </p>
            </div>
          </div>
          <span className="font-display text-[11px] tracking-wider px-2 py-0.5 rounded-full bg-gold/15 text-gold shrink-0">
            OPEN
          </span>
        </button>

        <button
          onClick={() => router.push("/broadcast")}
          className="group relative overflow-hidden w-full flex items-center justify-between gap-3 p-5 rounded-2xl border border-accent-blue/40 bg-surface-card hover:border-accent-blue hover:-translate-y-0.5 transition-all duration-300 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-blue"
        >
          <div className="absolute top-0 left-0 w-full h-1 bg-accent-blue scale-x-0 group-hover:scale-x-100 transition-transform duration-300 origin-left" />
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-surface-secondary border border-border flex items-center justify-center group-hover:bg-accent-blue/10 transition-colors shrink-0">
              <Radio size={20} className="text-accent-blue" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-lg tracking-wider text-txt-primary group-hover:text-accent-blue transition-colors truncate">
                LIVE BROADCAST
              </h2>
              <p className="text-txt-secondary text-xs truncate">
                Control room & overlay
              </p>
            </div>
          </div>
          <span className="font-display text-[11px] tracking-wider px-2 py-0.5 rounded-full bg-accent-blue/15 text-accent-blue shrink-0">
            STUDIO
          </span>
        </button>

        <button
          onClick={() => handleModeClick("camera_studio")}
          className="group relative overflow-hidden w-full flex items-center justify-between gap-3 p-5 rounded-2xl border border-accent-green/40 bg-surface-card hover:border-accent-green hover:-translate-y-0.5 transition-all duration-300 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-green"
        >
          <div className="absolute top-0 left-0 w-full h-1 bg-accent-green scale-x-0 group-hover:scale-x-100 transition-transform duration-300 origin-left" />
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-surface-secondary border border-border flex items-center justify-center group-hover:bg-accent-green/10 transition-colors shrink-0">
              <Video size={20} className="text-accent-green" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-lg tracking-wider text-txt-primary group-hover:text-accent-green transition-colors truncate">
                CAMERA STUDIO
              </h2>
              <p className="text-txt-secondary text-xs truncate">
                3-phone wireless cams
              </p>
            </div>
          </div>
          <span className="font-display text-[11px] tracking-wider px-2 py-0.5 rounded-full bg-accent-green/15 text-accent-green shrink-0">
            CAMS
          </span>
        </button>
      </div>

      {/* ORGANIZER FOOTER */}
      <footer className="mt-16 sm:mt-20 text-center">
        <p className="text-txt-secondary text-xs tracking-[0.25em] uppercase mb-2">
          Organized By
        </p>

        <p className="font-display text-lg sm:text-xl tracking-[0.15em] text-gold">
          TKM ALIRAJPUR
        </p>

        <p className="text-txt-secondary/60 text-xs mt-4">
          TCL · Cricket Auction
        </p>
      </footer>

      {/* ADMIN PASSCODE */}
      {gateMode === "admin" && (
        <PasscodeGate
          title="ADMIN ACCESS"
          onSuccess={handleAdminSuccess}
          onCancel={() => setGateMode(null)}
          validatePasscode={validateAdminPasscode}
        />
      )}

      {/* CAMERA STUDIO PASSCODE (REUSES ADMIN AUTH) */}
      {gateMode === "camera_studio" && (
        <PasscodeGate
          title="CAMERA STUDIO ACCESS"
          onSuccess={handleCameraStudioSuccess}
          onCancel={() => setGateMode(null)}
          validatePasscode={validateAdminPasscode}
        />
      )}

      {/* AUCTIONEER PASSCODE */}
      {gateMode === "auctioneer" && (
        <PasscodeGate
          title="AUCTIONEER ACCESS"
          onSuccess={handleAuctioneerSuccess}
          onCancel={() => setGateMode(null)}
          validatePasscode={validateAuctioneerPasscode}
        />
      )}

      {/* TEAM FIRST PASSCODE */}
      {gateMode === "team_step1" && (
        <PasscodeGate
          title="TEAM ACCESS"
          onSuccess={handleTeamStep1Success}
          onCancel={() => setGateMode(null)}
          validatePasscode={validateAuctioneerPasscode}
        />
      )}

      {/* TEAM SELECTION */}
      {gateMode === "team_step2" && !selectedTeam && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm animate-fade-in">
          <div className="w-full max-w-sm mx-4 bg-surface-card border border-border rounded-2xl p-8 animate-slide-up">

            <h2 className="font-display text-2xl tracking-wide text-center mb-6 text-txt-primary">
              SELECT YOUR TEAM
            </h2>

            <div className="space-y-3 max-h-64 overflow-y-auto mb-6">
              {teams.map((team) => (
                <button
                  key={team.id}
                  onClick={() => setSelectedTeamId(team.id)}
                  className={clsx(
                    "w-full flex items-center gap-3 px-4 py-3 rounded-lg border transition-all",
                    selectedTeamId === team.id
                      ? "border-gold bg-gold/10"
                      : "border-border bg-surface-secondary hover:border-txt-secondary"
                  )}
                >
                  <div
                    className="w-4 h-4 rounded-full shrink-0"
                    style={{ backgroundColor: team.primary_color }}
                  />

                  <span className="font-body text-txt-primary">
                    {team.name}
                  </span>
                </button>
              ))}

              {teams.length === 0 && (
                <p className="text-txt-secondary text-center py-4">
                  No teams available
                </p>
              )}
            </div>

            <div className="flex gap-3">
              <button
                onClick={() => {
                  setGateMode(null);
                  setSelectedTeamId("");
                }}
                className="flex-1 py-3 border border-border rounded-lg text-txt-secondary hover:text-txt-primary transition-colors"
              >
                CANCEL
              </button>

              <button
                onClick={handleTeamSelect}
                disabled={!selectedTeamId}
                className="flex-1 py-3 bg-gold hover:bg-gold-dim text-surface-primary font-display text-lg tracking-wider rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                NEXT
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TEAM PASSCODE */}
      {gateMode === "team_step2" && selectedTeam && (
        <PasscodeGate
          title={`${selectedTeam.name.toUpperCase()} PASSCODE`}
          onSuccess={handleTeamPasscodeSuccess}
          onCancel={() => {
            setSelectedTeam(null);
            setSelectedTeamId("");
          }}
          validatePasscode={validateTeamPasscode}
        />
      )}
    </div>
  );
}
