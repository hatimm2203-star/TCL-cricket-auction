"use client";

import { useEffect, useMemo, useRef, useState } from "react";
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
import CricketScoringBroadcastLayer from "@/components/CricketScoringBroadcastLayer";
import type {
  AuctionSettings,
  AuctionState,
  Bid,
  BroadcastSettings,
  Player,
  ScoringBroadcastMode,
  Team,
} from "@/types";

const SCORING_BROADCAST_MODES: ReadonlySet<string> = new Set<ScoringBroadcastMode>([
  "live_scoring",
  "match_scorecard",
  "batting_stats",
  "bowling_stats",
  "commentary_feed",
  "points_table",
  "most_runs",
  "most_wickets",
  "mvp_leaderboard",
  "leaderboards",
  "player_card",
  "player_records",
  "match_results",
  "historical_stats",
  "match_summary",
  "wagon_wheel",
  "manhattan_graph",
  "worm_graph",
  "knockout_banner",
  "ai_custom",
]);

interface BroadcastOverlayViewProps {
  broadcastSettings: BroadcastSettings;
  auctionState: AuctionState | null;
  auctionSettings: AuctionSettings | null;
  currentPlayer: Player | null;
  bids: Bid[];
  teams: Team[];
  allPlayers: Player[];
  outcome: AuctionOutcome | null;
}

const CANVAS_WIDTH = 1920;
const CANVAS_HEIGHT = 1080;

// Solid dark navy card surfaces (never 100% transparent so text is readable over any OBS video)
const PANEL_BG = "rgba(11, 18, 34, 0.94)";
const INNER_TILE_BG = "rgba(20, 29, 49, 0.96)";

export default function BroadcastOverlayView({
  broadcastSettings,
  auctionState,
  auctionSettings,
  currentPlayer,
  bids,
  teams,
  allPlayers,
  outcome,
}: BroadcastOverlayViewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [viewport, setViewport] = useState({ scale: 1, left: 0, top: 0 });

  useEffect(() => {
    const updateScale = () => {
      const el = containerRef.current;
      if (!el) return;
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (!w || !h) return;
      const scale = Math.min(w / CANVAS_WIDTH, h / CANVAS_HEIGHT);
      const left = (w - CANVAS_WIDTH * scale) / 2;
      const top = (h - CANVAS_HEIGHT * scale) / 2;
      setViewport({ scale, left, top });
    };

    updateScale();
    const observer = new ResizeObserver(updateScale);
    if (containerRef.current) observer.observe(containerRef.current);
    window.addEventListener("resize", updateScale);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", updateScale);
    };
  }, []);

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

  const isScoringBroadcast = SCORING_BROADCAST_MODES.has(
    broadcastSettings.broadcast_mode
  );

  const hasTicker = Boolean(broadcastSettings.ticker_text?.trim());
  const hasTeamStrip =
    broadcastSettings.broadcast_mode === "live_auction" &&
    !isMinimal &&
    broadcastSettings.show_team_strip &&
    teams.length > 0;

  const tickerBottomPx = 18;
  const teamStripBottomPx = hasTicker ? 82 : 24;
  const lowerThirdBottomPx = hasTeamStrip
    ? teamStripBottomPx + 96
    : hasTicker
      ? 86
      : 28;

  return (
    <div
      ref={containerRef}
      className="relative w-full h-full overflow-hidden select-none text-white"
      style={{ backgroundColor: "rgba(0, 0, 0, 0)" }}
    >
      {/* 1920x1080 Fixed OBS Canvas — transparent canvas with readable dark-backed graphic tiles */}
      <div
        className="absolute pointer-events-none"
        style={{
          width: CANVAS_WIDTH,
          height: CANVAS_HEIGHT,
          left: viewport.left,
          top: viewport.top,
          transform: `scale(${viewport.scale})`,
          transformOrigin: "top left",
          backgroundColor: "rgba(0, 0, 0, 0)",
        }}
      >
        <AuctionOutcomeOverlay outcome={outcome} transparentBackdrop />

        {/* TOP-LEFT WIDGET: Live Bug + Brand + Round Badge */}
        <div className="absolute top-6 left-7 z-20 flex items-center gap-3.5">
          <div
            className="relative flex items-center gap-3.5 px-5 py-2.5 rounded-2xl border-2 border-amber-400/90 shadow-[0_8px_30px_rgba(251,191,36,0.22)] overflow-hidden"
            style={{ backgroundColor: "rgba(5, 11, 24, 0.97)" }}
          >
            <div
              className="absolute top-0 inset-x-0 h-[3px] animate-knockout-shimmer"
              style={{
                backgroundImage:
                  "linear-gradient(90deg, #b45309, #fbbf24, #fef08a, #f59e0b, #b45309)",
              }}
            />
            <span className="inline-flex items-center gap-2 px-3 py-1 rounded-lg bg-red-600 border border-amber-300/60 text-white text-sm font-bold tracking-wider">
              <Radio size={15} className="animate-pulse" /> LIVE
            </span>
            <h1 className="font-display text-3xl tracking-wider text-amber-300 leading-none drop-shadow-sm">
              TCL ALIRAJPUR
            </h1>
            {!isScoringBroadcast && broadcastSettings.show_round_banner && (
              <span
                className="px-3.5 py-1 rounded-full border border-gold/45 text-gold text-sm font-bold"
                style={{ backgroundColor: "rgba(245, 180, 0, 0.16)" }}
              >
                {roundInfo.title}
              </span>
            )}
          </div>

          {!isScoringBroadcast && !isMinimal && (
            <div className="flex items-center gap-2.5 text-sm font-mono font-bold">
              <span
                className="px-3.5 py-2.5 rounded-2xl border border-border text-slate-100 shadow-xl"
                style={{ backgroundColor: PANEL_BG }}
              >
                SOLD <span className="text-accent-green">{soldCount}</span>/{allPlayers.length}
              </span>
              <span
                className="px-3.5 py-2.5 rounded-2xl border border-border text-slate-100 shadow-xl"
                style={{ backgroundColor: PANEL_BG }}
              >
                LEFT <span className="text-gold">{unsoldCount}</span>
              </span>
            </div>
          )}
        </div>

        {/* TOP-RIGHT WIDGET: Independent Sponsor Bug & Auction Timer */}
        <div className="absolute top-7 right-9 z-20 flex items-start gap-4">
          {showSponsorCard && (
            <div
              className="relative flex items-center gap-3 px-4 py-2.5 rounded-2xl border-2 border-amber-400/85 shadow-[0_8px_28px_rgba(251,191,36,0.18)] overflow-hidden"
              style={{ backgroundColor: "rgba(5, 11, 24, 0.97)" }}
            >
              <div
                className="absolute top-0 inset-x-0 h-[2px]"
                style={{
                  backgroundImage:
                    "linear-gradient(90deg, #b45309, #fbbf24, #fef08a, #fbbf24, #b45309)",
                }}
              />
              {sponsorLogo && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={sponsorLogo}
                  alt={broadcastSettings.sponsor_name ?? "Sponsor"}
                  className="h-12 w-auto max-w-[140px] object-contain rounded"
                />
              )}
              <div className="text-right">
                {broadcastSettings.sponsor_name && (
                  <p className="font-display text-xl tracking-wider text-gold leading-none">
                    {broadcastSettings.sponsor_name}
                  </p>
                )}
                {broadcastSettings.sponsor_tagline && (
                  <p className="text-xs font-medium text-slate-200 mt-1">
                    {broadcastSettings.sponsor_tagline}
                  </p>
                )}
              </div>
            </div>
          )}

          {broadcastSettings.broadcast_mode === "live_auction" &&
            broadcastSettings.show_timer &&
            auctionSettings?.timer_enabled &&
            currentPlayer && (
              <div
                className="rounded-2xl border border-gold/50 p-2 shadow-2xl"
                style={{ backgroundColor: PANEL_BG }}
              >
                <CountdownTimer timerExpiresAt={auctionState?.timer_expires_at} />
              </div>
            )}
        </div>

        {/* MODE-SPECIFIC FLOATING GRAPHICS (animates cleanly when Broadcast Window switches) */}
        <div
          key={`${broadcastSettings.broadcast_mode}:${broadcastSettings.ai_window_spec?.id ?? ""}`}
          className="absolute inset-0 pointer-events-none animate-broadcast-scene-in"
        >
        {isScoringBroadcast ? (
          <CricketScoringBroadcastLayer
            mode={broadcastSettings.broadcast_mode as ScoringBroadcastMode}
            teams={teams}
            allPlayers={allPlayers}
            hasTicker={hasTicker}
            showScorebug={broadcastSettings.show_player_card}
            showCommentary={broadcastSettings.show_recent_bids}
            showStageBadge={broadcastSettings.show_round_banner}
            showIncomingPlayerCard={broadcastSettings.show_incoming_player_card ?? true}
            featuredPlayerId={broadcastSettings.featured_player_id ?? null}
            featuredPlayerRole={broadcastSettings.featured_player_role ?? null}
            featuredPlayerAt={broadcastSettings.featured_player_at ?? null}
            aiWindowSpec={broadcastSettings.ai_window_spec ?? null}
          />
        ) : broadcastSettings.broadcast_mode === "standby" ? (
          <div className="absolute inset-0 flex items-center justify-center px-16">
            <div
              className="max-w-4xl w-full border border-gold/55 border-t-4 border-t-gold rounded-3xl p-12 text-center shadow-2xl space-y-5"
              style={{ backgroundColor: PANEL_BG }}
            >
              <Radio size={64} className="mx-auto text-gold opacity-85" />
              <h2 className="font-display text-6xl tracking-wider text-white leading-tight">
                {broadcastSettings.standby_title || "LIVE CRICKET BROADCAST STARTING SOON"}
              </h2>
              <p className="text-lg font-semibold text-gold uppercase tracking-[0.22em]">
                TCL ALIRAJPUR • LIVE CRICKET MATCH CENTER
              </p>
            </div>
          </div>
        ) : broadcastSettings.broadcast_mode === "intermission" ? (
          <div className="absolute inset-0 flex items-center justify-center px-16">
            <div
              className="max-w-5xl w-full border border-border border-t-4 border-t-gold rounded-3xl p-10 shadow-2xl space-y-7"
              style={{ backgroundColor: PANEL_BG }}
            >
              <div className="text-center">
                <p className="text-sm font-bold uppercase tracking-[0.25em] text-gold mb-2">
                  BROADCAST INTERMISSION
                </p>
                <h2 className="font-display text-6xl tracking-wider text-white">
                  AUCTION RECAP & BREAK
                </h2>
              </div>
              <div className="grid grid-cols-3 gap-6">
                <div
                  className="border border-border rounded-2xl p-6 text-center"
                  style={{ backgroundColor: INNER_TILE_BG }}
                >
                  <p className="text-sm font-bold uppercase text-slate-300">Players Sold</p>
                  <p className="font-mono text-5xl font-extrabold text-accent-green mt-2">
                    {soldCount} / {allPlayers.length}
                  </p>
                </div>
                <div
                  className="border border-border rounded-2xl p-6 text-center"
                  style={{ backgroundColor: INNER_TILE_BG }}
                >
                  <p className="text-sm font-bold uppercase text-slate-300">Remaining</p>
                  <p className="font-mono text-5xl font-extrabold text-gold mt-2">
                    {unsoldCount}
                  </p>
                </div>
                <div
                  className="border border-border rounded-2xl p-6 text-center"
                  style={{ backgroundColor: INNER_TILE_BG }}
                >
                  <p className="text-sm font-bold uppercase text-slate-300 flex items-center justify-center gap-1.5">
                    <Trophy size={16} className="text-gold" /> Top Buy
                  </p>
                  <p className="font-mono text-4xl font-extrabold text-white mt-2 truncate">
                    {topSale ? formatPrice(topSale.sold_price ?? 0) : "—"}
                  </p>
                  {topSale && (
                    <p className="text-sm text-gold font-semibold truncate mt-1">{topSale.name}</p>
                  )}
                </div>
              </div>
            </div>
          </div>
        ) : broadcastSettings.broadcast_mode === "squad_showcase" ? (
          <div className="absolute inset-x-10 top-32 bottom-24 flex items-center justify-center">
            <div
              className="w-full max-w-[1720px] border border-gold/45 rounded-3xl p-8 shadow-2xl"
              style={{ backgroundColor: PANEL_BG }}
            >
              <div className="flex items-center justify-between mb-6">
                <h2 className="font-display text-4xl tracking-wider text-gold flex items-center gap-3">
                  <Users size={28} /> FRANCHISE PURSES & SQUADS
                </h2>
                <span className="text-lg font-mono font-semibold text-slate-200">
                  {teams.length} Teams
                </span>
              </div>
              <div className="grid grid-cols-4 gap-5">
                {teams.map((team) => {
                  const count = teamSquadCounts.get(team.id) ?? 0;
                  const maxP = auctionSettings?.max_players_per_team;
                  return (
                    <div
                      key={team.id}
                      className="relative overflow-hidden border border-border rounded-2xl p-5 flex flex-col justify-between min-h-[155px]"
                      style={{ backgroundColor: INNER_TILE_BG }}
                    >
                      <TeamCardWatermark src={team.logo_url} name={team.name} />
                      <div className="relative z-10 flex items-center gap-3">
                        <div
                          className="w-2 h-9 rounded-full shrink-0"
                          style={{ backgroundColor: team.primary_color }}
                        />
                        <p className="font-display text-2xl tracking-wide font-bold text-white truncate drop-shadow-[0_2px_4px_rgba(0,0,0,0.95)]">
                          {team.name}
                        </p>
                      </div>
                      <div className="relative z-10 flex items-baseline justify-between mt-4">
                        <div>
                          <p className="text-xs font-bold uppercase text-slate-200">Purse Left</p>
                          <p className="font-mono text-3xl font-extrabold text-gold drop-shadow-[0_2px_4px_rgba(0,0,0,0.95)]">
                            {formatPrice(team.budget_remaining)}
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="text-xs font-bold uppercase text-slate-200">Squad</p>
                          <p className="font-mono text-3xl font-extrabold text-white drop-shadow-[0_2px_4px_rgba(0,0,0,0.95)]">
                            {count}
                            {maxP ? <span className="text-lg text-slate-200">/{maxP}</span> : null}
                          </p>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        ) : broadcastSettings.broadcast_mode === "round_summary" ? (
          <div className="absolute inset-0 flex items-center justify-center px-12">
            <div
              className="w-full max-w-[1720px] border border-border border-t-4 border-t-gold rounded-3xl p-8 space-y-6 shadow-2xl"
              style={{ backgroundColor: PANEL_BG }}
            >
              <h2 className="font-display text-4xl tracking-wider text-gold">
                TCL AUCTION ROUNDS ROADMAP
              </h2>
              <div className="grid grid-cols-5 gap-4">
                {roundMetas.map((meta) => {
                  const isActive = meta.round === roundInfo.displayRound;
                  const isDone = meta.round < roundInfo.displayRound;
                  return (
                    <div
                      key={meta.round}
                      className={clsx(
                        "rounded-2xl border p-5 space-y-2",
                        isActive
                          ? "border-gold"
                          : isDone
                            ? "border-accent-green/60"
                            : "border-border"
                      )}
                      style={{
                        backgroundColor: isActive
                          ? "rgba(45, 36, 12, 0.94)"
                          : isDone
                            ? "rgba(12, 39, 26, 0.94)"
                            : INNER_TILE_BG,
                      }}
                    >
                      <p className="font-display text-2xl text-gold">{meta.shortTitle}</p>
                      <p className="text-sm font-mono font-bold text-white">{meta.countLabel}</p>
                      <p className="text-sm text-slate-200 leading-relaxed">{meta.rule}</p>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        ) : (
          /* LIVE AUCTION TRANSPARENT OBS OVERLAY ELEMENTS */
          <>
            {broadcastSettings.show_player_card && currentPlayer ? (
              isMinimal ? (
                /* Compact Minimal Lower-Third floating graphic */
                <div
                  className="absolute left-9 right-9 flex items-center justify-between gap-6 px-7 py-4 rounded-2xl border border-gold/55 border-l-8 border-l-gold shadow-2xl"
                  style={{ bottom: lowerThirdBottomPx, backgroundColor: PANEL_BG }}
                >
                  <div className="flex items-center gap-5 min-w-0">
                    <PlayerPhoto
                      src={currentPlayer.photo_url}
                      alt={currentPlayer.name}
                      className="w-24 h-24 rounded-xl border-2 border-gold/50 shrink-0"
                      iconSize={36}
                    />
                    <div className="min-w-0">
                      <p className="font-display text-5xl font-bold text-white leading-none truncate">
                        {currentPlayer.name}
                      </p>
                      <p className="text-lg font-bold text-gold mt-2 uppercase tracking-wider">
                        {currentPlayer.role} • Base {formatPrice(currentPlayer.base_price)}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-8 shrink-0">
                    {highestTeam && (
                      <div
                        className="flex items-center gap-3.5 border border-gold/45 rounded-xl px-4 py-2.5"
                        style={{ backgroundColor: INNER_TILE_BG }}
                      >
                        <TeamLogo
                          src={highestTeam.logo_url}
                          name={highestTeam.name}
                          color={highestTeam.primary_color}
                          size="md"
                        />
                        <div>
                          <p className="text-xs font-bold uppercase text-slate-300">
                            Highest Bidder
                          </p>
                          <p className="font-display text-3xl font-bold text-white leading-none mt-0.5">
                            {highestTeam.name}
                          </p>
                        </div>
                      </div>
                    )}

                    <div className="text-right">
                      <p className="text-xs font-bold uppercase tracking-wider text-slate-300">
                        Current Highest Bid
                      </p>
                      <p className="font-mono text-5xl font-extrabold text-gold leading-none mt-1">
                        {formatPrice(auctionState?.current_highest_bid ?? 0)}
                      </p>
                    </div>
                  </div>
                </div>
              ) : (
                /* Independently Positioned Lower-Left Player Graphic + Lower-Right Bid Graphic */
                <>
                  {/* LOWER-LEFT: Player Photo, Identity & Stats Card */}
                  <div
                    className={clsx(
                      "absolute left-9 rounded-2xl border border-gold/55 border-t-4 border-t-gold p-5 shadow-2xl",
                      isFullCard ? "w-[980px]" : "w-[860px]"
                    )}
                    style={{ bottom: lowerThirdBottomPx, backgroundColor: PANEL_BG }}
                  >
                    <div className="flex items-center gap-5">
                      <PlayerPhoto
                        src={currentPlayer.photo_url}
                        alt={currentPlayer.name}
                        fallbackText="PHOTO"
                        className={clsx(
                          "rounded-xl border-2 border-gold/55 shrink-0",
                          isFullCard ? "w-40 h-48" : "w-32 h-40"
                        )}
                        iconSize={40}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-3">
                          <span className="text-xs font-bold uppercase tracking-[0.22em] text-gold">
                            ON THE BLOCK
                          </span>
                          <span className="text-sm font-mono font-bold text-slate-200">
                            Base:{" "}
                            <span className="text-gold">
                              {formatPrice(currentPlayer.base_price)}
                            </span>
                          </span>
                        </div>
                        <h2 className="font-display text-5xl font-bold text-white leading-tight truncate mt-0.5">
                          {currentPlayer.name}
                        </h2>
                        <div className="flex items-center gap-2.5 flex-wrap mt-1">
                          <span className="font-display text-2xl text-gold uppercase font-bold tracking-wider">
                            {currentPlayer.role}
                          </span>
                          {currentPlayer.category && (
                            <span
                              className="px-3 py-0.5 rounded-full border border-gold/35 text-gold text-xs font-bold"
                              style={{ backgroundColor: "rgba(245, 180, 0, 0.16)" }}
                            >
                              {currentPlayer.category}
                            </span>
                          )}
                          {currentPlayer.country && (
                            <span className="text-sm text-slate-200 font-medium">
                              • {currentPlayer.country}
                            </span>
                          )}
                        </div>

                        {statItems.length > 0 && (
                          <div className="grid grid-cols-4 gap-2.5 mt-3">
                            {statItems.slice(0, isFullCard ? 8 : 4).map(([key, label]) => (
                              <div
                                key={key}
                                className="border border-border rounded-lg px-3 py-1.5"
                                style={{ backgroundColor: INNER_TILE_BG }}
                              >
                                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
                                  {label}
                                </p>
                                <p className="font-mono text-xl font-extrabold text-white leading-tight">
                                  {String(currentPlayer.stats?.[key])}
                                </p>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* LOWER-RIGHT: Independent Current Bid, Leading Team & Recent Bids Card */}
                  <div
                    className="absolute right-9 w-[660px] rounded-2xl border border-gold/55 border-r-8 border-r-gold p-5 shadow-2xl"
                    style={{ bottom: lowerThirdBottomPx, backgroundColor: PANEL_BG }}
                  >
                    <div className="flex items-center justify-between gap-5">
                      <div>
                        <p className="text-xs font-bold uppercase tracking-[0.2em] text-slate-300">
                          Current Highest Bid
                        </p>
                        <p
                          className="font-mono text-5xl font-extrabold text-gold leading-tight mt-1 animate-bid-pulse"
                          key={auctionState?.current_highest_bid}
                        >
                          {formatPrice(auctionState?.current_highest_bid ?? 0)}
                        </p>
                      </div>

                      {highestTeam ? (
                        <div
                          className="flex items-center gap-3.5 border border-gold/45 rounded-xl px-4 py-3 min-w-0"
                          style={{ backgroundColor: INNER_TILE_BG }}
                        >
                          <TeamLogo
                            src={highestTeam.logo_url}
                            name={highestTeam.name}
                            color={highestTeam.primary_color}
                            size="lg"
                          />
                          <div className="min-w-0">
                            <p className="text-xs font-bold uppercase tracking-wider text-slate-300">
                              Leading Team
                            </p>
                            <p className="font-display text-3xl font-bold text-white leading-none truncate mt-0.5">
                              {highestTeam.name}
                            </p>
                          </div>
                        </div>
                      ) : (
                        <div className="text-right">
                          <p className="text-xs font-bold uppercase tracking-wider text-slate-300">
                            Status
                          </p>
                          <p className="text-base font-semibold text-slate-200 mt-1">
                            Opening Bid
                          </p>
                        </div>
                      )}
                    </div>

                    {broadcastSettings.show_recent_bids && bids.length > 0 && (
                      <div className="mt-3 pt-2.5 border-t border-border/70 flex items-center justify-between gap-4 text-sm">
                        <span className="text-xs font-bold uppercase tracking-wider text-slate-300 shrink-0">
                          Recent Bids
                        </span>
                        <div className="flex items-center gap-4 min-w-0">
                          {bids.slice(0, 2).map((b) => {
                            const bt = teams.find((t) => t.id === b.team_id);
                            return (
                              <span key={b.id} className="truncate font-medium text-slate-200">
                                {bt?.name ?? "Team"}{" "}
                                <strong className="font-mono text-gold">
                                  {formatPrice(b.amount)}
                                </strong>
                              </span>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                </>
              )
            ) : broadcastSettings.show_player_card ? (
              /* Compact waiting pill so camera underneath remains visible */
              <div
                className="absolute left-1/2 -translate-x-1/2 px-8 py-3.5 rounded-2xl border border-gold/50 flex items-center gap-3.5 shadow-2xl"
                style={{ bottom: lowerThirdBottomPx, backgroundColor: PANEL_BG }}
              >
                <Gavel size={24} className="text-gold" />
                <span className="font-display text-3xl tracking-wider text-white">
                  {auctionState?.status === "paused"
                    ? "AUCTION PAUSED"
                    : auctionState?.status === "completed"
                      ? "AUCTION COMPLETE"
                      : "WAITING FOR NEXT PLAYER"}
                </span>
              </div>
            ) : null}
          </>
        )}
        </div>

        {/* BOTTOM TEAM PURSES STRIP */}
        {hasTeamStrip && (
          <div
            className="absolute left-9 right-9 grid grid-cols-8 gap-2.5"
            style={{ bottom: teamStripBottomPx }}
          >
            {teams.map((team) => {
              const count = teamSquadCounts.get(team.id) ?? 0;
              const maxP = auctionSettings?.max_players_per_team;
              const isLead = team.id === auctionState?.current_highest_team_id;
              return (
                <div
                  key={team.id}
                  className={clsx(
                    "relative overflow-hidden rounded-xl border px-3 py-2.5 shadow-lg",
                    isLead ? "border-gold" : "border-border"
                  )}
                  style={{ backgroundColor: PANEL_BG }}
                >
                  <TeamCardWatermark src={team.logo_url} name={team.name} />
                  <div className="relative z-10">
                    <p className="text-sm font-bold text-white truncate drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]">
                      {team.name}
                    </p>
                    <div className="flex items-baseline justify-between mt-1">
                      <span className="font-mono text-sm font-extrabold text-gold drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]">
                        {formatPrice(team.budget_remaining)}
                      </span>
                      <span className="font-mono text-xs font-bold text-slate-200 drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]">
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

        {/* BOTTOM TICKER BAR */}
        {hasTicker && (
          <div
            className="absolute left-6 right-6 z-20 px-6 py-2.5 rounded-xl border-2 border-amber-400/90 text-amber-300 text-lg font-extrabold tracking-wider uppercase flex items-center justify-between shadow-[0_8px_30px_rgba(251,191,36,0.2)] overflow-hidden"
            style={{
              bottom: tickerBottomPx,
              backgroundImage: "linear-gradient(90deg, rgba(5,11,24,0.98), rgba(14,24,46,0.98), rgba(5,11,24,0.98))",
            }}
          >
            <span className="truncate drop-shadow-sm flex items-center gap-2.5">
              <span className="w-2 h-2 rounded-full bg-amber-400 shrink-0" />
              {broadcastSettings.ticker_text}
            </span>
            <span className="text-white font-mono text-sm font-bold shrink-0 ml-6 px-2.5 py-0.5 rounded bg-amber-400/15 border border-amber-400/40 text-amber-200">
              {isScoringBroadcast ? "LIVE CRICKET" : roundInfo.shortTitle}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
