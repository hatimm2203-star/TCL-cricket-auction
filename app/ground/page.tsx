"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Maximize2, Monitor } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useLiveMatches } from "@/lib/useLiveMatchData";
import GroundScorecardView from "@/components/GroundScorecardView";
import type { GroundDisplayMode, Player, Team } from "@/types";

interface GroundSettingsPayload {
  ground_width: number;
  ground_height: number;
  ground_mode: GroundDisplayMode;
  show_sponsor: boolean;
  sponsor_name: string | null;
  sponsor_tagline: string | null;
  sponsor_logo_url: string | null;
  ticker_text: string | null;
}

const DEFAULT_GROUND: GroundSettingsPayload = {
  ground_width: 800,
  ground_height: 600,
  ground_mode: "stadium_scorecard",
  show_sponsor: false,
  sponsor_name: null,
  sponsor_tagline: null,
  sponsor_logo_url: null,
  ticker_text: null,
};

function GroundScorecardInner() {
  const searchParams = useSearchParams();
  const wParam = Number(searchParams.get("w") || "");
  const hParam = Number(searchParams.get("h") || "");
  const modeParam = (searchParams.get("mode")?.trim() || "") as GroundDisplayMode | "";

  const { matches, innings, balls, featuredMatch } = useLiveMatches(1500);
  const [teams, setTeams] = useState<Team[]>([]);
  const [players, setPlayers] = useState<Player[]>([]);
  const [groundCfg, setGroundCfg] = useState<GroundSettingsPayload>(DEFAULT_GROUND);

  const [localWidth, setLocalWidth] = useState<number | null>(
    Number.isFinite(wParam) && wParam >= 320 ? wParam : null
  );
  const [localHeight, setLocalHeight] = useState<number | null>(
    Number.isFinite(hParam) && hParam >= 240 ? hParam : null
  );
  const [localMode, setLocalMode] = useState<GroundDisplayMode | null>(modeParam || null);
  const [showHoverControls, setShowHoverControls] = useState(false);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const revealHoverControls = useCallback(() => {
    setShowHoverControls(true);
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    hideTimerRef.current = setTimeout(() => {
      setShowHoverControls(false);
    }, 2500);
  }, []);

  useEffect(() => {
    return () => {
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    };
  }, []);

  const loadGroundData = useCallback(async () => {
    const [{ data: teamRows }, { data: playerRows }, { data: cfgData }] =
      await Promise.all([
        supabase.from("teams").select("*").order("name"),
        supabase
          .from("players")
          .select("id, name, role, status, sold_to, sold_price, auction_round, photo_url, stats"),
        supabase.rpc("get_ground_display_settings"),
      ]);
    if (teamRows) setTeams(teamRows as Team[]);
    if (playerRows) setPlayers(playerRows as Player[]);
    if (cfgData) {
      setGroundCfg({
        ...DEFAULT_GROUND,
        ...(cfgData as Partial<GroundSettingsPayload>),
      });
    }
  }, []);

  useEffect(() => {
    loadGroundData();
    const interval = setInterval(loadGroundData, 2000);
    return () => clearInterval(interval);
  }, [loadGroundData]);

  const effectiveW = localWidth ?? groundCfg.ground_width ?? 800;
  const effectiveH = localHeight ?? groundCfg.ground_height ?? 600;
  const effectiveMode = localMode ?? groundCfg.ground_mode ?? "stadium_scorecard";

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  };

  return (
    <div
      className="relative w-screen h-screen bg-[#050B18] overflow-hidden"
      onMouseMove={revealHoverControls}
      onMouseLeave={() => setShowHoverControls(false)}
    >
      <GroundScorecardView
        width={effectiveW}
        height={effectiveH}
        groundMode={effectiveMode}
        matches={matches}
        innings={innings}
        balls={balls}
        teams={teams}
        allPlayers={players}
        featuredMatch={featuredMatch}
        showSponsor={groundCfg.show_sponsor}
        sponsorName={groundCfg.sponsor_name}
        sponsorTagline={groundCfg.sponsor_tagline}
        sponsorLogoUrl={groundCfg.sponsor_logo_url}
        tickerText={groundCfg.ticker_text}
      />

      {/* Discreet Bottom-Right Floating Ratio & Fullscreen Bar on Hover */}
      <div
        className={`fixed bottom-2.5 right-2.5 z-50 flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-950/90 border border-gold/40 text-xs transition-opacity duration-200 ${
          showHoverControls ? "opacity-100" : "opacity-0 pointer-events-none"
        }`}
      >
        <Monitor size={13} className="text-gold" />
        <span className="font-mono text-gold font-bold mr-1">
          {effectiveW}×{effectiveH}
        </span>
        {(
          [
            [800, 600, "800×600"],
            [1024, 768, "1024×768"],
            [1280, 720, "1280×720"],
            [1920, 1080, "1080p"],
          ] as const
        ).map(([w, h, lbl]) => (
          <button
            key={lbl}
            type="button"
            onClick={() => {
              setLocalWidth(w);
              setLocalHeight(h);
            }}
            className="px-2 py-0.5 rounded border border-border hover:border-gold text-slate-200 hover:text-gold font-mono text-[11px]"
          >
            {lbl}
          </button>
        ))}
        <button
          type="button"
          onClick={() => {
            setLocalWidth(null);
            setLocalHeight(null);
            setLocalMode(null);
          }}
          className="px-2 py-0.5 rounded border border-border hover:border-sky-400 text-sky-300 font-mono text-[11px]"
          title="Sync ratio & mode from Broadcast Control Room"
        >
          Sync
        </button>
        <button
          type="button"
          onClick={toggleFullscreen}
          className="p-1 rounded border border-border hover:border-gold text-slate-200 hover:text-gold"
          title="Fullscreen"
        >
          <Maximize2 size={12} />
        </button>
      </div>
    </div>
  );
}

export default function GroundScorecardPage() {
  return (
    <Suspense
      fallback={
        <div className="w-screen h-screen bg-[#050B18] flex items-center justify-center text-amber-300 font-mono font-bold text-sm">
          Loading Live Ground Scorecard (800×600)...
        </div>
      }
    >
      <GroundScorecardInner />
    </Suspense>
  );
}
