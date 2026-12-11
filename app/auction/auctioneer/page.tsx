"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { useRouter } from "next/navigation";
import { getSession, clearSession } from "@/lib/session";
import { supabase } from "@/lib/supabase";
import { useAuctionState } from "@/lib/useAuctionState";
import { useAuctionOutcome } from "@/lib/useAuctionOutcome";
import { useCountdown } from "@/lib/useCountdown";
import { formatPrice } from "@/lib/formatPrice";
import { calculateMaxBid } from "@/lib/budgetCalc";
import {
  getRoundMetas,
  getActiveRoundInfo,
  getRoundRemainingPlayers,
  getTeamRoundRestriction,
  checkAuctionCompletionReady,
} from "@/lib/auctionRules";
import CountdownTimer from "@/components/CountdownTimer";
import StatusBadge from "@/components/StatusBadge";
import { PlayerPhoto, TeamLogo } from "@/components/AvatarMedia";
import AuctionOutcomeOverlay from "@/components/AuctionOutcomeOverlay";
import RoundRoadmapBanner from "@/components/RoundRoadmapBanner";
import { saveAuctionSnapshotToDb } from "@/lib/savedTeams";
import type { AuctionSettings, AuctionState, Player, Team } from "@/types";
import {
  LogOut, SkipForward, Gavel, XCircle, Undo2, RotateCcw,
  ChevronDown, ChevronUp, Users, List, Monitor, CheckCircle2, ArrowRight,
} from "lucide-react";
import Link from "next/link";
import clsx from "clsx";
import { toast } from "sonner";

export default function AuctioneerPage() {
  const router = useRouter();
  const { auctionState, settings, currentPlayer, bids, teams, isLoading, refetch } = useAuctionState();
  const { outcome } = useAuctionOutcome(auctionState?.current_player_id, teams);
  const { isExpired } = useCountdown(auctionState?.timer_expires_at);
  const [lastSoldPlayer, setLastSoldPlayer] = useState<{ playerId: string; teamId: string; amount: number } | null>(null);
  const [showSoldStamp, setShowSoldStamp] = useState(false);
  const [autoCloseTriggered, setAutoCloseTriggered] = useState(false);
  const [allPlayers, setAllPlayers] = useState<Player[]>([]);
  const [unsoldPlayers, setUnsoldPlayers] = useState<Player[]>([]);
  const [processingAction, setProcessingAction] = useState<string | null>(null);
  
  const prevPlayerRef = useRef<string | null>(null);

  useEffect(() => {
    const session = getSession();
    if (!session || session.role !== "auctioneer") {
      router.push("/");
    }
  }, [router]);

  const fetchUnsoldPlayers = useCallback(async () => {
    const { data: players } = await supabase
      .from("players")
      .select("*")
      .order("queue_order", { ascending: true, nullsFirst: false });

    if (players) {
      setAllPlayers(players);
      setUnsoldPlayers(players.filter((p) => p.status === "unsold"));
    }
  }, []);

  // Fetch unsold on mount + poll every 2s
  useEffect(() => {
    fetchUnsoldPlayers();
    const interval = setInterval(fetchUnsoldPlayers, 2000);
    return () => clearInterval(interval);
  }, [fetchUnsoldPlayers]);

  const unsoldCount = unsoldPlayers.length;

  // Reset sold stamp when player changes
  useEffect(() => {
    if (currentPlayer?.id !== prevPlayerRef.current) {
      setShowSoldStamp(false);
      setAutoCloseTriggered(false);
      prevPlayerRef.current = currentPlayer?.id ?? null;
    }
  }, [currentPlayer?.id]);

  // Store sell handler in ref to avoid stale closures in useEffect
  const sellRef = useRef<() => Promise<void>>();
  
  // Auto-close on timer expiry
  useEffect(() => {
    if (isExpired && !autoCloseTriggered && auctionState?.current_player_id && settings?.timer_enabled) {
      setAutoCloseTriggered(true);
      if (auctionState.current_highest_team_id) {
        toast.info("Timer expired — confirming sale...", { duration: 3000 });
        const timer = setTimeout(() => { sellRef.current?.(); }, 3000);
        return () => clearTimeout(timer);
      } else {
        toast.info("Timer expired — no bids placed");
      }
    }
  }, [isExpired, autoCloseTriggered, auctionState?.current_player_id, auctionState?.current_highest_team_id, settings?.timer_enabled]);




  const handleSell = async () => {
    if (processingAction) return;
    if (!auctionState?.current_player_id || !auctionState.current_highest_team_id) {
      toast.error("No valid bid to close");
      return;
    }

    const winningTeamId = auctionState.current_highest_team_id;
    const playerId = auctionState.current_player_id;
    const winningBid = auctionState.current_highest_bid;

    setProcessingAction("sell");
    try {
      const { data: freshTeam, error: teamFetchError } = await supabase
        .from("teams")
        .select("*")
        .eq("id", winningTeamId)
        .single();

      if (teamFetchError || !freshTeam) {
        toast.error(teamFetchError?.message ?? "Winning team not found");
        return;
      }

      if (freshTeam.budget_remaining < winningBid) {
        toast.error("Insufficient remaining budget for winning team");
        return;
      }

      const { data: updatedPlayer, error: playerError } = await supabase
        .from("players")
        .update({
          status: "sold",
          sold_to: winningTeamId,
          sold_price: winningBid,
        })
        .eq("id", playerId)
        .eq("status", "on_auction")
        .select();

      if (playerError) {
        toast.error(playerError.message);
        return;
      }

      if (!updatedPlayer || updatedPlayer.length === 0) {
        toast.error("Player was already sold or removed from the block");
        refetch();
        return;
      }

      const { error: teamUpdateError } = await supabase
        .from("teams")
        .update({
          budget_remaining: freshTeam.budget_remaining - winningBid,
        })
        .eq("id", winningTeamId);

      if (teamUpdateError) {
        toast.error(teamUpdateError.message);
        return;
      }

      setLastSoldPlayer({
        playerId,
        teamId: winningTeamId,
        amount: winningBid,
      });
      setShowSoldStamp(true);

      await supabase.from("auction_state").update({
        current_player_id: null,
        current_highest_bid: 0,
        current_highest_team_id: null,
        timer_expires_at: null,
        last_updated: new Date().toISOString(),
      }).eq("id", 1);

      toast.success(`SOLD to ${freshTeam.name} for ${formatPrice(winningBid)}!`);
      refetch();
      fetchUnsoldPlayers();
    } finally {
      setProcessingAction(null);
    }
  };

  sellRef.current = handleSell;

  const handleMarkUnsold = async () => {
    if (processingAction || !auctionState?.current_player_id) return;
    if (auctionState.current_highest_team_id) {
      toast.error("Cannot mark unsold — a bid has already been placed");
      return;
    }

    setProcessingAction("unsold");
    try {
      const { data: queueRows } = await supabase
        .from("players")
        .select("queue_order")
        .eq("status", "unsold");

      const maxOrder = Math.max(0, ...(queueRows?.map((p) => p.queue_order ?? 0) ?? [0]));

      const { error: playerError } = await supabase.from("players").update({
        status: "unsold",
        queue_order: maxOrder + 1,
      }).eq("id", auctionState.current_player_id);

      if (playerError) {
        toast.error(playerError.message);
        return;
      }

      await supabase.from("auction_state").update({
        current_player_id: null,
        current_highest_bid: 0,
        current_highest_team_id: null,
        timer_expires_at: null,
        last_updated: new Date().toISOString(),
      }).eq("id", 1);

      toast.info("Player marked as unsold");
      refetch();
      fetchUnsoldPlayers();
    } finally {
      setProcessingAction(null);
    }
  };

  
const handleNextPlayer = async () => {
  if (processingAction || auctionState?.current_player_id) return;
  setProcessingAction("next");
  try {
    const { data: auctionStage } = await supabase
      .from("auction_state")
      .select("current_round, unsold_round_active")
      .eq("id", 1)
      .single();

    const isUnsoldRound = Boolean(auctionStage?.unsold_round_active);
    const activeRound = auctionStage?.current_round ?? 1;

    let query = supabase
      .from("players")
      .select("*")
      .eq("status", "unsold")
      .eq("main_auction_done", false);

    if (!isUnsoldRound) {
      query = query.eq("auction_round", activeRound);
    }

    const { data: nextPlayer } = await query
      .order("queue_order", { ascending: true, nullsFirst: false })
      .limit(1)
      .maybeSingle();

    if (!nextPlayer) {
      toast.info(
        isUnsoldRound
          ? "No more waiting players in this Unsold Round cycle"
          : `Round ${activeRound} is finished. Advance to the next round.`
      );
      return;
    }

    const { error: playerError } = await supabase
      .from("players")
      .update({
        status: "on_auction",
        main_auction_done: true,
      })
      .eq("id", nextPlayer.id);

    if (playerError) {
      toast.error(playerError.message);
      return;
    }

    const timerExpires = settings?.timer_enabled
      ? new Date(
          Date.now() + settings.timer_duration_seconds * 1000
        ).toISOString()
      : null;

    await supabase
      .from("auction_state")
      .update({
        current_player_id: nextPlayer.id,
        current_highest_bid: nextPlayer.base_price,
        current_highest_team_id: null,
        timer_expires_at: timerExpires,
        last_updated: new Date().toISOString(),
      })
      .eq("id", 1);

    setLastSoldPlayer(null);
    setShowSoldStamp(false);
    setAutoCloseTriggered(false);

    toast.success(`${nextPlayer.name} is on the block!`);
    refetch();
    fetchUnsoldPlayers();
  } finally {
    setProcessingAction(null);
  }
};

  
  const handleUndo = async () => {
    if (processingAction || !lastSoldPlayer) return;
    if (!confirm("Undo last allocation?")) return;

    setProcessingAction("undo");
    try {
      const { error: playerError } = await supabase.from("players").update({
        status: "unsold",
        sold_to: null,
        sold_price: null,
      }).eq("id", lastSoldPlayer.playerId);

      if (playerError) {
        toast.error(playerError.message);
        return;
      }

      const { data: freshTeam } = await supabase
        .from("teams")
        .select("budget_remaining")
        .eq("id", lastSoldPlayer.teamId)
        .single();

      if (freshTeam) {
        await supabase.from("teams").update({
          budget_remaining: freshTeam.budget_remaining + lastSoldPlayer.amount,
        }).eq("id", lastSoldPlayer.teamId);
      }

      setLastSoldPlayer(null);
      setShowSoldStamp(false);
      toast.success("Last allocation undone");
      refetch();
      fetchUnsoldPlayers();
    } finally {
      setProcessingAction(null);
    }
  };

  const handleAdvanceRound = async () => {
    if (processingAction) return;
    const nextRoundNum = (auctionState?.current_round ?? 1) + 1;
    const nextMeta = getRoundMetas(settings)[nextRoundNum - 1];
    if (!confirm(`Start ${nextMeta?.title ?? `Round ${nextRoundNum}`}?`)) return;

    setProcessingAction("advance");
    try {
      const { data, error } = await supabase.rpc("advance_auction_round");
      if (error || data?.error) {
        toast.error(data?.error || error?.message || "Failed to advance round");
        return;
      }
      toast.success(`${nextMeta?.title ?? `Round ${data.round}`} started!`);
      refetch();
      fetchUnsoldPlayers();
    } finally {
      setProcessingAction(null);
    }
  };

  const handleStartUnsoldRound = async () => {
    if (processingAction) return;
    const nextCycle = roundInfo.isUnsoldRound ? roundInfo.cycle + 1 : 1;
    if (
      !confirm(
        `Start Round 5 — Unsold Round (Cycle ${nextCycle}) with ${unsoldCount} unsold player(s)?`
      )
    ) {
      return;
    }

    setProcessingAction("unsold_round");
    try {
      const { data, error } = await supabase.rpc("start_unsold_round");
      if (error || data?.error) {
        toast.error(data?.error || error?.message || "Failed to start unsold round");
        return;
      }
      toast.success(
        `Unsold Round (Cycle ${data.cycle}) started with ${data.players_queued} players`
      );
      refetch();
      fetchUnsoldPlayers();
    } finally {
      setProcessingAction(null);
    }
  };

  const handleCompleteAuction = async () => {
    if (processingAction) return;
    if (!completionCheck.ready) {
      toast.error(completionCheck.message ?? "Auction cannot be completed yet");
      return;
    }
    if (!confirm("All 64 players are sold and all teams have 8+ players. Mark auction COMPLETE?")) {
      return;
    }

    setProcessingAction("complete");
    try {
      const { data, error } = await supabase.rpc("complete_auction");
      if (error || data?.error) {
        toast.error(data?.error || error?.message || "Failed to complete auction");
        return;
      }
      const { error: snapErr } = await saveAuctionSnapshotToDb(teams, allPlayers, "completed");
      if (snapErr) {
        toast.success("Auction completed! (Note: snapshot save warning: " + snapErr + ")");
      } else {
        toast.success("Auction finished! Teams saved for PDF sheet download.");
      }
      refetch();
    } finally {
      setProcessingAction(null);
    }
  };

  const isLive = auctionState?.status === "live";
  const hasPlayerOnBlock = !!auctionState?.current_player_id;
  const highestTeam = teams.find((t) => t.id === auctionState?.current_highest_team_id);
  const roundInfo = getActiveRoundInfo(auctionState, settings);
  const roundRemainingPlayers = getRoundRemainingPlayers(allPlayers, auctionState);
  const roundRemainingCount = roundRemainingPlayers.length;
  const completionCheck = checkAuctionCompletionReady(
    allPlayers,
    teams,
    settings?.min_players_per_team
  );

  if (isLoading) {
    return <div className="min-h-screen flex items-center justify-center"><div className="skeleton w-96 h-64 rounded-2xl" /></div>;
  }

  return (
    <div className="min-h-screen relative z-10">
      <AuctionOutcomeOverlay outcome={outcome} />
      {/* Header — Cricbuzz Emerald */}
      <header className="sticky top-0 z-40 bg-[#009270] text-white border-b border-[#007458] shadow-sm">
        <div className="max-w-[1600px] mx-auto px-6 py-3 flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-3 flex-wrap">
            <h1 className="font-display text-3xl text-white tracking-wider">TCL ALIRAJPUR</h1>
            <span className="text-emerald-100 text-xs font-mono uppercase tracking-wider">/ AUCTIONEER</span>
            <span className={clsx(
              "px-3 py-1 rounded-full text-xs font-bold",
              auctionState?.status === "live" ? "bg-white text-[#007e60]" :
              auctionState?.status === "paused" ? "bg-amber-400 text-slate-950" :
              "bg-white/20 text-white"
            )}>
              {auctionState?.status?.toUpperCase()}
            </span>
            <span className="px-3 py-1 rounded-full text-xs font-semibold bg-white/15 border border-white/25 text-white">
              {roundInfo.shortTitle}
            </span>
          </div>
          <div className="flex items-center gap-3">
            <Link
              href="/auction/display"
              target="_blank"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white text-[#007e60] hover:bg-emerald-50 text-xs font-bold transition-colors"
            >
              <Monitor size={14} /> Projector 16:9
            </Link>
            <button onClick={() => { clearSession(); router.push("/auction"); }} className="flex items-center gap-2 text-emerald-50 hover:text-white transition-colors text-sm">
              <LogOut size={16} /> Exit
            </button>
          </div>
        </div>
      </header>

      <div className="max-w-[1600px] mx-auto px-6 py-6 flex gap-6">
        {/* Left Panel */}
        <div className="flex-1 min-w-0 space-y-6">
          <RoundRoadmapBanner
            auctionState={auctionState}
            settings={settings}
            extraRight={
              <span className="text-xs font-mono text-gold">
                {roundRemainingCount} left in round · {unsoldCount} total unsold
              </span>
            }
          />
          {/* Auction Hero */}
          {currentPlayer ? (
            <div className="relative bg-surface-card border border-border border-t-4 border-t-gold rounded-2xl p-8 animate-slide-up">
              {showSoldStamp && (
                <div className="absolute inset-0 flex items-center justify-center z-10">
                  <div className="animate-stamp font-display text-7xl text-accent-green border-4 border-accent-green px-8 py-2 rotate-[-15deg] opacity-80">
                    SOLD
                  </div>
                </div>
              )}

              <div className="flex items-start gap-6">
                <PlayerPhoto
                  src={currentPlayer.photo_url}
                  alt={currentPlayer.name}
                  fallbackText="PLAYER PHOTO"
                  className="w-36 h-40 rounded-xl border border-border shrink-0"
                />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-3 mb-2">
                    <h2 className="font-display text-5xl tracking-wider">{currentPlayer.name}</h2>
                    <StatusBadge status={currentPlayer.status} size="md" />
                  </div>
                  <div className="flex items-center gap-4 text-txt-secondary text-sm">
                    <span className="px-3 py-1 bg-surface-secondary rounded-full">{currentPlayer.role}</span>
                    <span className="px-3 py-1 bg-gold/10 text-gold rounded-full">{currentPlayer.category || "Category 1"}</span>
                    {currentPlayer.country && <span>{currentPlayer.country}</span>}
                    <span className="font-mono">Base: {formatPrice(currentPlayer.base_price)}</span>
                  </div>
                </div>
              </div>

              {currentPlayer.stats && Object.entries(currentPlayer.stats).some(([, value]) => value !== null && value !== undefined && String(value).trim() !== "") && (
                <div className="mt-6 border-t border-border pt-5">
                  <h3 className="font-display text-lg tracking-wider mb-3">PLAYER STATISTICS</h3>
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                    {([
                      ["matches", "Matches"], ["runs", "Runs"], ["batting_average", "Batting Avg."],
                      ["strike_rate", "Strike Rate"], ["highest_score", "Highest Score"],
                      ["fifties", "50s"], ["hundreds", "100s"], ["wickets", "Wickets"],
                      ["bowling_average", "Bowling Avg."], ["economy", "Economy"],
                      ["best_bowling", "Best Bowling"], ["catches", "Catches"], ["run_outs", "Run Outs"],
                    ] as const).filter(([key]) => {
                      const value = currentPlayer.stats?.[key];
                      return value !== null && value !== undefined && String(value).trim() !== "";
                    }).map(([key, label], idx) => (
                      <div
                        key={key}
                        className={clsx(
                          "rounded-lg bg-surface-secondary border border-border p-3 border-l-4",
                          idx % 2 === 0 ? "border-l-accent-blue" : "border-l-gold"
                        )}
                      >
                        <p className="text-[10px] uppercase tracking-wider text-txt-secondary">{label}</p>
                        <p className="font-mono text-xl text-txt-primary font-bold mt-1">{String(currentPlayer.stats?.[key])}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Current Bid */}
              <div className="mt-8 flex items-center justify-between">
                <div>
                  <p className="text-txt-secondary text-sm uppercase tracking-wider mb-1">Current Highest Bid</p>
                  <p className="font-mono text-5xl text-gold animate-bid-pulse" key={auctionState?.current_highest_bid}>
                    {formatPrice(auctionState?.current_highest_bid ?? 0)}
                  </p>
                  {highestTeam ? (
                    <div className="flex items-center gap-2.5 mt-2">
                      <TeamLogo src={highestTeam.logo_url} name={highestTeam.name} color={highestTeam.primary_color} size="sm" />
                      <span className="font-medium">{highestTeam.name}</span>
                    </div>
                  ) : (
                    <p className="text-txt-secondary text-sm mt-2">Starting bid (no team yet)</p>
                  )}
                </div>

                {settings?.timer_enabled && (
                  <CountdownTimer timerExpiresAt={auctionState?.timer_expires_at} />
                )}
              </div>
            </div>
          ) : (
            <div className="bg-surface-card border border-border rounded-2xl p-12 text-center">
              {showSoldStamp && lastSoldPlayer ? (
                <div className="animate-stamp font-display text-6xl text-accent-green border-4 border-accent-green inline-block px-8 py-2 rotate-[-15deg] mb-4">
                  SOLD
                </div>
              ) : (
                <div className="text-txt-secondary">
                  <Gavel size={48} className="mx-auto mb-4 opacity-30" />
                  <p className="font-display text-2xl tracking-wider">
                    {auctionState?.status === "setup" ? "AUCTION NOT STARTED" :
                     auctionState?.status === "completed" ? "AUCTION COMPLETE" :
                     "SELECT NEXT PLAYER"}
                  </p>
                </div>
              )}
            </div>
          )}

          {/* Action Buttons */}
          <div className="flex flex-wrap gap-3">
            <button
              onClick={handleNextPlayer}
              disabled={!isLive || hasPlayerOnBlock || roundRemainingCount === 0 || processingAction !== null}
              className="flex items-center gap-2 px-6 py-3 bg-gold hover:bg-gold-dim text-surface-primary font-display tracking-wider rounded-lg transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
            >
              <SkipForward size={18} /> NEXT PLAYER ({roundRemainingCount})
            </button>
            <button
              onClick={handleSell}
              disabled={!hasPlayerOnBlock || !auctionState?.current_highest_team_id || processingAction !== null}
              className="flex items-center gap-2 px-6 py-3 bg-accent-green hover:bg-accent-green/80 text-white font-display tracking-wider rounded-lg transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
            >
              <Gavel size={18} /> SELL
            </button>
            <button
              onClick={handleMarkUnsold}
              disabled={!hasPlayerOnBlock || !!auctionState?.current_highest_team_id || processingAction !== null}
              title={auctionState?.current_highest_team_id ? "Cannot mark unsold — a bid has been placed" : undefined}
              className="flex items-center gap-2 px-6 py-3 border border-border hover:border-accent-red text-txt-secondary hover:text-accent-red font-display tracking-wider rounded-lg transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
            >
              <XCircle size={18} /> UNSOLD
            </button>
            {lastSoldPlayer && (
              <button
                onClick={handleUndo}
                disabled={processingAction !== null}
                className="flex items-center gap-2 px-6 py-3 border border-border hover:border-yellow-500 text-txt-secondary hover:text-yellow-400 font-display tracking-wider rounded-lg transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
              >
                <Undo2 size={18} /> UNDO
              </button>
            )}
            {isLive && !hasPlayerOnBlock && roundRemainingCount === 0 && !roundInfo.isUnsoldRound && roundInfo.displayRound < 4 && (
              <button
                onClick={handleAdvanceRound}
                disabled={processingAction !== null}
                className="flex items-center gap-2 px-6 py-3 bg-accent-blue hover:bg-accent-blue/80 text-white font-display tracking-wider rounded-lg transition-colors disabled:opacity-40"
              >
                <ArrowRight size={18} /> START ROUND {roundInfo.displayRound + 1}
              </button>
            )}
            {isLive && !hasPlayerOnBlock && roundRemainingCount === 0 && (roundInfo.displayRound >= 4 || roundInfo.isUnsoldRound) && unsoldCount > 0 && (
              <button
                onClick={handleStartUnsoldRound}
                disabled={processingAction !== null}
                className="flex items-center gap-2 px-6 py-3 border border-gold/60 bg-gold/10 text-gold hover:bg-gold/20 font-display tracking-wider rounded-lg transition-colors disabled:opacity-40"
              >
                <RotateCcw size={18} />{" "}
                {roundInfo.isUnsoldRound
                  ? `UNSOLD CYCLE ${roundInfo.cycle + 1} (${unsoldCount})`
                  : `START ROUND 5 — UNSOLD (${unsoldCount})`}
              </button>
            )}
            {isLive && !hasPlayerOnBlock && unsoldCount === 0 && (
              <button
                onClick={handleCompleteAuction}
                disabled={!completionCheck.ready || processingAction !== null}
                title={completionCheck.message ?? undefined}
                className="flex items-center gap-2 px-6 py-3 bg-accent-green hover:bg-accent-green/80 text-white font-display tracking-wider rounded-lg transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <CheckCircle2 size={18} /> COMPLETE AUCTION
              </button>
            )}
          </div>

          {/* Bid History */}
          {hasPlayerOnBlock && bids.length > 0 && (
            <div className="bg-surface-card border border-border rounded-xl p-4">
              <h3 className="font-display text-lg tracking-wider mb-3">BID HISTORY</h3>
              <div className="space-y-2 max-h-48 overflow-y-auto">
                {bids.map((bid) => {
                  const bidTeam = teams.find((t) => t.id === bid.team_id);
                  return (
                    <div key={bid.id} className="flex items-center justify-between py-2 px-3 rounded-lg bg-surface-secondary/50">
                      <div className="flex items-center gap-2">
                        <div className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: bidTeam?.primary_color ?? "#666" }} />
                        <span className="text-sm">{bidTeam?.name ?? "Unknown"}</span>
                      </div>
                      <span className="font-mono text-gold text-sm">{formatPrice(bid.amount)}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Remaining Players Queue */}
          <RemainingPlayersPanel players={unsoldPlayers} auctionState={auctionState} settings={settings} />
        </div>

        {/* Right Sidebar — Teams */}
        <div className="w-80 shrink-0">
          <h3 className="font-display text-lg tracking-wider mb-4 flex items-center gap-2">
            <Users size={18} /> ALL TEAMS
          </h3>
          <div className="space-y-3">
            {teams.map((team) => (
              <TeamSidebarCard
                key={team.id}
                team={team}
                settings={settings}
                auctionState={auctionState}
                isHighest={team.id === auctionState?.current_highest_team_id}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function TeamSidebarCard({
  team, settings, auctionState, isHighest,
}: {
  team: Team;
  settings: import("@/types").AuctionSettings | null;
  auctionState: AuctionState | null;
  isHighest: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const [squad, setSquad] = useState<Player[]>([]);

  useEffect(() => {
    const fetchSquad = () => {
      supabase
        .from("players")
        .select("*")
        .eq("sold_to", team.id)
        .then(({ data }) => {
          if (data) setSquad(data);
        });
    };
    fetchSquad();
    const interval = setInterval(fetchSquad, 2000);
    return () => clearInterval(interval);
  }, [team.id, team.budget_remaining]);

  const maxBid = settings ? calculateMaxBid(team, squad.length, settings) : team.budget_remaining;
  const isSquadFull = settings ? squad.length >= settings.max_players_per_team : false;
  const roundInfo = getActiveRoundInfo(auctionState, settings);
  const restriction = getTeamRoundRestriction(
    team.id,
    roundInfo.roleFilter === "Any" ? undefined : roundInfo.roleFilter,
    squad,
    auctionState,
    settings
  );
  const isRoundRestricted = restriction.blocked;

  return (
    <div className={clsx(
      "bg-surface-card border rounded-xl overflow-hidden transition-all",
      isHighest ? "border-gold animate-gold-glow" : "border-border",
      (isSquadFull || isRoundRestricted) && "opacity-60"
    )}>
      <button
        onClick={() => setExpanded(!expanded)}
        className="w-full p-3 flex items-center gap-3 text-left"
      >
        <div className="w-2 h-10 rounded-full shrink-0" style={{ backgroundColor: team.primary_color }} />
        <TeamLogo src={team.logo_url} name={team.name} color={team.primary_color} size="sm" />
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <p className="font-medium text-sm truncate">{team.name}</p>
            {isRoundRestricted && (
              <span className="px-1.5 py-0.5 rounded bg-accent-red/20 text-accent-red text-[9px] font-bold uppercase shrink-0">
                R{roundInfo.displayRound} Cap
              </span>
            )}
          </div>
          <div className="flex items-center gap-3 text-xs text-txt-secondary">
            <span className="font-mono">{formatPrice(team.budget_remaining)}</span>
            <span>{squad.length}{settings ? `/${settings.max_players_per_team}` : ""}</span>
            {restriction.label && (
              <span className="font-mono text-[10px] text-gold">{restriction.label}</span>
            )}
          </div>
          <p className="text-[10px] text-txt-secondary font-mono mt-0.5">
            Max bid: {formatPrice(Math.max(0, maxBid))}
          </p>
        </div>
        {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
      </button>
      {expanded && squad.length > 0 && (
        <div className="px-3 pb-3 space-y-1 border-t border-border/50 pt-2">
          {squad.map((p) => (
            <div key={p.id} className="flex justify-between text-xs">
              <span className="text-txt-secondary truncate">{p.name}</span>
              <span className="font-mono text-gold shrink-0 ml-2">{formatPrice(p.sold_price ?? 0)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function RemainingPlayersPanel({
  players,
  auctionState,
  settings,
}: {
  players: Player[];
  auctionState: AuctionState | null;
  settings: AuctionSettings | null;
}) {
  const [expanded, setExpanded] = useState(false);

  if (players.length === 0) return null;

  const isUnsoldRound = Boolean(auctionState?.unsold_round_active) || (auctionState?.current_round ?? 1) >= 5;
  const roundMetas = getRoundMetas(settings);

  const groupedPlayers = isUnsoldRound
    ? [
        {
          name: "Round 5 — Unsold Pool (All Categories)",
          players: [...players].sort(
            (a, b) =>
              (a.queue_order ?? Number.MAX_SAFE_INTEGER) -
              (b.queue_order ?? Number.MAX_SAFE_INTEGER)
          ),
        },
      ]
    : roundMetas.slice(0, 4)
        .map((meta) => ({
          name: meta.title,
          players: players
            .filter(
              (p) =>
                (p.auction_round ?? 1) === meta.round && !Boolean(p.main_auction_done)
            )
            .sort(
              (a, b) =>
                (a.queue_order ?? Number.MAX_SAFE_INTEGER) -
                (b.queue_order ?? Number.MAX_SAFE_INTEGER)
            ),
        }))
        .concat([
          {
            name: "Deferred to Round 5 (Unsold)",
            players: players.filter((p) => Boolean(p.main_auction_done)),
          },
        ])
        .filter((group) => group.players.length > 0);

  return (
    <div className="bg-surface-card border border-border rounded-xl overflow-hidden">
      <button
        onClick={() => setExpanded(!expanded)}
        className="w-full p-4 flex items-center justify-between text-left"
      >
        <div className="flex items-center gap-2">
          <List size={16} className="text-txt-secondary" />
          <h3 className="font-display text-lg tracking-wider">REMAINING PLAYERS BY ROUND</h3>
          <span className="ml-1 px-2.5 py-0.5 bg-gold/20 text-gold text-xs font-semibold rounded-full">
            {players.length}
          </span>
        </div>
        <div className="flex items-center gap-3">
          {expanded ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
        </div>
      </button>
      {expanded && (
        <div className="px-4 pb-4 border-t border-border/50">
          <div className="max-h-96 overflow-y-auto space-y-4 pt-3">
            {groupedPlayers.map((group) => (
              <section key={group.name}>
                <div className="sticky top-0 bg-surface-card py-2 mb-1 flex items-center justify-between border-b border-border/50">
                  <h4 className="font-display tracking-wider text-gold">{group.name}</h4>
                  <span className="text-xs text-txt-secondary">{group.players.length} players</span>
                </div>
                <div className="space-y-1">
                  {group.players.map((player, index) => (
                    <div key={player.id} className="flex items-center justify-between py-1.5 px-2 rounded-lg hover:bg-surface-secondary/30">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-[10px] text-txt-secondary font-mono w-5 shrink-0">{index + 1}</span>
                        <span className="text-sm truncate">{player.name}</span>
                        <span className="text-[10px] text-txt-secondary px-1.5 py-0.5 bg-surface-secondary rounded-full shrink-0">{player.role}</span>
                      </div>
                      <span className="font-mono text-xs text-gold shrink-0 ml-2">{formatPrice(player.base_price)}</span>
                    </div>
                  ))}
                </div>
              </section>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
