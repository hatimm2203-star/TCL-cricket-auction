"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import { useAuctionState } from "@/lib/useAuctionState";
import { useAuctionOutcome } from "@/lib/useAuctionOutcome";
import { formatPrice } from "@/lib/formatPrice";
import { getActiveRoundInfo, getTeamRoundRestriction } from "@/lib/auctionRules";
import CountdownTimer from "@/components/CountdownTimer";
import { PlayerPhoto, TeamLogo, TeamCardWatermark } from "@/components/AvatarMedia";
import AuctionOutcomeOverlay from "@/components/AuctionOutcomeOverlay";
import type { Player } from "@/types";
import { Gavel, Maximize2, Minimize2, Users } from "lucide-react";
import clsx from "clsx";

const DISPLAY_STAT_FIELDS = [
  ["matches", "Matches"],
  ["runs", "Runs"],
  ["batting_average", "Batting Avg"],
  ["strike_rate", "Strike Rate"],
  ["highest_score", "High Score"],
  ["fifties", "50s"],
  ["hundreds", "100s"],
  ["wickets", "Wickets"],
  ["bowling_average", "Bowling Avg"],
  ["economy", "Economy"],
  ["best_bowling", "Best Bowling"],
  ["catches", "Catches"],
] as const;

export default function ProjectorDisplayPage() {
  const { auctionState, settings, currentPlayer, bids, teams, isLoading } = useAuctionState();
  const { outcome } = useAuctionOutcome(auctionState?.current_player_id, teams);
  const [allPlayers, setAllPlayers] = useState<Player[]>([]);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const fetchAllPlayers = useCallback(async () => {
    const { data } = await supabase
      .from("players")
      .select("id, role, status, sold_to, sold_price, auction_round");
    if (data) setAllPlayers(data as Player[]);
  }, []);

  useEffect(() => {
    fetchAllPlayers();
    const interval = setInterval(fetchAllPlayers, 2000);
    return () => clearInterval(interval);
  }, [fetchAllPlayers]);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  const toggleFullscreen = async () => {
    if (!document.fullscreenElement) {
      await document.documentElement.requestFullscreen?.();
    } else {
      await document.exitFullscreen?.();
    }
  };

  const teamSquadCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of allPlayers) {
      if (p.status === "sold" && p.sold_to) {
        counts.set(p.sold_to, (counts.get(p.sold_to) ?? 0) + 1);
      }
    }
    return counts;
  }, [allPlayers]);

  const soldCount = useMemo(
    () => allPlayers.filter((p) => p.status === "sold").length,
    [allPlayers]
  );
  const remainingCount = useMemo(
    () => allPlayers.filter((p) => p.status === "unsold").length,
    [allPlayers]
  );

  const highestTeam = teams.find((t) => t.id === auctionState?.current_highest_team_id);
  const roundInfo = getActiveRoundInfo(auctionState, settings);
  const roundCapBadge =
    !roundInfo.isUnsoldRound && roundInfo.maxPerTeam > 0
      ? `Max ${roundInfo.maxPerTeam} ${
          roundInfo.roleFilter === "Any"
            ? "Player"
            : roundInfo.roleFilter
        }${roundInfo.maxPerTeam > 1 ? "s" : ""}/Team`
      : null;

  if (isLoading) {
    return (
      <div className="broadcast-dark-stage min-h-screen flex items-center justify-center bg-surface-primary">
        <div className="skeleton w-96 h-64 rounded-2xl" />
      </div>
    );
  }

  return (
    <div className="broadcast-dark-stage min-h-screen xl:h-screen xl:overflow-hidden flex flex-col bg-surface-primary text-txt-primary relative z-10 border-t-4 border-t-gold">
      <AuctionOutcomeOverlay outcome={outcome} />

      {/* Top Broadcast Bar */}
      <header className="shrink-0 bg-surface-secondary/95 border-b border-border px-5 py-2.5">
        <div className="max-w-[1920px] mx-auto flex items-center justify-between gap-4 flex-wrap">
          <div className="flex items-center gap-3.5 flex-wrap">
            <h1 className="font-display text-3xl xl:text-4xl text-gold tracking-wider leading-none">
              TCL ALIRAJPUR
            </h1>
            <span className="text-xs sm:text-sm font-medium uppercase tracking-[0.18em] text-slate-200 hidden sm:inline">
              • Live Auction Projector
            </span>
            <span
              className={clsx(
                "px-3 py-1 rounded-full text-xs sm:text-sm font-bold tracking-wider",
                auctionState?.status === "live"
                  ? "bg-accent-green/25 text-accent-green border border-accent-green/40"
                  : auctionState?.status === "paused"
                    ? "bg-yellow-500/20 text-yellow-300 border border-yellow-500/40"
                    : auctionState?.status === "completed"
                      ? "bg-accent-blue/25 text-blue-300 border border-accent-blue/40"
                      : "bg-slate-700/60 text-slate-200"
              )}
            >
              {auctionState?.status === "live"
                ? "LIVE"
                : auctionState?.status?.toUpperCase()}
            </span>
            <span className="px-3 py-1 rounded-full text-xs sm:text-sm font-bold bg-gold/20 text-gold border border-gold/40">
              {roundInfo.title}
            </span>
            {roundCapBadge && (
              <span className="px-3 py-1 rounded-full text-xs sm:text-sm font-semibold bg-accent-blue/25 text-blue-200 border border-accent-blue/40 hidden md:inline">
                {roundCapBadge}
              </span>
            )}
          </div>

          <div className="flex items-center gap-3 text-sm">
            <span className="px-3 py-1 rounded-lg bg-surface-card border border-border font-mono font-semibold text-slate-200">
              Sold: <span className="text-accent-green font-bold">{soldCount}</span> / {allPlayers.length}
            </span>
            <span className="px-3 py-1 rounded-lg bg-surface-card border border-border font-mono font-semibold text-slate-200">
              Left: <span className="text-gold font-bold">{remainingCount}</span>
            </span>
            <button
              type="button"
              onClick={toggleFullscreen}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border bg-surface-card text-slate-200 hover:text-gold hover:border-gold transition-colors text-xs sm:text-sm font-medium"
              title="Toggle Fullscreen"
            >
              {isFullscreen ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
              <span className="hidden sm:inline">{isFullscreen ? "Exit Fullscreen" : "Fullscreen"}</span>
            </button>
            <Link
              href="/"
              className="text-slate-200 hover:text-gold px-2 py-1 text-sm font-medium transition-colors"
            >
              Home
            </Link>
          </div>
        </div>
      </header>

      {/* Main 16:9 Landscape Stage */}
      <main className="flex-1 min-h-0 max-w-[1920px] w-full mx-auto p-3.5 lg:p-4 grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left: Active Player Full Profile & Bidding */}
        <section className="lg:col-span-7 flex flex-col min-h-0">
          {currentPlayer ? (
            <div className="flex-1 min-h-0 flex flex-col justify-between bg-surface-card border border-border border-t-4 border-t-gold rounded-2xl p-4 xl:p-5 animate-slide-up overflow-y-auto xl:overflow-hidden">
              {/* Top Card Meta */}
              <div>
                <div className="flex items-center justify-between text-xs sm:text-sm font-bold uppercase tracking-[0.18em] text-gold mb-3">
                  <span>TCL • PLAYER AUCTION</span>
                  <span className="font-mono text-slate-200">
                    {currentPlayer.queue_order != null
                      ? `PLAYER ${String(currentPlayer.queue_order).padStart(2, "0")} / ${allPlayers.length || 64}`
                      : "ON THE BLOCK"}
                  </span>
                </div>

                {/* Player Header + Base Price + Timer */}
                <div className="flex items-start justify-between gap-4 flex-wrap xl:flex-nowrap mb-4">
                  <div className="flex items-start gap-5 min-w-0 flex-1">
                    <PlayerPhoto
                      src={currentPlayer.photo_url}
                      alt={currentPlayer.name}
                      fallbackText="PLAYER PHOTO"
                      className="w-36 h-44 xl:w-48 xl:h-56 rounded-2xl border-2 border-gold/50 shadow-lg shrink-0"
                      iconSize={48}
                    />
                    <div className="min-w-0 flex-1">
                      <h2 className="font-display text-4xl sm:text-5xl xl:text-6xl font-bold tracking-wide text-white leading-tight mb-2 truncate">
                        {currentPlayer.name}
                      </h2>
                      <div className="flex items-center gap-2.5 flex-wrap mb-2.5">
                        <span className="font-display text-xl xl:text-2xl tracking-wider text-gold uppercase font-bold">
                          {currentPlayer.role}
                        </span>
                        {currentPlayer.category && (
                          <span className="px-3 py-0.5 rounded-full bg-gold/20 text-gold border border-gold/30 text-xs sm:text-sm font-semibold">
                            {currentPlayer.category}
                          </span>
                        )}
                        {currentPlayer.country && (
                          <span className="text-sm font-medium text-slate-200">
                            • {currentPlayer.country}
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm sm:text-base text-slate-200">
                        {currentPlayer.batting_style && (
                          <span>
                            Bat: <span className="text-white font-semibold">{currentPlayer.batting_style}</span>
                          </span>
                        )}
                        {currentPlayer.bowling_style && (
                          <span>
                            Bowl: <span className="text-white font-semibold">{currentPlayer.bowling_style}</span>
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <div className="bg-surface-secondary border border-border rounded-xl px-4 py-3 min-w-[160px]">
                      <p className="text-xs font-bold uppercase tracking-wider text-slate-300">
                        Base Price
                      </p>
                      <p className="font-mono text-3xl xl:text-4xl font-extrabold text-gold leading-tight mt-0.5">
                        {formatPrice(currentPlayer.base_price)}
                      </p>
                      <p className="text-xs uppercase tracking-wider text-red-400 font-bold mt-1">
                        Status: {currentPlayer.status.replace("_", " ")}
                      </p>
                    </div>
                    {settings?.timer_enabled && (
                      <CountdownTimer timerExpiresAt={auctionState?.timer_expires_at} />
                    )}
                  </div>
                </div>

                {/* Player Statistics Grid */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 mb-3.5">
                  {DISPLAY_STAT_FIELDS.map(([key, label], idx) => {
                    const rawValue = currentPlayer.stats?.[key];
                    const hasValue =
                      rawValue !== null &&
                      rawValue !== undefined &&
                      String(rawValue).trim() !== "";
                    return (
                      <div
                        key={key}
                        className={clsx(
                          "bg-surface-secondary border border-border rounded-xl px-3.5 py-2 border-l-4",
                          idx % 2 === 0 ? "border-l-accent-blue" : "border-l-gold"
                        )}
                      >
                        <p className="text-xs font-bold uppercase tracking-wider text-slate-300 truncate">
                          {label}
                        </p>
                        <p
                          className={clsx(
                            "font-mono text-2xl xl:text-3xl font-extrabold mt-0.5 leading-tight",
                            hasValue ? "text-white" : "text-slate-400"
                          )}
                        >
                          {hasValue ? String(rawValue) : "—"}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Current Bid & Leading Team Banner */}
              <div className="bg-surface-secondary border border-border border-l-4 border-l-gold rounded-xl px-5 py-3.5 flex items-center justify-between gap-4 flex-wrap">
                <div>
                  <p className="text-xs sm:text-sm font-bold uppercase tracking-wider text-slate-300">
                    Current Highest Bid
                  </p>
                  <p
                    className="font-mono text-4xl xl:text-5xl font-extrabold text-gold animate-bid-pulse leading-tight"
                    key={auctionState?.current_highest_bid}
                  >
                    {formatPrice(auctionState?.current_highest_bid ?? 0)}
                  </p>
                </div>

                <div className="flex items-center gap-3">
                  {highestTeam ? (
                    <div className="flex items-center gap-3 bg-surface-card border border-gold/50 rounded-xl px-4 py-2.5">
                      <TeamLogo
                        src={highestTeam.logo_url}
                        name={highestTeam.name}
                        color={highestTeam.primary_color}
                        size="md"
                      />
                      <div>
                        <p className="text-xs font-bold uppercase tracking-wider text-slate-300">
                          Highest Bidder
                        </p>
                        <p className="font-display text-2xl xl:text-3xl font-bold tracking-wider text-white leading-none mt-0.5">
                          {highestTeam.name}
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div className="text-right">
                      <p className="text-xs font-bold uppercase tracking-wider text-slate-300">
                        Bid By
                      </p>
                      <p className="text-base sm:text-lg font-semibold text-slate-200">
                        Opening Bid — Waiting for Teams
                      </p>
                    </div>
                  )}
                </div>

                {bids.length > 0 && (
                  <div className="hidden xl:flex flex-col items-end text-sm space-y-1">
                    <span className="text-xs font-bold uppercase tracking-wider text-slate-300">
                      Recent Bids
                    </span>
                    {bids.slice(0, 2).map((b) => {
                      const bt = teams.find((t) => t.id === b.team_id);
                      return (
                        <div key={b.id} className="flex items-center gap-2">
                          <span className="text-slate-200 font-medium">{bt?.name ?? "Team"}</span>
                          <span className="font-mono font-bold text-gold">{formatPrice(b.amount)}</span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center bg-surface-card border border-border border-t-4 border-t-gold rounded-2xl p-12 text-center">
              <Gavel size={72} className="mb-4 text-gold opacity-40" />
              <p className="font-display text-4xl xl:text-5xl font-bold tracking-wider text-white mb-2">
                {auctionState?.status === "setup"
                  ? "AUCTION STARTING SOON"
                  : auctionState?.status === "paused"
                    ? "AUCTION PAUSED"
                    : auctionState?.status === "completed"
                      ? "AUCTION COMPLETE"
                      : "WAITING FOR NEXT PLAYER"}
              </p>
              <p className="text-base font-semibold text-slate-200 uppercase tracking-[0.18em]">
                TCL Alirajpur • {roundInfo.title}
              </p>
            </div>
          )}
        </section>

        {/* Right: All Teams Purse & Player Count (2x4 grid on 16:9) */}
        <section className="lg:col-span-5 flex flex-col min-h-0">
          <div className="flex items-center justify-between mb-2 shrink-0">
            <h2 className="font-display text-2xl font-bold tracking-wider text-gold flex items-center gap-2">
              <Users size={20} /> TEAM PURSES & SQUADS
            </h2>
            <span className="text-sm font-semibold text-slate-200 font-mono">
              {teams.length} Teams{settings ? ` · Max ${settings.max_players_per_team} Players` : ""}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 flex-1 min-h-0 auto-rows-fr">
            {teams.map((team) => {
              const squadCount = teamSquadCounts.get(team.id) ?? 0;
              const maxPlayers = settings?.max_players_per_team;
              const remainingPct =
                team.budget > 0
                  ? Math.max(0, Math.min(100, (team.budget_remaining / team.budget) * 100))
                  : 0;
              const isLeading = team.id === auctionState?.current_highest_team_id;
              const restriction = getTeamRoundRestriction(
                team.id,
                roundInfo.roleFilter === "Any" ? undefined : roundInfo.roleFilter,
                allPlayers,
                auctionState,
                settings
              );
              const isRoundCapped = restriction.blocked;

              return (
                <div
                  key={team.id}
                  className={clsx(
                    "relative overflow-hidden bg-surface-card border rounded-xl p-3.5 flex flex-col justify-between transition-all",
                    isLeading ? "border-gold animate-gold-glow" : "border-border"
                  )}
                >
                  <TeamCardWatermark src={team.logo_url} name={team.name} />

                  <div className="relative z-10 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className="w-1.5 h-8 rounded-full shrink-0"
                        style={{ backgroundColor: team.primary_color }}
                      />
                      <div className="min-w-0">
                        <h3 className="font-display text-xl xl:text-2xl font-bold tracking-wide text-white truncate leading-tight drop-shadow-[0_2px_4px_rgba(0,0,0,0.95)]">
                          {team.name}
                        </h3>
                        {team.captain_name && (
                          <p className="text-xs sm:text-sm font-medium text-slate-200 truncate drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]">
                            Capt: {team.captain_name}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {isRoundCapped && (
                        <span className="px-2 py-0.5 rounded-full bg-surface-primary/90 border border-accent-red/60 text-red-400 text-xs font-bold uppercase tracking-wider">
                          R{roundInfo.displayRound} Cap
                        </span>
                      )}
                      {isLeading && (
                        <span className="px-2.5 py-0.5 rounded-full bg-surface-primary/90 border border-gold/60 text-gold text-xs font-bold uppercase tracking-wider">
                          Leading
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="relative z-10 mt-2 space-y-1.5">
                    <div className="flex items-baseline justify-between gap-2">
                      <div>
                        <p className="text-xs font-bold uppercase tracking-wider text-slate-200 drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]">
                          Purse Left
                        </p>
                        <p className="font-mono text-2xl xl:text-3xl font-extrabold text-gold leading-tight drop-shadow-[0_2px_4px_rgba(0,0,0,0.95)]">
                          {formatPrice(team.budget_remaining)}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-xs font-bold uppercase tracking-wider text-slate-200 drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]">
                          Players
                        </p>
                        <p className="font-mono text-2xl xl:text-3xl font-extrabold text-white leading-tight drop-shadow-[0_2px_4px_rgba(0,0,0,0.95)]">
                          {squadCount}
                          {maxPlayers ? (
                            <span className="text-base text-slate-200 font-semibold">
                              /{maxPlayers}
                            </span>
                          ) : null}
                        </p>
                      </div>
                    </div>

                    <div className="h-2 bg-surface-primary/90 rounded-full overflow-hidden border border-white/10">
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{
                          width: `${remainingPct}%`,
                          backgroundColor: team.primary_color || "#f5b400",
                        }}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </main>
    </div>
  );
}
