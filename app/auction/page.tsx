"use client";

import { useState, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Shield, Gavel, Users, Eye, Monitor, ArrowLeft } from "lucide-react";
import clsx from "clsx";
import { supabase } from "@/lib/supabase";
import { setSession } from "@/lib/session";
import PasscodeGate from "@/components/PasscodeGate";
import type { Team } from "@/types";

type GateMode = null | "admin" | "auctioneer" | "team_step1" | "team_step2";

const AUCTION_CARDS = [
  {
    id: "admin" as const,
    label: "AUCTION ADMIN",
    description: "Manage players, teams, queue & auction settings",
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
    description: "Place bids & download official team PDF sheets",
    icon: Users,
  },
  {
    id: "spectator" as const,
    label: "SPECTATOR",
    description: "Watch the auction & browse team rosters",
    icon: Eye,
  },
];

export default function AuctionHubPage() {
  const router = useRouter();
  const [gateMode, setGateMode] = useState<GateMode>(null);
  const [teams, setTeams] = useState<Team[]>([]);
  const [selectedTeamId, setSelectedTeamId] = useState<string>("");
  const [selectedTeam, setSelectedTeam] = useState<Team | null>(null);
  const pendingAdminTokenRef = useRef<string | null>(null);

  const handleModeClick = async (mode: string) => {
    if (mode === "spectator") {
      setSession({ role: "spectator" });
      router.push("/auction/spectator");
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
    router.push("/auction/admin");
  };

  const handleAuctioneerSuccess = () => {
    setSession({ role: "auctioneer" });
    router.push("/auction/auctioneer");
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

    router.push("/auction/team");
  };

  return (
    <div className="relative min-h-screen flex flex-col items-center justify-center px-5 py-10 bg-surface-primary text-txt-primary z-10">
      <div className="w-full max-w-3xl mb-6">
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-sm text-txt-secondary hover:text-gold transition-colors"
        >
          <ArrowLeft size={16} /> Back to TCL Home
        </Link>
      </div>

      <div className="text-center mb-10">
        <p className="text-xs font-mono tracking-[0.28em] uppercase text-gold/80 mb-2">
          TCL ALIRAJPUR • SUB-MODULE
        </p>
        <h1 className="font-display text-5xl sm:text-7xl tracking-wider text-gold leading-none">
          PLAYER AUCTION HUB
        </h1>
        <p className="text-txt-secondary text-sm sm:text-base mt-3 tracking-wide">
          All auction tools, bidding panels, team sheets & projector view
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 max-w-3xl w-full">
        {AUCTION_CARDS.map((card) => (
          <button
            key={card.id}
            onClick={() => handleModeClick(card.id)}
            className={clsx(
              "group relative overflow-hidden flex flex-col items-center gap-4",
              "p-7 rounded-2xl border border-border",
              "bg-surface-card hover:bg-surface-card/90",
              "hover:border-gold/60 hover:-translate-y-1",
              "transition-all duration-300"
            )}
          >
            <div className="absolute top-0 left-0 w-full h-1 bg-gold scale-x-0 group-hover:scale-x-100 transition-transform duration-300 origin-left" />
            <div className="w-16 h-16 rounded-2xl bg-surface-secondary border border-border flex items-center justify-center group-hover:bg-gold/10 transition-colors">
              <card.icon
                size={30}
                className="text-txt-secondary group-hover:text-gold transition-colors"
              />
            </div>
            <div className="text-center">
              <h2 className="font-display text-2xl tracking-wider mb-1 text-txt-primary group-hover:text-gold transition-colors">
                {card.label}
              </h2>
              <p className="text-txt-secondary text-sm leading-relaxed">
                {card.description}
              </p>
            </div>
          </button>
        ))}
      </div>

      <div className="max-w-3xl w-full mt-5">
        <button
          onClick={() => router.push("/auction/display")}
          className="group relative overflow-hidden w-full flex items-center justify-between gap-3 p-5 rounded-2xl border border-gold/40 bg-surface-card hover:border-gold hover:-translate-y-0.5 transition-all duration-300 text-left"
        >
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-surface-secondary border border-border flex items-center justify-center group-hover:bg-gold/10 transition-colors">
              <Monitor size={20} className="text-gold" />
            </div>
            <div>
              <h2 className="font-display text-xl tracking-wider text-txt-primary group-hover:text-gold transition-colors">
                PROJECTOR DISPLAY (16:9)
              </h2>
              <p className="text-txt-secondary text-xs">
                Hall big-screen auction board & team purses
              </p>
            </div>
          </div>
          <span className="font-display text-xs tracking-wider px-3 py-1 rounded-full bg-gold/15 text-gold">
            OPEN
          </span>
        </button>
      </div>

      {gateMode === "admin" && (
        <PasscodeGate
          title="AUCTION ADMIN ACCESS"
          onSuccess={handleAdminSuccess}
          onCancel={() => setGateMode(null)}
          validatePasscode={validateAdminPasscode}
        />
      )}

      {gateMode === "auctioneer" && (
        <PasscodeGate
          title="AUCTIONEER ACCESS"
          onSuccess={handleAuctioneerSuccess}
          onCancel={() => setGateMode(null)}
          validatePasscode={validateAuctioneerPasscode}
        />
      )}

      {gateMode === "team_step1" && (
        <PasscodeGate
          title="TEAM ACCESS"
          onSuccess={handleTeamStep1Success}
          onCancel={() => setGateMode(null)}
          validatePasscode={validateAuctioneerPasscode}
        />
      )}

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
                  <span className="font-body text-txt-primary">{team.name}</span>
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
