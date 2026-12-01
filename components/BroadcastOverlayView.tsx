"use client";

import { useMemo } from "react";
import clsx from "clsx";
import { Gavel, Radio, Trophy, Users } from "lucide-react";
import { formatPrice } from "@/lib/formatPrice";
import { getActiveRoundInfo, getRoundMetas } from "@/lib/auctionRules";
import { normalizeImageUrl } from "@/lib/imageUrl";
import { PlayerPhoto, TeamLogo, TeamCardWatermark } from "@/components/AvatarMedia";
import CountdownTimer from "@/components/CountdownTimer";
import AuctionOutcomeOverlay, {
  type AuctionOutcome,
} from "@/components/AuctionOutcomeOverlay";
import type {
  AuctionSettings,
  AuctionState,
  Bid,
  BroadcastSettings,
  Player,
  Team,
} from "@/types";

interface BroadcastOverlayViewProps {
  broadcastSettings: BroadcastSettings;
  auctionState: AuctionState | null;
  auctionSettings: AuctionSettings | null;
  currentPlayer: Player | null;
  bids: Bid[];
  teams: Team[];
  allPlayers: Player[];
  outcome: AuctionOutcome | null;
  compactPreview?: boolean;
}

export default function BroadcastOverlayView({
  broadcastSettings,
  auctionState,
  auctionSettings,
  currentPlayer,
  bids,
  teams,
  allPlayers,
  outcome,
  compactPreview = false,
}: BroadcastOverlayViewProps) {
  const isMinimal = broadcastSettings.overlay_theme === "minimal_bar";
  const isFullCard = broadcastSettings.overlay_theme === "full_card";
  const roundInfo = getActiveRoundInfo(auctionState, auctionSettings);
  const roundMetas = getRoundMetas(auctionSettings);

  const highestTeam = useMemo(
    () => teams.find((t) => t.id === auctionState?.current_highest_team_id) ?? null,
    [teams, auctionState?.current_highest_team_id]
  );

  const soldCount = useMemo(
    () => allPlayers.filter((p) => p.status === "sold").length,
    [allPlayers]
  );
  const unsoldCount = useMemo(
    () => allPlayers.filter((p) => p.status === "unsold").length,
    [allPlayers]
  );

  const teamSquadCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of allPlayers) {
      if (p.status === "sold" && p.sold_to) {
        counts.set(p.sold_to, (counts.get(p.sold_to) ?? 0) + 1);
      }
    }
    return counts;
  }, [allPlayers]);

  const topSale = useMemo(() => {
    const sold = allPlayers.filter((p) => p.status === "sold" && (p.sold_price ?? 0) > 0);
    if (sold.length === 0) return null;
    return sold.reduce((best, p) =>
      (p.sold_price ?? 0) > (best.sold_price ?? 0) ? p : best
    );
  }, [allPlayers]);

  const sponsorLogo = normalizeImageUrl(broadcastSettings.sponsor_logo_url);
  const showSponsorCard =
    broadcastSettings.show_sponsor &&
    Boolean(broadcastSettings.sponsor_name || broadcastSettings.sponsor_tagline || sponsorLogo);

  const statItems = currentPlayer
    ? ([
        ["matches", "MAT"],
        ["runs", "RUNS"],
        ["batting_average", "AVG"],
        ["strike_rate", "SR"],
        ["highest_score", "HS"],
        ["wickets", "WKTS"],
        ["economy", "ECON"],
        ["best_bowling", "BEST"],
      ] as const).filter(([key]) => {
        const val = currentPlayer.stats?.[key];
        return val !== null && val !== undefined && String(val).trim() !== "";
      })
    : [];

  return (
    <div
      className={clsx(
        "relative w-full h-full flex flex-col justify-between overflow-hidden select-none text-white",
        isMinimal
          ? "bg-transparent"
          : "bg-surface-primary border-t-4 border-t-gold"
      )}
    >
      <AuctionOutcomeOverlay outcome={outcome} />

      {/* Top Broadcast Bug & Sponsor */}
      <header
        className={clsx(
          "flex items-center justify-between gap-4 px-5 py-3 shrink-0",
          isMinimal
            ? "bg-surface-primary/85 backdrop-blur-md border-b border-gold/40"
            : "bg-surface-secondary/95 border-b border-border"
        )}
      >
        <div className="flex items-center gap-3 min-w-0">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-red-600 text-white text-xs font-bold tracking-wider shrink-0">
            <Radio size={13} /> LIVE
          </span>
          <h1
            className={clsx(
              "font-display tracking-wider text-gold leading-none truncate",
              compactPreview ? "text-xl" : "text-2xl sm:text-3xl"
            )}
          >
            TCL ALIRAJPUR
          </h1>
          {broadcastSettings.show_round_banner && (
            <span className="px-3 py-1 rounded-full bg-gold/20 border border-gold/40 text-gold text-xs font-bold truncate">
              {roundInfo.title}
            </span>
          )}
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {showSponsorCard && (
            <div className="flex items-center gap-2.5 px-3 py-1.5 rounded-xl bg-surface-card/95 border border-gold/40">
              {sponsorLogo && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={sponsorLogo}
                  alt={broadcastSettings.sponsor_name ?? "Sponsor"}
                  className="h-8 w-auto max-w-[96px] object-contain rounded"
                />
              )}
              <div className="text-right">
                {broadcastSettings.sponsor_name && (
                  <p className="font-display text-sm tracking-wider text-gold leading-none">
                    {broadcastSettings.sponsor_name}
                  </p>
                )}
                {broadcastSettings.sponsor_tagline && (
                  <p className="text-[11px] text-slate-200 leading-tight mt-0.5">
                    {broadcastSettings.sponsor_tagline}
                  </p>
                )}
              </div>
            </div>
          )}

          {!isMinimal && (
            <div className="hidden sm:flex items-center gap-2 text-xs font-mono font-bold">
              <span className="px-2.5 py-1 rounded-lg bg-surface-card border border-border text-slate-200">
                SOLD <span className="text-accent-green">{soldCount}</span>/{allPlayers.length}
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-surface-card border border-border text-slate-200">
                LEFT <span className="text-gold">{unsoldCount}</span>
              </span>
            </div>
          )}
        </div>
      </header>

      {/* Main Broadcast Stage by Mode */}
      <main
        className={clsx(
          "flex-1 min-h-0 flex flex-col justify-center",
          isMinimal ? "justify-end p-4" : "p-4 sm:p-5"
        )}
      >
        {broadcastSettings.broadcast_mode === "standby" ? (
          <div className="mx-auto max-w-3xl w-full bg-surface-card/95 border border-gold/40 border-t-4 border-t-gold rounded-2xl p-8 text-center shadow-2xl space-y-4">
            <Gavel size={56} className="mx-auto text-gold opacity-70" />
            <h2 className="font-display text-3xl sm:text-5xl tracking-wider text-white">
              {broadcastSettings.standby_title || "LIVE AUCTION BROADCAST STARTING SOON"}
            </h2>
            <p className="text-sm sm:text-base font-semibold text-slate-200 uppercase tracking-[0.2em]">
              {roundInfo.title} • {soldCount} Sold • {unsoldCount} Unsold
            </p>
          </div>
        ) : broadcastSettings.broadcast_mode === "intermission" ? (
          <div className="mx-auto max-w-4xl w-full bg-surface-card/95 border border-border border-t-4 border-t-gold rounded-2xl p-6 sm:p-8 shadow-2xl space-y-6">
            <div className="text-center">
              <p className="text-xs font-bold uppercase tracking-[0.25em] text-gold mb-1">
                BROADCAST INTERMISSION
              </p>
              <h2 className="font-display text-3xl sm:text-5xl tracking-wider text-white">
                AUCTION RECAP & BREAK
              </h2>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="bg-surface-secondary border border-border rounded-xl p-4 text-center">
                <p className="text-xs font-bold uppercase text-slate-300">Players Sold</p>
                <p className="font-mono text-3xl font-extrabold text-accent-green mt-1">
                  {soldCount} / {allPlayers.length}
                </p>
              </div>
              <div className="bg-surface-secondary border border-border rounded-xl p-4 text-center">
                <p className="text-xs font-bold uppercase text-slate-300">Remaining</p>
                <p className="font-mono text-3xl font-extrabold text-gold mt-1">
                  {unsoldCount}
                </p>
              </div>
              <div className="bg-surface-secondary border border-border rounded-xl p-4 text-center">
                <p className="text-xs font-bold uppercase text-slate-300 flex items-center justify-center gap-1">
                  <Trophy size={13} className="text-gold" /> Top Buy
                </p>
                <p className="font-mono text-2xl font-extrabold text-white mt-1 truncate">
                  {topSale ? formatPrice(topSale.sold_price ?? 0) : "—"}
                </p>
                {topSale && (
                  <p className="text-xs text-gold font-medium truncate">{topSale.name}</p>
                )}
              </div>
            </div>
          </div>
        ) : broadcastSettings.broadcast_mode === "squad_showcase" ? (
          <div className="h-full flex flex-col justify-center">
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-display text-2xl tracking-wider text-gold flex items-center gap-2">
                <Users size={20} /> FRANCHISE PURSES & SQUADS
              </h2>
              <span className="text-xs sm:text-sm font-mono font-semibold text-slate-200">
                {teams.length} Teams
              </span>
            </div>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              {teams.map((team) => {
                const count = teamSquadCounts.get(team.id) ?? 0;
                const maxP = auctionSettings?.max_players_per_team;
                return (
                  <div
                    key={team.id}
                    className="relative overflow-hidden bg-surface-card/95 border border-border rounded-xl p-3.5 flex flex-col justify-between min-h-[115px]"
                  >
                    <TeamCardWatermark src={team.logo_url} name={team.name} />
                    <div className="relative z-10 flex items-center gap-2">
                      <div
                        className="w-1.5 h-7 rounded-full shrink-0"
                        style={{ backgroundColor: team.primary_color }}
                      />
                      <p className="font-display text-lg tracking-wide font-bold text-white truncate drop-shadow-[0_2px_4px_rgba(0,0,0,0.95)]">
                        {team.name}
                      </p>
                    </div>
                    <div className="relative z-10 flex items-baseline justify-between mt-3">
                      <div>
                        <p className="text-[10px] font-bold uppercase text-slate-200">Purse</p>
                        <p className="font-mono text-xl font-extrabold text-gold drop-shadow-[0_2px_4px_rgba(0,0,0,0.95)]">
                          {formatPrice(team.budget_remaining)}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-[10px] font-bold uppercase text-slate-200">Squad</p>
                        <p className="font-mono text-xl font-extrabold text-white drop-shadow-[0_2px_4px_rgba(0,0,0,0.95)]">
                          {count}
                          {maxP ? <span className="text-sm text-slate-200">/{maxP}</span> : null}
                        </p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : broadcastSettings.broadcast_mode === "round_summary" ? (
          <div className="mx-auto max-w-5xl w-full bg-surface-card/95 border border-border border-t-4 border-t-gold rounded-2xl p-6 space-y-4">
            <h2 className="font-display text-2xl sm:text-3xl tracking-wider text-gold">
              TCL AUCTION ROUNDS ROADMAP
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-5 gap-3">
              {roundMetas.map((meta) => {
                const isActive = meta.round === roundInfo.displayRound;
                const isDone = meta.round < roundInfo.displayRound;
                return (
                  <div
                    key={meta.round}
                    className={clsx(
                      "rounded-xl border p-3.5 space-y-1.5",
                      isActive
                        ? "border-gold bg-gold/15"
                        : isDone
                          ? "border-accent-green/50 bg-accent-green/10"
                          : "border-border bg-surface-secondary/70"
                    )}
                  >
                    <p className="font-display text-lg text-gold">{meta.shortTitle}</p>
                    <p className="text-xs font-mono font-bold text-white">{meta.countLabel}</p>
                    <p className="text-xs text-slate-200 leading-relaxed">{meta.rule}</p>
                  </div>
                );
              })}
            </div>
          </div>
        ) : isMinimal ? (
          /* Minimal OBS Lower-Third Bar over Video */
          broadcastSettings.show_player_card && currentPlayer ? (
            <div className="bg-surface-primary/90 backdrop-blur-md border border-gold/50 border-l-4 border-l-gold rounded-2xl px-5 py-3.5 flex items-center justify-between gap-4 flex-wrap shadow-2xl">
              <div className="flex items-center gap-4 min-w-0">
                <PlayerPhoto
                  src={currentPlayer.photo_url}
                  alt={currentPlayer.name}
                  className="w-16 h-16 rounded-xl border border-gold/40 shrink-0"
                  iconSize={28}
                />
                <div className="min-w-0">
                  <p className="font-display text-2xl sm:text-3xl font-bold text-white leading-none truncate">
                    {currentPlayer.name}
                  </p>
                  <p className="text-xs sm:text-sm font-semibold text-gold mt-1">
                    {currentPlayer.role} • Base {formatPrice(currentPlayer.base_price)}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-5 shrink-0">
                {broadcastSettings.show_timer && auctionSettings?.timer_enabled && (
                  <CountdownTimer timerExpiresAt={auctionState?.timer_expires_at} />
                )}
                <div className="text-right">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
                    Current Bid
                  </p>
                  <p className="font-mono text-3xl font-extrabold text-gold leading-none">
                    {formatPrice(auctionState?.current_highest_bid ?? 0)}
                  </p>
                  <p className="text-xs font-semibold text-white mt-1">
                    {highestTeam ? highestTeam.name : "Opening Bid"}
                  </p>
                </div>
              </div>
            </div>
          ) : null
        ) : (
          /* Standard Live Auction Broadcast Stage */
          <div className="h-full flex flex-col justify-between gap-3">
            {broadcastSettings.show_player_card && currentPlayer ? (
              <div
                className={clsx(
                  "flex-1 min-h-0 bg-surface-card border border-border border-t-4 border-t-gold rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-4",
                  isFullCard && "shadow-2xl"
                )}
              >
                <div className="flex items-start justify-between gap-4 flex-wrap">
                  <div className="flex items-start gap-4 sm:gap-5 min-w-0 flex-1">
                    <PlayerPhoto
                      src={currentPlayer.photo_url}
                      alt={currentPlayer.name}
                      fallbackText="PLAYER PHOTO"
                      className="w-28 h-36 sm:w-36 sm:h-44 rounded-xl border-2 border-gold/50 shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold uppercase tracking-[0.2em] text-gold mb-1">
                        ON THE BLOCK
                      </p>
                      <h2 className="font-display text-3xl sm:text-5xl font-bold text-white leading-tight truncate">
                        {currentPlayer.name}
                      </h2>
                      <div className="flex items-center gap-2.5 flex-wrap mt-1.5">
                        <span className="font-display text-lg sm:text-xl text-gold uppercase font-bold">
                          {currentPlayer.role}
                        </span>
                        {currentPlayer.category && (
                          <span className="px-2.5 py-0.5 rounded-full bg-gold/20 text-gold text-xs font-semibold">
                            {currentPlayer.category}
                          </span>
                        )}
                      </div>
                      {statItems.length > 0 && (
                        <div className="grid grid-cols-4 gap-2 mt-3">
                          {statItems.slice(0, 8).map(([key, label]) => (
                            <div
                              key={key}
                              className="bg-surface-secondary border border-border rounded-lg px-2.5 py-1.5"
                            >
                              <p className="text-[10px] font-bold uppercase text-slate-300">
                                {label}
                              </p>
                              <p className="font-mono text-base sm:text-lg font-extrabold text-white">
                                {String(currentPlayer.stats?.[key])}
                              </p>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-col items-end gap-2.5 shrink-0">
                    <div className="bg-surface-secondary border border-border rounded-xl px-4 py-2.5 text-right min-w-[150px]">
                      <p className="text-[11px] font-bold uppercase text-slate-300">Base Price</p>
                      <p className="font-mono text-2xl font-extrabold text-gold">
                        {formatPrice(currentPlayer.base_price)}
                      </p>
                    </div>
                    {broadcastSettings.show_timer && auctionSettings?.timer_enabled && (
                      <CountdownTimer timerExpiresAt={auctionState?.timer_expires_at} />
                    )}
                  </div>
                </div>

                {/* Bid Strip */}
                <div className="bg-surface-secondary border border-border border-l-4 border-l-gold rounded-xl px-4 py-3 flex items-center justify-between gap-4 flex-wrap">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wider text-slate-300">
                      Current Highest Bid
                    </p>
                    <p className="font-mono text-3xl sm:text-4xl font-extrabold text-gold leading-tight">
                      {formatPrice(auctionState?.current_highest_bid ?? 0)}
                    </p>
                  </div>

                  {highestTeam ? (
                    <div className="flex items-center gap-3 bg-surface-card border border-gold/40 rounded-xl px-4 py-2">
                      <TeamLogo
                        src={highestTeam.logo_url}
                        name={highestTeam.name}
                        color={highestTeam.primary_color}
                        size="md"
                      />
                      <div>
                        <p className="text-[10px] font-bold uppercase text-slate-300">
                          Leading Team
                        </p>
                        <p className="font-display text-2xl font-bold text-white leading-none">
                          {highestTeam.name}
                        </p>
                      </div>
                    </div>
                  ) : (
                    <p className="text-sm font-semibold text-slate-200">
                      Opening Bid — Waiting for Teams
                    </p>
                  )}

                  {broadcastSettings.show_recent_bids && bids.length > 0 && (
                    <div className="hidden md:flex flex-col items-end text-xs space-y-0.5">
                      <span className="text-[10px] font-bold uppercase text-slate-300">
                        Recent Bids
                      </span>
                      {bids.slice(0, 2).map((b) => {
                        const bt = teams.find((t) => t.id === b.team_id);
                        return (
                          <div key={b.id} className="flex items-center gap-2">
                            <span className="text-slate-200">{bt?.name ?? "Team"}</span>
                            <span className="font-mono font-bold text-gold">
                              {formatPrice(b.amount)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center bg-surface-card border border-border rounded-2xl p-8 text-center">
                <Gavel size={48} className="mb-3 text-gold opacity-40" />
                <p className="font-display text-3xl tracking-wider text-white">
                  {auctionState?.status === "paused"
                    ? "AUCTION PAUSED"
                    : auctionState?.status === "completed"
                      ? "AUCTION COMPLETE"
                      : "WAITING FOR NEXT PLAYER"}
                </p>
                <p className="text-sm text-slate-200 mt-1">{roundInfo.title}</p>
              </div>
            )}

            {/* Bottom Compact Team Purses Strip */}
            {broadcastSettings.show_team_strip && teams.length > 0 && (
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2 shrink-0">
                {teams.map((team) => {
                  const count = teamSquadCounts.get(team.id) ?? 0;
                  const maxP = auctionSettings?.max_players_per_team;
                  const isLead = team.id === auctionState?.current_highest_team_id;
                  return (
                    <div
                      key={team.id}
                      className={clsx(
                        "relative overflow-hidden rounded-lg border px-2.5 py-2 bg-surface-card",
                        isLead ? "border-gold" : "border-border"
                      )}
                    >
                      <TeamCardWatermark src={team.logo_url} name={team.name} />
                      <div className="relative z-10">
                        <p className="text-xs font-bold text-white truncate drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]">
                          {team.name}
                        </p>
                        <div className="flex items-baseline justify-between mt-1">
                          <span className="font-mono text-xs font-extrabold text-gold drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]">
                            {formatPrice(team.budget_remaining)}
                          </span>
                          <span className="font-mono text-[11px] font-bold text-slate-200 drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]">
                            {count}
                            {maxP ? `/${maxP}` : ""}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </main>

      {/* Bottom Broadcast Ticker */}
      {broadcastSettings.ticker_text && (
        <footer
          className={clsx(
            "shrink-0 px-5 py-2 text-xs font-semibold tracking-wider uppercase flex items-center justify-between",
            isMinimal
              ? "bg-surface-primary/90 border-t border-gold/40 text-gold"
              : "bg-surface-secondary border-t border-border text-gold"
          )}
        >
          <span className="truncate">{broadcastSettings.ticker_text}</span>
          <span className="text-slate-300 font-mono text-[11px] shrink-0 ml-4">
            {roundInfo.shortTitle}
          </span>
        </footer>
      )}
    </div>
  );
}
