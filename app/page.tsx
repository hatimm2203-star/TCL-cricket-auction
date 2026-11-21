
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Shield, Gavel, Users, Eye } from "lucide-react";
import clsx from "clsx";
import { supabase } from "@/lib/supabase";
import { setSession } from "@/lib/session";
import PasscodeGate from "@/components/PasscodeGate";
import type { Team } from "@/types";

type GateMode = null | "admin" | "auctioneer" | "team_step1" | "team_step2";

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

  const handleModeClick = async (mode: string) => {
    if (mode === "spectator") {
      setSession({ role: "spectator" });
      router.push("/spectator");
      return;
    }

    if (mode === "team") {
      setGateMode("team_step1");
      return;
    }

    setGateMode(mode as GateMode);
  };

  const validateAdminPasscode = async (passcode: string) => {
    const { data } = await supabase
      .from("app_config")
      .select("value")
      .eq("key", "admin_passcode")
      .single();

    return data?.value === passcode;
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
    setSession({ role: "admin" });
    router.push("/admin");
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
    <div className="relative min-h-screen flex flex-col items-center justify-center px-5 py-10 bg-[#102A43] text-[#F4F7FA] z-10">

      {/* TCL BRANDING */}
      <div className="text-center mb-12 sm:mb-16">
        <h1 className="font-display text-7xl sm:text-8xl md:text-9xl tracking-wider text-[#16B8A6] leading-none">
          TCL
        </h1>

        <p className="text-[#B7C6D5] text-sm sm:text-lg mt-4 tracking-[0.25em] uppercase font-body">
          Cricket Auction Platform
        </p>

        <div className="w-20 h-1 bg-[#16B8A6] mx-auto mt-6 rounded-full" />
      </div>

      {/* MODE CARDS */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 max-w-3xl w-full">
        {MODE_CARDS.map((card) => (
          <button
            key={card.id}
            onClick={() => handleModeClick(card.id)}
            className={clsx(
              "group relative overflow-hidden flex flex-col items-center gap-5",
              "p-7 sm:p-9 rounded-2xl border border-[#2A4862]",
              "bg-[#17344D] hover:bg-[#1A3A54]",
              "hover:border-[#16B8A6]/60 hover:-translate-y-1",
              "transition-all duration-300",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16B8A6]"
            )}
          >
            {/* Hover accent */}
            <div className="absolute top-0 left-0 w-full h-1 bg-[#16B8A6] scale-x-0 group-hover:scale-x-100 transition-transform duration-300 origin-left" />

            {/* Icon */}
            <div className="relative z-10 w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-[#0B2236] border border-[#2A4862] flex items-center justify-center group-hover:bg-[#16B8A6]/10 transition-colors">
              <card.icon
                size={32}
                className="text-[#B7C6D5] group-hover:text-[#16B8A6] transition-colors"
              />
            </div>

            {/* Text */}
            <div className="relative z-10 text-center">
              <h2 className="font-display text-2xl sm:text-3xl tracking-wider mb-2 text-[#F4F7FA] group-hover:text-[#16B8A6] transition-colors">
                {card.label}
              </h2>

              <p className="text-[#B7C6D5] text-sm leading-relaxed">
                {card.description}
              </p>
            </div>
          </button>
        ))}
      </div>

      {/* ORGANIZER FOOTER */}
      <footer className="mt-16 sm:mt-20 text-center">
        <p className="text-[#8A9BAE] text-xs tracking-[0.25em] uppercase mb-2">
          Organized By
        </p>

        <p className="font-display text-lg sm:text-xl tracking-[0.15em] text-[#16B8A6]">
          TKM ALIRAJPUR
        </p>

        <p className="text-[#627A90] text-xs mt-4">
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
          <div className="w-full max-w-sm mx-4 bg-[	#17344D] border border-[#2A4862] rounded-2xl p-8 animate-slide-up">

            <h2 className="font-display text-2xl tracking-wide text-center mb-6 text-[#F4F7FA]">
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
                      ? "border-[#16B8A6] bg-[#16B8A6]/10"
                      : "border-[#2A4862] bg-[#0B2236] hover:border-[#B7C6D5]"
                  )}
                >
                  <div
                    className="w-4 h-4 rounded-full shrink-0"
                    style={{ backgroundColor: team.primary_color }}
                  />

                  <span className="font-body text-[#F4F7FA]">
                    {team.name}
                  </span>
                </button>
              ))}

              {teams.length === 0 && (
                <p className="text-[#B7C6D5] text-center py-4">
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
                className="flex-1 py-3 border border-[#2A4862] rounded-lg text-[#B7C6D5] hover:text-[#F4F7FA] transition-colors"
              >
                CANCEL
              </button>

              <button
                onClick={handleTeamSelect}
                disabled={!selectedTeamId}
                className="flex-1 py-3 bg-[#16B8A6] hover:bg-[#129F92] text-[	#17344D] font-display text-lg tracking-wider rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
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
