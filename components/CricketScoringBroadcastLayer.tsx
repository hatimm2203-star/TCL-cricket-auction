"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import clsx from "clsx";
import { useLiveMatches } from "@/lib/useLiveMatchData";
import {
  computeBattingCard,
  computeBowlingCard,
  computeRequiredRate,
  computeRunRate,
  formatBallBadge,
  formatOvers,
  getThisOverBalls,
} from "@/lib/cricketScoring";
import { TeamLogo } from "@/components/AvatarMedia";
import {
  BattingStatsScene,
  BowlingStatsScene,
  CommentaryFeedScene,
  FullScorecardScene,
} from "@/components/broadcast/ScorecardAndCommentaryScenes";
import {
  HistoricalStatsScene,
  MatchResultsScene,
  MatchSummaryAndResultsScene,
  MostRunsScene,
  MostWicketsScene,
  MvpLeaderboardScene,
  PlayerRecordsScene,
  PointsTableScene,
} from "@/components/broadcast/StandingsAndRecordsScenes";
import AiCustomWindowScene from "@/components/broadcast/AiCustomWindowScene";
import {
  ManhattanGraphScene,
  WagonWheelBroadcastScene,
  WormGraphScene,
} from "@/components/broadcast/CricketGraphsScenes";
import {
  formatTclSpecialRuleLabel,
} from "@/lib/tclRules";
import {
  IncomingPlayerPopupCard,
  PlayerCardBroadcastScene,
  type IncomingPlayerEvent,
} from "@/components/broadcast/PlayerCardScene";
import {
  getBallBadgeClass,
  INNER_TILE_BG,
  PANEL_BG,
} from "@/components/broadcast/broadcastConstants";
import type {
  AiBroadcastSpec,
  BallEvent,
  Player,
  ScoringBroadcastMode,
  Team,
} from "@/types";

interface CricketScoringBroadcastLayerProps {
  mode: ScoringBroadcastMode;
  teams: Team[];
  allPlayers: Player[];
  hasTicker: boolean;
  showScorebug?: boolean;
  showCommentary?: boolean;
  showStageBadge?: boolean;
  showIncomingPlayerCard?: boolean;
  featuredPlayerId?: string | null;
  featuredPlayerRole?: string | null;
  featuredPlayerAt?: string | null;
  aiWindowSpec?: AiBroadcastSpec | null;
}

export default function CricketScoringBroadcastLayer({
  mode,
  teams,
  allPlayers,
  hasTicker,
  showScorebug = true,
  showCommentary = true,
  showStageBadge = true,
  showIncomingPlayerCard = true,
  featuredPlayerId = null,
  featuredPlayerRole = null,
  featuredPlayerAt = null,
  aiWindowSpec = null,
}: CricketScoringBroadcastLayerProps) {
  const { matches, innings, balls, featuredMatch } = useLiveMatches(1500);
  const teamMap = useMemo(() => new Map(teams.map((t) => [t.id, t])), [teams]);

  const inn1 = featuredMatch
    ? innings.find((i) => i.match_id === featuredMatch.id && i.innings_number === 1)
    : undefined;
  const inn2 = featuredMatch
    ? innings.find((i) => i.match_id === featuredMatch.id && i.innings_number === 2)
    : undefined;
  const activeInnings = featuredMatch
    ? featuredMatch.current_innings === 2
      ? inn2 ?? inn1
      : inn1
    : undefined;

  const innBalls = useMemo(
    () =>
      activeInnings
        ? balls
            .filter((b) => b.innings_id === activeInnings.id)
            .sort((a, b) => a.sequence_number - b.sequence_number)
        : [],
    [balls, activeInnings]
  );

  const latestBall: BallEvent | null =
    innBalls.length > 0 ? innBalls[innBalls.length - 1] : null;

  // Celebration banner for latest 4 / 6 / WICKET event (strictly 2 seconds on live stream)
  const lastBallIdRef = useRef<string | null>(null);
  const [celebration, setCelebration] = useState<{
    id: string;
    kind: "SIX" | "FOUR" | "WICKET";
    headline: string;
    detail: string;
  } | null>(null);

  useEffect(() => {
    if (!latestBall) return;
    if (lastBallIdRef.current === null) {
      lastBallIdRef.current = latestBall.id;
      return;
    }
    if (lastBallIdRef.current === latestBall.id) return;
    lastBallIdRef.current = latestBall.id;

    const batterName =
      allPlayers.find((p) => p.id === (latestBall.dismissed_player_id || latestBall.striker_id))
        ?.name ?? "Player";
    const zoneTag = latestBall.shot_zone ? ` • ${latestBall.shot_zone.toUpperCase()}` : "";

    if (latestBall.is_wicket) {
      setCelebration({
        id: latestBall.id,
        kind: "WICKET",
        headline: "WICKET!",
        detail: `${batterName} OUT!`,
      });
    } else if (latestBall.is_six) {
      setCelebration({
        id: latestBall.id,
        kind: "SIX",
        headline: "MAXIMUM!",
        detail: `${batterName} • 6 RUNS${zoneTag}`,
      });
    } else if (latestBall.is_four) {
      setCelebration({
        id: latestBall.id,
        kind: "FOUR",
        headline: "WHAT A BOUNDARY!",
        detail: `${batterName} • 4 RUNS${zoneTag}`,
      });
    } else {
      return;
    }

    const timer = setTimeout(() => setCelebration(null), 2000);
    return () => clearTimeout(timer);
  }, [latestBall, allPlayers]);

  // Auto-trigger Incoming Player Card whenever a new batter or bowler enters
  const lastFeaturedKeyRef = useRef<string | null>(null);
  const prevCreaseRef = useRef<{
    inningsId: string;
    striker: string | null;
    nonStriker: string | null;
    bowler: string | null;
  } | null>(null);
  const [incomingEvent, setIncomingEvent] = useState<IncomingPlayerEvent | null>(null);

  const normalizeRole = (raw?: string | null): IncomingPlayerEvent["role"] => {
    if (
      raw === "striker" ||
      raw === "non_striker" ||
      raw === "bowler" ||
      raw === "batter" ||
      raw === "spotlight"
    ) {
      return raw;
    }
    return "batter";
  };

  useEffect(() => {
    if (!showIncomingPlayerCard || !featuredPlayerId || !featuredPlayerAt) return;
    const key = `${featuredPlayerId}:${featuredPlayerAt}`;
    const ageMs = Date.now() - Date.parse(featuredPlayerAt);

    if (lastFeaturedKeyRef.current === null) {
      lastFeaturedKeyRef.current = key;
      if (Number.isFinite(ageMs) && ageMs >= -5000 && ageMs <= 15000) {
        setIncomingEvent({
          playerId: featuredPlayerId,
          role: normalizeRole(featuredPlayerRole),
          eventKey: key,
        });
      }
      return;
    }

    if (lastFeaturedKeyRef.current === key) return;
    lastFeaturedKeyRef.current = key;
    if (!Number.isFinite(ageMs) || ageMs <= 30000) {
      setIncomingEvent({
        playerId: featuredPlayerId,
        role: normalizeRole(featuredPlayerRole),
        eventKey: key,
      });
    }
  }, [showIncomingPlayerCard, featuredPlayerId, featuredPlayerRole, featuredPlayerAt]);

  // Fallback detector directly on match_innings player changes (non-swap)
  useEffect(() => {
    if (!showIncomingPlayerCard || !activeInnings) return;
    const cur = {
      inningsId: activeInnings.id,
      striker: activeInnings.striker_player_id ?? null,
      nonStriker: activeInnings.non_striker_player_id ?? null,
      bowler: activeInnings.current_bowler_id ?? null,
    };
    const prev = prevCreaseRef.current;
    if (!prev || prev.inningsId !== cur.inningsId) {
      prevCreaseRef.current = cur;
      return;
    }

    let detected: { playerId: string; role: IncomingPlayerEvent["role"] } | null = null;
    if (cur.striker && cur.striker !== prev.striker && cur.striker !== prev.nonStriker) {
      detected = { playerId: cur.striker, role: "striker" };
    } else if (
      cur.nonStriker &&
      cur.nonStriker !== prev.nonStriker &&
      cur.nonStriker !== prev.striker
    ) {
      detected = { playerId: cur.nonStriker, role: "non_striker" };
    } else if (cur.bowler && cur.bowler !== prev.bowler) {
      detected = { playerId: cur.bowler, role: "bowler" };
    }

    prevCreaseRef.current = cur;

    if (detected) {
      setIncomingEvent((existing) =>
        existing?.playerId === detected.playerId && existing.role === detected.role
          ? existing
          : {
              playerId: detected.playerId,
              role: detected.role,
              eventKey: `local-${detected.playerId}-${Date.now()}`,
            }
      );
    }
  }, [
    showIncomingPlayerCard,
    activeInnings,
    activeInnings?.id,
    activeInnings?.striker_player_id,
    activeInnings?.non_striker_player_id,
    activeInnings?.current_bowler_id,
  ]);

  useEffect(() => {
    if (!incomingEvent) return;
    const timer = setTimeout(() => setIncomingEvent(null), 10000);
    return () => clearTimeout(timer);
  }, [incomingEvent]);

  const battingCard = useMemo(
    () =>
      activeInnings
        ? computeBattingCard(
            innBalls,
            allPlayers,
            activeInnings.striker_player_id,
            activeInnings.non_striker_player_id
          )
        : [],
    [activeInnings, innBalls, allPlayers]
  );

  const bowlingCard = useMemo(
    () =>
      activeInnings
        ? computeBowlingCard(innBalls, allPlayers, activeInnings.current_bowler_id)
        : [],
    [activeInnings, innBalls, allPlayers]
  );

  const striker = battingCard.find(
    (b) => b.playerId === activeInnings?.striker_player_id
  );
  const nonStriker = battingCard.find(
    (b) => b.playerId === activeInnings?.non_striker_player_id
  );
  const bowler = bowlingCard.find(
    (bw) => bw.playerId === activeInnings?.current_bowler_id
  );
  const thisOver = activeInnings
    ? getThisOverBalls(innBalls, activeInnings.legal_balls)
    : { overNumber: 0, balls: [] };

  const batTeam = activeInnings ? teamMap.get(activeInnings.batting_team_id) : undefined;
  const bowlTeam = activeInnings ? teamMap.get(activeInnings.bowling_team_id) : undefined;
  const bottomPx = hasTicker ? 82 : 28;

  const teamA = featuredMatch ? teamMap.get(featuredMatch.team_a_id) : undefined;
  const teamB = featuredMatch ? teamMap.get(featuredMatch.team_b_id) : undefined;

  const celebrationStinger = celebration ? (
    <div
      key={celebration.id}
      className="absolute left-1/2 -translate-x-1/2 z-40 pointer-events-none animate-stinger-2s"
      style={{ bottom: bottomPx + 132 }}
    >
      <div
        className={clsx(
          "px-9 py-4 rounded-2xl border-2 shadow-[0_12px_40px_rgba(0,0,0,0.75)] flex items-center gap-4",
          celebration.kind === "WICKET"
            ? "bg-gradient-to-r from-rose-950 via-red-800 to-rose-950 border-rose-300 text-white"
            : celebration.kind === "SIX"
              ? "bg-gradient-to-r from-purple-950 via-fuchsia-800 to-amber-700 border-amber-300 text-white"
              : "bg-gradient-to-r from-slate-950 via-sky-800 to-cyan-700 border-cyan-300 text-white"
        )}
      >
        <span
          className={clsx(
            "px-4 py-1 rounded-xl font-display text-4xl tracking-wider shrink-0 shadow",
            celebration.kind === "WICKET"
              ? "bg-red-600 text-white"
              : celebration.kind === "SIX"
                ? "bg-amber-400 text-slate-950"
                : "bg-cyan-400 text-slate-950"
          )}
        >
          {celebration.headline}
        </span>
        <span className="font-display text-4xl tracking-wider uppercase whitespace-nowrap">
          {celebration.detail}
        </span>
      </div>
    </div>
  ) : null;

  if (mode === "ai_custom") {
    return (
      <div className="absolute inset-0 pointer-events-none">
        {celebrationStinger}
        <AiCustomWindowScene
          spec={aiWindowSpec}
          matches={matches}
          innings={innings}
          balls={balls}
          teams={teams}
          allPlayers={allPlayers}
          featuredMatch={featuredMatch}
          hasTicker={hasTicker}
        />
      </div>
    );
  }

  if (mode === "wagon_wheel") {
    return (
      <div className="absolute inset-0 pointer-events-none">
        {celebrationStinger}
        <WagonWheelBroadcastScene
          match={featuredMatch}
          innings={innings}
          balls={balls}
          teams={teams}
          hasTicker={hasTicker}
        />
      </div>
    );
  }

  if (mode === "manhattan_graph") {
    return (
      <div className="absolute inset-0 pointer-events-none">
        {celebrationStinger}
        <ManhattanGraphScene
          match={featuredMatch}
          innings={innings}
          balls={balls}
          teams={teams}
          hasTicker={hasTicker}
        />
      </div>
    );
  }

  if (mode === "worm_graph") {
    return (
      <div className="absolute inset-0 pointer-events-none">
        {celebrationStinger}
        <WormGraphScene
          match={featuredMatch}
          innings={innings}
          balls={balls}
          teams={teams}
          hasTicker={hasTicker}
        />
      </div>
    );
  }

  if (mode === "match_scorecard") {
    return (
      <div className="absolute inset-0 pointer-events-none">
        {celebrationStinger}
        <FullScorecardScene
          match={featuredMatch}
          innings={innings}
          balls={balls}
          teams={teams}
          allPlayers={allPlayers}
          hasTicker={hasTicker}
        />
      </div>
    );
  }

  if (mode === "batting_stats") {
    return (
      <div className="absolute inset-0 pointer-events-none">
        {celebrationStinger}
        <BattingStatsScene
          match={featuredMatch}
          activeInnings={activeInnings}
          innBalls={innBalls}
          teams={teams}
          allPlayers={allPlayers}
          hasTicker={hasTicker}
        />
      </div>
    );
  }

  if (mode === "bowling_stats") {
    return (
      <div className="absolute inset-0 pointer-events-none">
        {celebrationStinger}
        <BowlingStatsScene
          match={featuredMatch}
          activeInnings={activeInnings}
          innBalls={innBalls}
          teams={teams}
          allPlayers={allPlayers}
          hasTicker={hasTicker}
        />
      </div>
    );
  }

  if (mode === "points_table") {
    return (
      <div className="absolute inset-0 pointer-events-none">
        {celebrationStinger}
        <PointsTableScene
          matches={matches}
          innings={innings}
          teams={teams}
          allPlayers={allPlayers}
          hasTicker={hasTicker}
        />
      </div>
    );
  }

  if (mode === "most_runs" || mode === "leaderboards") {
    return (
      <div className="absolute inset-0 pointer-events-none">
        {celebrationStinger}
        <MostRunsScene
          balls={balls}
          teams={teams}
          allPlayers={allPlayers}
          hasTicker={hasTicker}
        />
      </div>
    );
  }

  if (mode === "most_wickets") {
    return (
      <div className="absolute inset-0 pointer-events-none">
        {celebrationStinger}
        <MostWicketsScene
          balls={balls}
          teams={teams}
          allPlayers={allPlayers}
          hasTicker={hasTicker}
        />
      </div>
    );
  }

  if (mode === "mvp_leaderboard") {
    return (
      <div className="absolute inset-0 pointer-events-none">
        {celebrationStinger}
        <MvpLeaderboardScene
          matches={matches}
          balls={balls}
          teams={teams}
          allPlayers={allPlayers}
          hasTicker={hasTicker}
        />
      </div>
    );
  }

  if (mode === "player_card") {
    return (
      <div className="absolute inset-0 pointer-events-none">
        {celebrationStinger}
        <PlayerCardBroadcastScene
          featuredPlayerId={featuredPlayerId}
          featuredPlayerRole={featuredPlayerRole}
          featuredMatch={featuredMatch}
          activeInnings={activeInnings}
          innBalls={innBalls}
          teams={teams}
          allPlayers={allPlayers}
          hasTicker={hasTicker}
        />
      </div>
    );
  }

  if (mode === "player_records") {
    return (
      <div className="absolute inset-0 pointer-events-none">
        {celebrationStinger}
        <PlayerRecordsScene
          featuredMatch={featuredMatch}
          activeInnings={activeInnings}
          innBalls={innBalls}
          teams={teams}
          allPlayers={allPlayers}
          hasTicker={hasTicker}
        />
      </div>
    );
  }

  if (mode === "match_results") {
    return (
      <div className="absolute inset-0 pointer-events-none">
        {celebrationStinger}
        <MatchResultsScene
          matches={matches}
          innings={innings}
          balls={balls}
          teams={teams}
          allPlayers={allPlayers}
          hasTicker={hasTicker}
        />
      </div>
    );
  }

  if (mode === "historical_stats") {
    return (
      <div className="absolute inset-0 pointer-events-none">
        {celebrationStinger}
        <HistoricalStatsScene
          matches={matches}
          innings={innings}
          balls={balls}
          teams={teams}
          allPlayers={allPlayers}
          hasTicker={hasTicker}
        />
      </div>
    );
  }

  if (mode === "match_summary") {
    return (
      <div className="absolute inset-0 pointer-events-none">
        {celebrationStinger}
        <MatchSummaryAndResultsScene
          featuredMatch={featuredMatch}
          matches={matches}
          innings={innings}
          balls={balls}
          teams={teams}
          allPlayers={allPlayers}
          hasTicker={hasTicker}
        />
      </div>
    );
  }

  // 'live_scoring' or 'commentary_feed': Scorebug Lower-Third (+ commentary stream when mode === 'commentary_feed')
  return (
    <div className="absolute inset-0 pointer-events-none">
      {/* Top-Left Match Info Chip beside Brand */}
      {featuredMatch && showStageBadge && (
        <div
          className="absolute top-7 left-[410px] z-20 px-4 py-2.5 rounded-2xl border border-gold/45 shadow-xl flex items-center gap-3"
          style={{ backgroundColor: PANEL_BG }}
        >
          <span className="font-mono text-xs font-bold uppercase tracking-wider text-gold">
            MATCH #{featuredMatch.match_number}
          </span>
          <span className="text-slate-300 text-xs font-semibold uppercase">
            {featuredMatch.stage} • {featuredMatch.overs_limit} OV
          </span>
        </div>
      )}

      {/* Commentary Feed Overlay above Live Scorebug */}
      {mode === "commentary_feed" && (
        <CommentaryFeedScene
          match={featuredMatch}
          activeInnings={activeInnings}
          innBalls={innBalls}
          teams={teams}
          allPlayers={allPlayers}
          hasTicker={hasTicker}
          showScorebug={showScorebug}
        />
      )}

      {/* Animated Incoming New Player Arrival Card */}
      {mode === "live_scoring" &&
        showIncomingPlayerCard &&
        incomingEvent &&
        !celebration && (
          <IncomingPlayerPopupCard
            event={incomingEvent}
            featuredMatch={featuredMatch}
            activeInnings={activeInnings}
            innBalls={innBalls}
            teams={teams}
            allPlayers={allPlayers}
            bottomPx={bottomPx + (latestBall?.commentary && showCommentary ? 142 : 104)}
          />
        )}

      {/* Animated 2s 4 / 6 / Wicket Stinger */}
      {celebrationStinger}

      {/* Live Ball Commentary Pill above Scorebug */}
      {mode === "live_scoring" &&
        showCommentary &&
        featuredMatch &&
        activeInnings &&
        latestBall?.commentary &&
        !celebration && (
          <div
            className="absolute left-9 z-20 px-4 py-1.5 rounded-xl border border-gold/40 shadow-xl max-w-[1100px] flex items-center gap-2.5"
            style={{ bottom: bottomPx + 96, backgroundColor: PANEL_BG }}
          >
            <span className="px-2 py-0.5 rounded bg-gold/20 text-gold font-mono text-[11px] font-bold shrink-0">
              {latestBall.over_number}.{latestBall.ball_in_over} • {formatBallBadge(latestBall)}
            </span>
            <span className="text-xs font-medium text-slate-100 truncate">
              {latestBall.commentary}
            </span>
            {latestBall.shot_zone && (
              <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 font-mono text-[10px] font-bold shrink-0">
                {latestBall.shot_zone}
              </span>
            )}
            {formatTclSpecialRuleLabel(latestBall.special_rule, latestBall.no_ball_reason) && (
              <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-400/50 font-mono text-[10px] font-bold shrink-0">
                {formatTclSpecialRuleLabel(latestBall.special_rule, latestBall.no_ball_reason)}
              </span>
            )}
          </div>
        )}

      {/* Active Free Hit Pill above Scorebug */}
      {mode === "live_scoring" &&
        showScorebug &&
        featuredMatch &&
        activeInnings?.is_free_hit &&
        !celebration && (
          <div
            className="absolute right-9 z-20 px-4 py-1.5 rounded-xl bg-amber-500 text-slate-950 font-mono text-xs font-extrabold uppercase tracking-widest shadow-2xl border-2 border-amber-200 animate-pulse"
            style={{ bottom: bottomPx + 96 }}
          >
            ★ FREE HIT ACTIVE
          </div>
        )}

      {/* TV Lower-Third Live Scorebug */}
      {!showScorebug ? null : featuredMatch && activeInnings ? (
        <div
          className="absolute left-9 right-9 z-20 rounded-2xl border border-gold/55 shadow-2xl overflow-hidden grid grid-cols-12"
          style={{ bottom: bottomPx, backgroundColor: PANEL_BG }}
        >
          {/* Left: Batting Team Score */}
          <div
            className="col-span-4 px-5 py-3 flex items-center justify-between gap-3 border-r border-border/70"
            style={{ backgroundColor: INNER_TILE_BG }}
          >
            <div className="flex items-center gap-3 min-w-0">
              {batTeam && (
                <TeamLogo
                  src={batTeam.logo_url}
                  name={batTeam.name}
                  color={batTeam.primary_color}
                  size="lg"
                />
              )}
              <div className="min-w-0">
                <p className="text-[11px] font-bold uppercase tracking-widest text-gold truncate">
                  {activeInnings.innings_number === 2 ? "2ND INN" : "1ST INN"} • VS{" "}
                  {bowlTeam?.name ?? "BOWL"}
                </p>
                <p className="font-display text-3xl tracking-wider text-white leading-none truncate mt-0.5">
                  {batTeam?.name ?? "BATTING"}
                </p>
              </div>
            </div>

            <div className="text-right shrink-0">
              <p className="font-mono text-4xl font-extrabold text-gold leading-none">
                {activeInnings.total_runs}/{activeInnings.wickets}
              </p>
              <p className="font-mono text-xs font-bold text-slate-200 mt-1">
                {formatOvers(activeInnings.legal_balls)}/{featuredMatch.overs_limit} OV • CRR{" "}
                {computeRunRate(activeInnings.total_runs, activeInnings.legal_balls)}
              </p>
            </div>
          </div>

          {/* Center-Left: Active Batters */}
          <div className="col-span-3 px-4 py-2.5 flex flex-col justify-center gap-1 border-r border-border/70 text-sm">
            {[
              { stat: striker, isStriker: true },
              { stat: nonStriker, isStriker: false },
            ].map((item, i) => (
              <div key={i} className="flex items-center justify-between gap-2">
                <span
                  className={clsx(
                    "truncate font-semibold",
                    item.isStriker ? "text-gold" : "text-slate-200"
                  )}
                >
                  {item.isStriker ? "▸ " : "  "}
                  {item.stat?.name ?? "—"}
                </span>
                <span className="font-mono font-bold text-white shrink-0">
                  {item.stat ? `${item.stat.runs}` : "0"}
                  <span className="text-slate-400 text-xs font-normal ml-1">
                    ({item.stat?.balls ?? 0})
                  </span>
                  {item.stat && item.stat.balls > 0 && (
                    <span className="text-[10px] text-slate-400 font-normal ml-1.5">
                      SR {item.stat.strikeRate}
                    </span>
                  )}
                </span>
              </div>
            ))}
          </div>

          {/* Center-Right: Bowler + This Over */}
          <div className="col-span-3 px-4 py-2.5 flex flex-col justify-center gap-1.5 border-r border-border/70">
            <div className="flex items-center justify-between gap-2 text-sm">
              <span className="truncate font-semibold text-accent-green">
                {bowler?.name ?? "Select Bowler"}
              </span>
              <span className="font-mono text-xs font-bold text-white shrink-0">
                {bowler
                  ? `${bowler.oversDisplay}-${bowler.maidens}-${bowler.runsConceded}-${bowler.wickets} (E ${bowler.economy})`
                  : "0.0-0-0-0"}
              </span>
            </div>
            <div className="flex items-center gap-1.5 overflow-hidden">
              <span className="text-[10px] font-mono uppercase text-slate-400 shrink-0">
                OV {thisOver.overNumber + 1}:
              </span>
              {thisOver.balls.map((b) => (
                <span
                  key={b.id}
                  className={clsx(
                    "min-w-[24px] h-5 px-1.5 inline-flex items-center justify-center rounded font-mono text-[11px] font-bold shrink-0",
                    getBallBadgeClass(b)
                  )}
                >
                  {formatBallBadge(b)}
                </span>
              ))}
            </div>
          </div>

          {/* Right: Target / Match Situation */}
          <div
            className="col-span-2 px-4 py-2.5 flex flex-col justify-center items-end text-right"
            style={{ backgroundColor: INNER_TILE_BG }}
          >
            {featuredMatch.result_summary ? (
              <>
                <span className="text-[10px] font-bold uppercase tracking-wider text-accent-green">
                  MATCH RESULT
                </span>
                <span className="text-xs font-bold text-white leading-snug mt-0.5 line-clamp-2">
                  {featuredMatch.result_summary}
                </span>
              </>
            ) : activeInnings.target_runs ? (
              (() => {
                const eq = computeRequiredRate(
                  activeInnings.target_runs,
                  activeInnings.total_runs,
                  activeInnings.legal_balls,
                  featuredMatch.overs_limit
                );
                return (
                  <>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-gold">
                      TARGET {activeInnings.target_runs}
                    </span>
                    <span className="font-display text-2xl tracking-wider text-white leading-none mt-0.5">
                      NEED {eq.runsNeeded} OFF {eq.ballsRemaining}B
                    </span>
                    <span className="font-mono text-[10px] text-slate-300 mt-0.5">
                      RRR {eq.requiredRate}
                    </span>
                  </>
                );
              })()
            ) : (
              <>
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  {featuredMatch.stage}
                </span>
                <span className="font-display text-2xl tracking-wider text-gold leading-none mt-0.5">
                  1ST INNINGS
                </span>
                <span className="font-mono text-[10px] text-slate-300 mt-0.5">
                  {featuredMatch.overs_limit} OVERS MATCH
                </span>
              </>
            )}
          </div>
        </div>
      ) : (
        <div
          className="absolute left-1/2 -translate-x-1/2 px-8 py-3.5 rounded-2xl border border-gold/50 shadow-2xl flex items-center gap-3"
          style={{ bottom: bottomPx, backgroundColor: PANEL_BG }}
        >
          <span className="font-display text-3xl tracking-wider text-gold">
            {featuredMatch
              ? `${teamA?.name ?? "Team A"} VS ${teamB?.name ?? "Team B"} • STARTING SOON`
              : "TCL ALIRAJPUR • SELECT MATCH IN SCORING ADMIN"}
          </span>
        </div>
      )}
    </div>
  );
}
