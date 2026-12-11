"use client";

import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useRouter } from "next/navigation";
import { getSession, clearSession } from "@/lib/session";
import { supabase } from "@/lib/supabase";
import { useAuctionState } from "@/lib/useAuctionState";
import { useAuctionOutcome } from "@/lib/useAuctionOutcome";
import { useCountdown } from "@/lib/useCountdown";
import { formatPrice } from "@/lib/formatPrice";
import { calculateMaxBid, getRemainingMandatorySlots } from "@/lib/budgetCalc";
import { getBidIncrement, getMinNextBid } from "@/lib/bidIncrement";
import { getActiveRoundInfo, getTeamRoundRestriction } from "@/lib/auctionRules";
import {
  fetchSavedAuctionSnapshot,
  resolveTeamSheetSources,
  type SavedAuctionSnapshot,
  type SavedTeamSheet,
} from "@/lib/savedTeams";
import { useTeamSheetExport } from "@/lib/useTeamSheetExport";
import CountdownTimer from "@/components/CountdownTimer";
import { PlayerPhoto, TeamLogo } from "@/components/AvatarMedia";
import AuctionOutcomeOverlay from "@/components/AuctionOutcomeOverlay";
import RoundRoadmapBanner from "@/components/RoundRoadmapBanner";
import type { Player, Team, SessionData } from "@/types";
import { LogOut, Plus, Minus, ChevronDown, ChevronUp, Trophy, AlertTriangle, List, Download, CheckCircle2 } from "lucide-react";
import clsx from "clsx";
import { toast } from "sonner";

export default function TeamPage() {
  const router = useRouter();
  const [session, setSessionState] = useState<SessionData | null>(null);
  const [myTeam, setMyTeam] = useState<Team | null>(null);
  const [mySquad, setMySquad] = useState<Player[]>([]);
  const { auctionState, settings, currentPlayer, teams, isLoading } = useAuctionState();
  const { outcome } = useAuctionOutcome(auctionState?.current_player_id, teams);
  const { isExpired } = useCountdown(auctionState?.timer_expires_at);

  const [bidAmount, setBidAmount] = useState(0);
  const [bidding, setBidding] = useState(false);
  const [wasHighest, setWasHighest] = useState(false);
  const [unsoldPlayers, setUnsoldPlayers] = useState<Player[]>([]);
  const [allSoldPlayers, setAllSoldPlayers] = useState<Player[]>([]);
  const [savedSnapshot, setSavedSnapshot] = useState<SavedAuctionSnapshot | null>(null);
  const [bidLockUntil, setBidLockUntil] = useState<number>(0);
  const [bidLockSeconds, setBidLockSeconds] = useState<number>(0);
  const lastBidSignatureRef = useRef<string>("");

  const {
    downloadingTeamId,
    downloadingAll,
    isExporting,
    exportTeamSheet,
    exportAllTeamSheets,
  } = useTeamSheetExport(savedSnapshot?.savedAt);

  useEffect(() => {
    const s = getSession();
    if (!s || s.role !== "team" || !s.teamId) {
      router.push("/");
      return;
    }
    setSessionState(s);
  }, [router]);

  const fetchMyTeam = useCallback(async () => {
    if (!session?.teamId) return;
    const { data } = await supabase.from("teams").select("*").eq("id", session.teamId).single();
    if (data) setMyTeam(data);
  }, [session?.teamId]);

  const fetchMySquad = useCallback(async () => {
    if (!session?.teamId) return;
    const { data } = await supabase.from("players").select("*").eq("sold_to", session.teamId).order("sold_price", { ascending: false });
    if (data) setMySquad(data);
  }, [session?.teamId]);

  const fetchUnsoldPlayers = useCallback(async () => {
    const { data } = await supabase
      .from("players")
      .select("*")
      .eq("status", "unsold")
      .order("name", { ascending: true });
    if (data) setUnsoldPlayers(data);
  }, []);

  const fetchAllSoldAndSaved = useCallback(async () => {
    const [{ data: soldData }, snap] = await Promise.all([
      supabase.from("players").select("*").eq("status", "sold").order("sold_price", { ascending: false }),
      fetchSavedAuctionSnapshot(),
    ]);
    if (soldData) setAllSoldPlayers(soldData);
    setSavedSnapshot(snap);
  }, []);

  useEffect(() => {
    fetchMyTeam();
    fetchMySquad();
    fetchUnsoldPlayers();
    fetchAllSoldAndSaved();
  }, [fetchMyTeam, fetchMySquad, fetchUnsoldPlayers, fetchAllSoldAndSaved]);

  // Poll team-specific data every 2s
  useEffect(() => {
    const interval = setInterval(() => {
      fetchMyTeam();
      fetchMySquad();
      fetchUnsoldPlayers();
      fetchAllSoldAndSaved();
    }, 2000);
    return () => clearInterval(interval);
  }, [fetchMyTeam, fetchMySquad, fetchUnsoldPlayers, fetchAllSoldAndSaved]);

  // Calculate max bid
  const maxBid = useMemo(() => {
    if (!myTeam || !settings) return 0;
    return calculateMaxBid(myTeam, mySquad.length, settings);
  }, [myTeam, mySquad.length, settings]);

  const remainingMandatorySlots = useMemo(() => {
    if (!settings) return 0;
    return getRemainingMandatorySlots(mySquad.length, settings);
  }, [mySquad.length, settings]);

  // Active bid increment & min next bid (supports tiered increment after threshold)
  const activeIncrement = useMemo(() => {
    const base = auctionState?.current_highest_bid ?? 0;
    return getBidIncrement(base, settings);
  }, [auctionState?.current_highest_bid, settings]);

  const minNextBid = useMemo(() => {
    if (!auctionState || !settings) return 0;
    return getMinNextBid(
      auctionState.current_highest_bid,
      Boolean(auctionState.current_highest_team_id),
      settings
    );
  }, [auctionState, settings]);

  // Set default bid amount when player/bid changes
  useEffect(() => {
    if (minNextBid > 0) {
      setBidAmount(minNextBid);
    }
  }, [minNextBid]);

  // Track if we were outbid
  useEffect(() => {
    if (session?.teamId && auctionState?.current_highest_team_id) {
      if (auctionState.current_highest_team_id === session.teamId) {
        setWasHighest(true);
      } else if (wasHighest) {
        setWasHighest(false);
        toast.error("You've been outbid!", { duration: 3000 });
      }
    }
  }, [auctionState?.current_highest_team_id, session?.teamId, wasHighest]);

  // Reset wasHighest & bid lock on new player or cleared bid
  useEffect(() => {
    setWasHighest(false);
    if (!auctionState?.current_player_id || !auctionState?.current_highest_team_id) {
      lastBidSignatureRef.current = "";
      setBidLockUntil(0);
      setBidLockSeconds(0);
    }
  }, [auctionState?.current_player_id, auctionState?.current_highest_team_id]);

  // Lock every team's bid button for 2 seconds after every placed bid
  useEffect(() => {
    if (!auctionState?.current_player_id || !auctionState?.current_highest_team_id) return;
    const signature = `${auctionState.current_player_id}:${auctionState.current_highest_bid}:${auctionState.current_highest_team_id}`;
    if (lastBidSignatureRef.current !== signature) {
      lastBidSignatureRef.current = signature;
      setBidLockUntil(Date.now() + 2000);
    }
  }, [
    auctionState?.current_player_id,
    auctionState?.current_highest_bid,
    auctionState?.current_highest_team_id,
  ]);

  useEffect(() => {
    if (bidLockUntil <= Date.now()) {
      setBidLockSeconds(0);
      return;
    }

    const updateRemaining = () => {
      const remainingMs = bidLockUntil - Date.now();
      if (remainingMs <= 0) {
        setBidLockSeconds(0);
        return false;
      }
      setBidLockSeconds(Math.ceil(remainingMs / 1000));
      return true;
    };

    updateRemaining();
    const timer = setInterval(() => {
      if (!updateRemaining()) {
        clearInterval(timer);
      }
    }, 150);

    return () => clearInterval(timer);
  }, [bidLockUntil]);

  const isMyBidHighest = auctionState?.current_highest_team_id === session?.teamId;
  const isLive = auctionState?.status === "live";
  const hasPlayerOnBlock = !!auctionState?.current_player_id;
  const squadFull = settings ? mySquad.length >= settings.max_players_per_team : false;
  const cantAfford = maxBid < minNextBid;
  const roundInfo = getActiveRoundInfo(auctionState, settings);
  const roundRestriction = getTeamRoundRestriction(
    session?.teamId,
    currentPlayer?.role,
    mySquad,
    auctionState,
    settings
  );

  const getBidDisabledReason = (): string | null => {
    if (!isLive) return "Auction is not live";
    if (!hasPlayerOnBlock) return "No player on the block";
    if (isExpired) return "Timer has expired";
    if (roundRestriction.blocked && roundRestriction.reason) return roundRestriction.reason;
    if (bidLockSeconds > 0) return `Bid locked (${bidLockSeconds}s)`;
    if (isMyBidHighest) return "You're already the highest bidder";
    if (squadFull) return `Squad full (${mySquad.length}/${settings?.max_players_per_team})`;
    if (cantAfford) return `Cannot afford — need to reserve ${formatPrice(remainingMandatorySlots * (settings?.default_base_price ?? 0))} for ${remainingMandatorySlots} slots`;
    if (!Number.isFinite(bidAmount)) return "Enter a valid bid amount";
    if (bidAmount > maxBid) return `Exceeds max bid of ${formatPrice(maxBid)}`;
    if (bidAmount < minNextBid) return `Minimum bid is ${formatPrice(minNextBid)}`;
    return null;
  };

  const disabledReason = getBidDisabledReason();

  const handlePlaceBid = async () => {
    if (!auctionState?.current_player_id || !session?.teamId || disabledReason) return;
    setBidding(true);

    const { data, error } = await supabase.rpc("place_bid", {
      p_player_id: auctionState.current_player_id,
      p_team_id: session.teamId,
      p_amount: bidAmount,
    });

    if (error) {
      toast.error(error.message);
    } else if (data?.error) {
      toast.error(data.error);
    } else {
      setBidLockUntil(Date.now() + 2000);
      toast.success(`Bid of ${formatPrice(bidAmount)} placed!`);
    }

    setBidding(false);
  };

  const adjustBid = (direction: 1 | -1) => {
    const step = getBidIncrement(bidAmount, settings);
    const newAmount = bidAmount + direction * step;
    if (direction === -1 && newAmount < minNextBid && bidAmount > minNextBid) {
      setBidAmount(minNextBid);
      return;
    }
    if (newAmount >= minNextBid && newAmount <= maxBid) {
      setBidAmount(newAmount);
    }
  };

  const highestTeam = teams.find((t) => t.id === auctionState?.current_highest_team_id);
  const totalSpent = myTeam ? myTeam.budget - myTeam.budget_remaining : 0;
  const budgetPct = myTeam ? (totalSpent / myTeam.budget) * 100 : 0;

  const teamSheets = useMemo(
    () => resolveTeamSheetSources(teams, allSoldPlayers, savedSnapshot),
    [teams, allSoldPlayers, savedSnapshot]
  );
  const teamSheetMap = useMemo(
    () => new Map(teamSheets.map((sheet, idx) => [sheet.id, { sheet, idx }])),
    [teamSheets]
  );
  const mySheetEntry = session?.teamId ? teamSheetMap.get(session.teamId) : undefined;
  const isAuctionFinished = auctionState?.status === "completed";

  if (isLoading || !session) {
    return <div className="min-h-screen flex items-center justify-center"><div className="skeleton w-96 h-64 rounded-2xl" /></div>;
  }

  return (
    <div className="min-h-screen relative z-10">
      <AuctionOutcomeOverlay outcome={outcome} />
      {/* Header — Cricbuzz Emerald */}
      <header className="sticky top-0 z-40 bg-[#009270] text-white border-b border-[#007458] shadow-sm">
        <div className="max-w-4xl mx-auto px-6 py-3 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <h1 className="font-display text-3xl text-white tracking-wider">TCL ALIRAJPUR</h1>
            <div className="flex items-center gap-2">
              {myTeam && (
                <TeamLogo
                  src={myTeam.logo_url}
                  name={myTeam.name}
                  color={myTeam.primary_color}
                  size="sm"
                />
              )}
              <span className="text-sm font-semibold text-white">{session.teamName}</span>
            </div>
          </div>
          <button onClick={() => { clearSession(); router.push("/"); }} className="flex items-center gap-2 text-emerald-50 hover:text-white transition-colors text-sm">
            <LogOut size={16} /> Exit
          </button>
        </div>
      </header>

      <div className="max-w-4xl mx-auto px-6 py-6 space-y-6">
        <RoundRoadmapBanner
          auctionState={auctionState}
          settings={settings}
          extraRight={
            roundRestriction.label ? (
              <span
                className={clsx(
                  "px-2.5 py-0.5 rounded-full text-xs font-mono font-semibold",
                  roundRestriction.blocked
                    ? "bg-accent-red/20 text-accent-red"
                    : "bg-gold/15 text-gold"
                )}
              >
                Your Team — {roundRestriction.label}
              </span>
            ) : undefined
          }
        />

        {(isAuctionFinished || savedSnapshot) && (
          <div className="bg-accent-green/10 border border-accent-green/40 rounded-2xl p-5 flex items-center justify-between gap-4 flex-wrap">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-accent-green">
                <CheckCircle2 size={18} />
                <h2 className="font-display text-xl tracking-wider">
                  {isAuctionFinished
                    ? "AUCTION FINISHED — OFFICIAL TEAM SHEETS SAVED"
                    : "SAVED AUCTION TEAM SHEETS AVAILABLE"}
                </h2>
              </div>
              <p className="text-xs text-txt-secondary">
                Download any team&apos;s official PDF squad sheet with team logo and player photos below.
              </p>
            </div>
            <div className="flex items-center gap-2.5 flex-wrap">
              {mySheetEntry && (
                <button
                  type="button"
                  disabled={isExporting}
                  onClick={() =>
                    exportTeamSheet(
                      mySheetEntry.sheet,
                      mySheetEntry.idx,
                      teamSheets.length
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-gold hover:bg-gold-dim text-surface-primary text-xs font-semibold transition-colors disabled:opacity-50"
                >
                  <Download size={14} />
                  {downloadingTeamId === mySheetEntry.sheet.id
                    ? "Preparing PDF..."
                    : "Download My Team PDF"}
                </button>
              )}
              <button
                type="button"
                disabled={isExporting || teamSheets.length === 0}
                onClick={() => exportAllTeamSheets(teamSheets)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-gold/50 text-gold hover:bg-gold/10 text-xs font-semibold transition-colors disabled:opacity-50"
              >
                <Download size={14} />
                {downloadingAll ? "Exporting All..." : "All Teams (PDF)"}
              </button>
            </div>
          </div>
        )}

        {/* Auction Hero */}
        {currentPlayer ? (
          <div className="bg-surface-card border border-border border-t-4 border-t-gold rounded-2xl p-6 animate-slide-up">
            {roundRestriction.blocked && (
              <div className="mb-4 px-4 py-3 rounded-xl bg-accent-red/10 border border-accent-red/30 text-accent-red flex items-center gap-2">
                <AlertTriangle size={18} />
                <span className="font-display tracking-wider text-base">
                  {roundRestriction.reason} — You cannot bid further in {roundInfo.shortTitle}
                </span>
              </div>
            )}
            {/* Bid Status Banner */}
            {isMyBidHighest ? (
              <div className="mb-4 px-4 py-3 rounded-xl bg-accent-green/10 border border-accent-green/30 text-accent-green flex items-center gap-2">
                <Trophy size={18} />
                <span className="font-display tracking-wider text-lg">YOU&apos;RE THE HIGHEST BIDDER</span>
              </div>
            ) : wasHighest && auctionState?.current_highest_team_id ? (
              <div className="mb-4 px-4 py-3 rounded-xl bg-accent-red/10 border border-accent-red/30 text-accent-red flex items-center gap-2 animate-timer-pulse">
                <AlertTriangle size={18} />
                <span className="font-display tracking-wider text-lg">YOU&apos;VE BEEN OUTBID</span>
              </div>
            ) : null}

            {/* Player Info */}
            <div className="flex items-start gap-4 mb-6">
              <PlayerPhoto
                src={currentPlayer.photo_url}
                alt={currentPlayer.name}
                className="w-20 h-20 rounded-xl border border-border shrink-0"
                iconSize={28}
              />
              <div className="flex-1">
                <h2 className="font-display text-4xl tracking-wider">{currentPlayer.name}</h2>
                <div className="flex items-center gap-3 text-txt-secondary text-sm mt-1">
                  <span className="px-2 py-0.5 bg-surface-secondary rounded-full">{currentPlayer.role}</span>
                  {currentPlayer.country && <span>{currentPlayer.country}</span>}
                  <span className="font-mono">Base: {formatPrice(currentPlayer.base_price)}</span>
                </div>
              </div>
              {settings?.timer_enabled && (
                <CountdownTimer timerExpiresAt={auctionState?.timer_expires_at} size="sm" />
              )}
            </div>

            {/* Current Bid */}
            <div className="flex items-center justify-between mb-6 px-4 py-3 bg-surface-secondary rounded-xl">
              <div>
                <p className="text-xs text-txt-secondary uppercase tracking-wider">Highest Bid</p>
                <p className="font-mono text-3xl text-gold" key={auctionState?.current_highest_bid}>
                  {formatPrice(auctionState?.current_highest_bid ?? 0)}
                </p>
                {highestTeam && (
                  <div className="flex items-center gap-2 mt-1">
                    <TeamLogo
                      src={highestTeam.logo_url}
                      name={highestTeam.name}
                      color={highestTeam.primary_color}
                      size="sm"
                    />
                    <span className="text-sm text-txt-secondary">{highestTeam.name}</span>
                  </div>
                )}
              </div>
              <div className="text-right text-xs text-txt-secondary">
                <p>Max bid: <span className="font-mono text-gold">{formatPrice(Math.max(0, maxBid))}</span></p>
                {remainingMandatorySlots > 0 && (
                  <p className="mt-1">Reserving for {remainingMandatorySlots} mandatory slot{remainingMandatorySlots > 1 ? "s" : ""}</p>
                )}
              </div>
            </div>

            {/* Bid Input */}
            <div className="flex items-center gap-3">
              <button
                onClick={() => adjustBid(-1)}
                disabled={bidAmount <= minNextBid}
                className="p-3 bg-surface-secondary border border-border rounded-xl hover:border-txt-secondary transition-colors disabled:opacity-30"
              >
                <Minus size={20} />
              </button>

              <div className="flex-1 relative">
                <input
                  type="number"
                  value={bidAmount}
                  onChange={(e) => setBidAmount(Number(e.target.value))}
                  min={minNextBid}
                  max={maxBid}
                  step={activeIncrement}
                  className="w-full px-4 py-4 bg-surface-secondary border border-border rounded-xl text-center font-mono text-2xl text-gold focus:outline-none focus:border-gold"
                />
                <p className="text-center text-xs text-txt-secondary mt-1">
                  {formatPrice(bidAmount)} · Step +{formatPrice(activeIncrement)}
                </p>
              </div>

              <button
                onClick={() => adjustBid(1)}
                disabled={bidAmount + getBidIncrement(bidAmount, settings) > maxBid}
                className="p-3 bg-surface-secondary border border-border rounded-xl hover:border-txt-secondary transition-colors disabled:opacity-30"
              >
                <Plus size={20} />
              </button>
            </div>

            <button
              onClick={handlePlaceBid}
              disabled={!!disabledReason || bidding}
              className={clsx(
                "w-full mt-4 py-4 font-display text-2xl tracking-wider rounded-xl transition-all",
                disabledReason
                  ? "bg-surface-secondary text-txt-secondary border border-border cursor-not-allowed"
                  : "bg-gold hover:bg-gold-dim text-surface-primary"
              )}
            >
              {bidding ? "PLACING BID..." : disabledReason ?? "PLACE BID"}
            </button>

            {isExpired && (
              <p className="text-center text-accent-red text-sm mt-2 font-display tracking-wider">
                TIME&apos;S UP — WAITING FOR AUCTIONEER
              </p>
            )}
          </div>
        ) : (
          <div className="bg-surface-card border border-border rounded-2xl p-12 text-center">
            <p className="text-txt-secondary font-display text-2xl tracking-wider">
              {auctionState?.status === "setup"
                ? "WAITING FOR AUCTION TO START"
                : auctionState?.status === "paused"
                  ? "AUCTION PAUSED"
                  : auctionState?.status === "completed"
                    ? "AUCTION COMPLETE"
                    : "WAITING FOR NEXT PLAYER"}
            </p>
            {auctionState?.current_round && auctionState.current_round > 1 && (
              <p className="text-gold text-sm mt-2">Round {auctionState.current_round}</p>
            )}
          </div>
        )}

        {/* My Squad */}
        {myTeam && (
          <div className="bg-surface-card border border-border rounded-2xl p-6">
            <div className="flex items-center justify-between gap-3 flex-wrap mb-4">
              <div className="flex items-center gap-3">
                <h3 className="font-display text-xl tracking-wider">YOUR SQUAD</h3>
                <span className="text-sm text-txt-secondary">
                  {mySquad.length}{settings ? `/${settings.max_players_per_team}` : ""} players
                </span>
              </div>
              {mySheetEntry && (
                <button
                  type="button"
                  disabled={isExporting}
                  onClick={() =>
                    exportTeamSheet(
                      mySheetEntry.sheet,
                      mySheetEntry.idx,
                      teamSheets.length
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-gold/40 text-gold hover:bg-gold/10 text-xs font-medium transition-colors disabled:opacity-50"
                >
                  <Download size={13} />
                  {downloadingTeamId === mySheetEntry.sheet.id
                    ? "Generating PDF..."
                    : "Download Team Sheet (PDF)"}
                </button>
              )}
            </div>

            {/* Budget Bar */}
            <div className="mb-6">
              <div className="flex justify-between text-sm mb-2">
                <span className="font-mono text-2xl text-gold">{formatPrice(myTeam.budget_remaining)}</span>
                <span className="text-txt-secondary self-end">of {formatPrice(myTeam.budget)}</span>
              </div>
              <div className="h-3 bg-surface-secondary rounded-full overflow-hidden">
                <div className="h-full bg-gold rounded-full transition-all duration-500" style={{ width: `${100 - budgetPct}%` }} />
              </div>
              <div className="flex justify-between text-xs text-txt-secondary mt-1">
                <span>Spent: {formatPrice(totalSpent)}</span>
                <span>{Math.round(100 - budgetPct)}% remaining</span>
              </div>
            </div>

            {/* Squad table */}
            {mySquad.length > 0 ? (
              <div className="space-y-2">
                {mySquad.map((p) => (
                  <div key={p.id} className="flex items-center justify-between py-2 px-3 bg-surface-secondary/50 rounded-lg gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <PlayerPhoto
                        src={p.photo_url}
                        alt={p.name}
                        className="w-8 h-8 rounded-lg border border-border shrink-0"
                        iconSize={16}
                      />
                      <div className="min-w-0">
                        <span className="font-medium text-sm truncate block">{p.name}</span>
                        <span className="text-xs text-txt-secondary">{p.role}</span>
                      </div>
                    </div>
                    <span className="font-mono text-gold text-sm shrink-0">{formatPrice(p.sold_price ?? 0)}</span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-txt-secondary text-sm text-center py-4">No players yet</p>
            )}
          </div>
        )}

        {/* Remaining Players */}
        <RemainingPlayersList players={unsoldPlayers} />

        {/* All Teams Overview */}
        <div className="bg-surface-card border border-border rounded-2xl p-6">
          <div className="flex items-center justify-between gap-3 flex-wrap mb-4">
            <div>
              <h3 className="font-display text-xl tracking-wider">ALL TEAMS</h3>
              <p className="text-xs text-txt-secondary">
                Expand any team to inspect players or download any team&apos;s PDF sheet with player photos.
              </p>
            </div>
            <button
              type="button"
              disabled={isExporting || teamSheets.length === 0}
              onClick={() => exportAllTeamSheets(teamSheets)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border border-gold/40 text-gold hover:bg-gold/10 text-xs font-medium transition-colors disabled:opacity-50"
            >
              <Download size={13} />
              {downloadingAll ? "Exporting All..." : "Download All Teams (PDF)"}
            </button>
          </div>
          <div className="space-y-2">
            {teams.map((team) => {
              const entry = teamSheetMap.get(team.id);
              return (
                <TeamAccordion
                  key={team.id}
                  team={team}
                  teamSheet={entry?.sheet}
                  isMyTeam={team.id === session?.teamId}
                  downloading={downloadingTeamId === team.id}
                  isExporting={isExporting}
                  onDownload={() => {
                    if (entry) {
                      exportTeamSheet(entry.sheet, entry.idx, teamSheets.length);
                    }
                  }}
                />
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

function TeamAccordion({
  team,
  teamSheet,
  isMyTeam,
  downloading,
  isExporting,
  onDownload,
}: {
  team: Team;
  teamSheet?: SavedTeamSheet;
  isMyTeam: boolean;
  downloading: boolean;
  isExporting: boolean;
  onDownload: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const squad = teamSheet?.players ?? [];

  return (
    <div className={clsx("border rounded-xl overflow-hidden", isMyTeam ? "border-gold/50" : "border-border/50")}>
      <div className="flex items-center gap-2 px-4 py-3 hover:bg-surface-secondary/50 transition-colors">
        <button
          type="button"
          onClick={() => setExpanded(!expanded)}
          className="flex-1 flex items-center gap-3 min-w-0 text-left"
        >
          <TeamLogo src={team.logo_url} name={team.name} color={team.primary_color} size="sm" />
          <div className="flex-1 min-w-0">
            <span className="text-sm font-medium truncate block">{team.name}</span>
            <span className="text-[11px] text-txt-secondary">
              {squad.length} players · Left: {formatPrice(teamSheet?.budget_remaining ?? team.budget_remaining)}
            </span>
          </div>
          {expanded ? <ChevronUp size={14} className="shrink-0 text-txt-secondary" /> : <ChevronDown size={14} className="shrink-0 text-txt-secondary" />}
        </button>

        {teamSheet && (
          <button
            type="button"
            disabled={isExporting}
            onClick={(e) => {
              e.stopPropagation();
              onDownload();
            }}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-border text-xs text-txt-secondary hover:border-gold hover:text-gold transition-colors shrink-0 disabled:opacity-50"
            title={`Download ${team.name} auction sheet PDF with photos`}
          >
            <Download size={12} />
            {downloading ? "PDF..." : "Sheet PDF"}
          </button>
        )}
      </div>
      {expanded && (
        <div className="px-4 pb-3 pt-2 space-y-1.5 border-t border-border/30">
          {squad.length > 0 ? squad.map((p) => (
            <div key={p.id} className="flex items-center justify-between gap-2 text-xs py-1">
              <div className="flex items-center gap-2 min-w-0">
                <PlayerPhoto
                  src={p.photo_url}
                  alt={p.name}
                  className="w-7 h-7 rounded-md border border-border/60 shrink-0"
                  iconSize={14}
                />
                <div className="min-w-0">
                  <span className="text-txt-primary font-medium truncate block">{p.name}</span>
                  <span className="text-[10px] text-txt-secondary">{p.role}</span>
                </div>
              </div>
              <span className="font-mono text-gold shrink-0">{formatPrice(p.sold_price)}</span>
            </div>
          )) : (
            <p className="text-xs text-txt-secondary py-2">No players yet</p>
          )}
        </div>
      )}
    </div>
  );
}

function RemainingPlayersList({ players }: { players: Player[] }) {
  const [expanded, setExpanded] = useState(false);
  const [roleFilter, setRoleFilter] = useState("");

  if (players.length === 0) return null;

  const byRole = players.reduce<Record<string, number>>((acc, p) => {
    acc[p.role] = (acc[p.role] ?? 0) + 1;
    return acc;
  }, {});

  const filtered = roleFilter ? players.filter((p) => p.role === roleFilter) : players;

  return (
    <div className="bg-surface-card border border-border rounded-2xl overflow-hidden">
      <button
        onClick={() => setExpanded(!expanded)}
        className="w-full p-6 flex items-center justify-between text-left"
      >
        <div className="flex items-center gap-3">
          <List size={18} className="text-txt-secondary" />
          <h3 className="font-display text-xl tracking-wider">REMAINING PLAYERS</h3>
          <span className="px-2.5 py-0.5 bg-gold/20 text-gold text-xs font-semibold rounded-full">
            {players.length}
          </span>
        </div>
        <div className="flex items-center gap-3">
          <div className="flex gap-1.5 text-[10px] text-txt-secondary">
            {Object.entries(byRole).map(([role, count]) => (
              <span key={role} className="px-2 py-0.5 bg-surface-secondary rounded-full">
                {role}: {count}
              </span>
            ))}
          </div>
          {expanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
        </div>
      </button>
      {expanded && (
        <div className="px-6 pb-6 border-t border-border/50">
          <div className="flex gap-2 pt-3 pb-2 flex-wrap">
            <button
              onClick={() => setRoleFilter("")}
              className={clsx(
                "px-3 py-1 rounded-full text-xs transition-colors",
                !roleFilter ? "bg-gold/20 text-gold" : "bg-surface-secondary text-txt-secondary hover:text-txt-primary"
              )}
            >
              All ({players.length})
            </button>
            {Object.entries(byRole).map(([role, count]) => (
              <button
                key={role}
                onClick={() => setRoleFilter(roleFilter === role ? "" : role)}
                className={clsx(
                  "px-3 py-1 rounded-full text-xs transition-colors",
                  roleFilter === role ? "bg-gold/20 text-gold" : "bg-surface-secondary text-txt-secondary hover:text-txt-primary"
                )}
              >
                {role} ({count})
              </button>
            ))}
          </div>
          <div className="max-h-72 overflow-y-auto space-y-1">
            {filtered.map((p, i) => (
              <div key={p.id} className="flex items-center justify-between py-1.5 px-3 rounded-lg hover:bg-surface-secondary/30">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-[10px] text-txt-secondary font-mono w-5 shrink-0">{i + 1}</span>
                  <span className="text-sm truncate">{p.name}</span>
                  <span className="text-[10px] text-txt-secondary px-1.5 py-0.5 bg-surface-secondary rounded-full shrink-0">{p.role}</span>
                  {p.country && <span className="text-[10px] text-txt-secondary shrink-0">{p.country}</span>}
                </div>
                <span className="font-mono text-xs text-gold shrink-0 ml-2">{formatPrice(p.base_price)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
