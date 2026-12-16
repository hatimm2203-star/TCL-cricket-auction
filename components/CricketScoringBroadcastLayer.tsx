"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import clsx from "clsx";
import { Flame, Trophy } from "lucide-react";
import { useLiveMatches } from "@/lib/useLiveMatchData";
import { getKnockoutStageMeta } from "@/lib/knockoutStage";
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
import { getBallBadgeClass } from "@/components/broadcast/broadcastConstants";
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

  const knockout = useMemo(() => getKnockoutStageMeta(featuredMatch), [featuredMatch]);

  // Brief 4.8s broadcast entrance banner when a Semi-Final or Final match goes live
  const lastKnockoutIntroRef = useRef<string | null>(null);
  const [knockoutIntroVisible, setKnockoutIntroVisible] = useState(false);

  useEffect(() => {
    if (!featuredMatch || !knockout.isKnockout || mode !== "live_scoring") {
      setKnockoutIntroVisible(false);
      return;
    }
    const introKey = `${featuredMatch.id}:${knockout.kind}`;
    if (lastKnockoutIntroRef.current === introKey) return;
    lastKnockoutIntroRef.current = introKey;
    setKnockoutIntroVisible(true);
    const timer = setTimeout(() => setKnockoutIntroVisible(false), 4800);
    return () => clearTimeout(timer);
  }, [featuredMatch, knockout.isKnockout, knockout.kind, mode]);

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
  const bottomPx = hasTicker ? 86 : 28;
  const scoreBarClearance = 144;

  const teamA = featuredMatch ? teamMap.get(featuredMatch.team_a_id) : undefined;
  const teamB = featuredMatch ? teamMap.get(featuredMatch.team_b_id) : undefined;

  const celebrationStinger = celebration ? (
    <div
      key={celebration.id}
      className="absolute left-1/2 -translate-x-1/2 z-40 pointer-events-none animate-stinger-2s"
      style={{ bottom: bottomPx + 188 }}
    >
      <div
        className={clsx(
          "px-10 py-4 rounded-2xl border-2 shadow-[0_14px_48px_rgba(0,0,0,0.85)] flex items-center gap-4",
          celebration.kind === "WICKET"
            ? "bg-gradient-to-r from-rose-950 via-red-800 to-rose-950 border-rose-300 text-white"
            : celebration.kind === "SIX"
              ? "bg-gradient-to-r from-purple-950 via-fuchsia-800 to-amber-700 border-amber-300 text-white"
              : "bg-gradient-to-r from-slate-950 via-sky-800 to-cyan-700 border-cyan-300 text-white"
        )}
      >
        {knockout.isKnockout && (
          <span className="px-3 py-1 rounded-lg bg-black/55 border border-amber-300/70 font-mono text-sm font-extrabold text-amber-300 uppercase tracking-wider shrink-0">
            {knockout.shortLabel}
          </span>
        )}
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

  if (mode === "knockout_banner") {
    const isFinal = knockout.kind === "final";
    const bannerAccent = isFinal ? "#fbbf24" : "#f97316";
    const bannerBadgeText = knockout.isKnockout ? knockout.shortLabel : "SEMI-FINAL / FINAL";
    return (
      <div className="absolute inset-0 pointer-events-none">
        {celebrationStinger}
        <div
          className="absolute inset-x-12 top-24 flex items-center justify-center"
          style={{ bottom: bottomPx }}
        >
          <div
            className={clsx(
              "relative w-[1340px] rounded-3xl border-2 p-9 shadow-[0_24px_80px_rgba(0,0,0,0.9)] overflow-hidden text-center space-y-6 gs-anim-radial",
              isFinal ? "border-amber-300" : "border-orange-400"
            )}
            style={{ backgroundColor: "rgba(5, 11, 24, 0.96)" }}
          >
            {/* Animated top & bottom championship shimmer bars */}
            <div
              className="absolute top-0 inset-x-0 h-2 animate-knockout-shimmer"
              style={{
                backgroundImage: isFinal
                  ? "linear-gradient(90deg, #92400e, #fbbf24, #fef08a, #f59e0b, #92400e)"
                  : "linear-gradient(90deg, #9a3412, #f97316, #fbbf24, #ea580c, #9a3412)",
              }}
            />

            {/* Floating celebratory sparkles */}
            <div className="pointer-events-none absolute inset-0 overflow-hidden">
              {[8, 18, 29, 44, 57, 71, 82, 92].map((pct, idx) => (
                <span
                  key={pct}
                  className="absolute top-4 w-2.5 h-2.5 rounded-full animate-knockout-sparkle"
                  style={{
                    left: `${pct}%`,
                    backgroundColor: idx % 2 === 0 ? "#fbbf24" : isFinal ? "#fef08a" : "#fb923c",
                    animationDelay: `${idx * 0.42}s`,
                  }}
                />
              ))}
            </div>

            <div className="relative z-10 flex flex-col items-center gap-3">
              <div className="inline-flex items-center gap-3 px-6 py-2 rounded-full border-2 border-amber-300 bg-amber-400 text-slate-950 font-mono text-base font-extrabold uppercase tracking-[0.26em] shadow-lg">
                {isFinal ? <Trophy size={20} /> : <Flame size={20} />}
                <span>{bannerBadgeText}</span>
              </div>
              <p className="text-base font-mono font-bold uppercase tracking-[0.28em] text-amber-300">
                {knockout.kicker}
              </p>
              <h2
                className="font-display text-7xl tracking-wider uppercase leading-none drop-shadow-lg"
                style={{ color: bannerAccent }}
              >
                {knockout.isKnockout ? knockout.fullLabel : "TCL KNOCKOUT MATCHDAY"}
              </h2>
            </div>

            <div className="relative z-10 grid grid-cols-11 items-center gap-4 pt-2">
              <div className="col-span-5 rounded-2xl border-2 border-amber-400/50 bg-[#0d1933]/95 p-5 flex items-center gap-4 shadow-xl">
                {teamA && (
                  <TeamLogo
                    src={teamA.logo_url}
                    name={teamA.name}
                    color={teamA.primary_color}
                    size="lg"
                  />
                )}
                <div className="text-left min-w-0">
                  <p className="text-xs font-mono font-bold uppercase tracking-widest text-amber-300">
                    CHALLENGER
                  </p>
                  <p className="font-display text-4xl tracking-wider text-white truncate">
                    {teamA?.name ?? "TEAM A"}
                  </p>
                </div>
              </div>

              <div className="col-span-1 flex flex-col items-center justify-center">
                <Trophy size={42} className="text-amber-300 animate-trophy-float" />
                <span className="font-display text-3xl tracking-widest text-white mt-1">VS</span>
              </div>

              <div className="col-span-5 rounded-2xl border-2 border-amber-400/50 bg-[#0d1933]/95 p-5 flex items-center justify-end gap-4 shadow-xl">
                <div className="text-right min-w-0">
                  <p className="text-xs font-mono font-bold uppercase tracking-widest text-cyan-300">
                    CHALLENGER
                  </p>
                  <p className="font-display text-4xl tracking-wider text-white truncate">
                    {teamB?.name ?? "TEAM B"}
                  </p>
                </div>
                {teamB && (
                  <TeamLogo
                    src={teamB.logo_url}
                    name={teamB.name}
                    color={teamB.primary_color}
                    size="lg"
                  />
                )}
              </div>
            </div>

            <div className="relative z-10 flex items-center justify-center gap-4 flex-wrap pt-1">
              <span className="px-5 py-2 rounded-xl bg-white/10 border border-amber-300/40 font-mono text-base font-extrabold text-white uppercase tracking-wider">
                {knockout.tagline}
              </span>
              {featuredMatch && activeInnings && (
                <span className="px-5 py-2 rounded-xl bg-amber-400 text-slate-950 font-mono text-lg font-extrabold">
                  LIVE: {batTeam?.name ?? "BAT"} {activeInnings.total_runs}/{activeInnings.wickets} (
                  {formatOvers(activeInnings.legal_balls)}/{featuredMatch.overs_limit} OV)
                </span>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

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
      {/* Top-Left Match Info & Animated Knockout Stage Pill */}
      {featuredMatch && showStageBadge && (
        <div
          className={clsx(
            "absolute top-6 left-[412px] z-20 px-5 py-2.5 rounded-2xl border-2 shadow-2xl flex items-center gap-3 overflow-hidden",
            knockout.isKnockout
              ? knockout.kind === "final"
                ? "border-amber-300"
                : "border-orange-400"
              : "border-amber-400/55"
          )}
          style={{ backgroundColor: "rgba(5, 11, 24, 0.96)" }}
        >
          {knockout.isKnockout && (
            <span
              className={clsx(
                "inline-flex items-center gap-1.5 px-3 py-1 rounded-lg font-mono text-sm font-extrabold uppercase tracking-wider text-slate-950 shadow animate-knockout-shimmer",
                knockout.kind === "final"
                  ? "bg-gradient-to-r from-amber-300 via-yellow-200 to-amber-400"
                  : "bg-gradient-to-r from-orange-400 via-amber-300 to-orange-500"
              )}
            >
              {knockout.kind === "final" ? <Trophy size={15} /> : <Flame size={15} />}
              {knockout.shortLabel}
            </span>
          )}
          <span className="font-mono text-base font-extrabold uppercase tracking-wider text-amber-300">
            MATCH #{featuredMatch.match_number}
          </span>
          <span className="text-white text-sm font-bold uppercase">
            {knockout.isKnockout ? `${featuredMatch.overs_limit} OV` : `${featuredMatch.stage} • ${featuredMatch.overs_limit} OV`}
          </span>
        </div>
      )}

      {/* Brief Animated Semi-Final / Final Entrance Matchup Stinger */}
      {knockoutIntroVisible && knockout.isKnockout && featuredMatch && (
        <div className="absolute top-24 left-1/2 -translate-x-1/2 z-30 pointer-events-none animate-knockout-intro">
          <div
            className={clsx(
              "relative rounded-2xl border-2 px-8 py-4 shadow-[0_18px_60px_rgba(0,0,0,0.88)] overflow-hidden flex items-center gap-6",
              knockout.kind === "final" ? "border-amber-300" : "border-orange-400"
            )}
            style={{ backgroundColor: "rgba(5, 11, 24, 0.97)" }}
          >
            <div
              className="w-12 h-12 rounded-xl flex items-center justify-center shrink-0 animate-trophy-float"
              style={{ backgroundColor: `${knockout.accentHex}22`, border: `2px solid ${knockout.accentHex}` }}
            >
              {knockout.kind === "final" ? (
                <Trophy size={26} className="text-amber-300" />
              ) : (
                <Flame size={26} className="text-orange-400" />
              )}
            </div>
            <div>
              <p className="font-mono text-xs font-extrabold uppercase tracking-[0.26em] text-amber-300">
                {knockout.fullLabel} • {knockout.kicker}
              </p>
              <p className="font-display text-4xl tracking-wider text-white leading-tight mt-0.5 whitespace-nowrap">
                {teamA?.name ?? "TEAM A"} <span className="text-amber-300 mx-1">VS</span>{" "}
                {teamB?.name ?? "TEAM B"}
              </p>
            </div>
            <span
              className="px-4 py-1.5 rounded-xl font-mono text-xs font-extrabold uppercase tracking-wider text-slate-950 shrink-0"
              style={{ backgroundColor: knockout.accentHex }}
            >
              {knockout.tagline}
            </span>
          </div>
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
            bottomPx={bottomPx + (latestBall?.commentary && showCommentary ? 204 : 152)}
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
            className="absolute left-6 z-20 px-5 py-2 rounded-xl border-2 border-amber-400/65 shadow-2xl max-w-[1220px] flex items-center gap-3"
            style={{ bottom: bottomPx + scoreBarClearance, backgroundColor: "rgba(5, 11, 24, 0.97)" }}
          >
            <span className="px-2.5 py-0.5 rounded-md bg-amber-400 text-slate-950 font-mono text-sm font-extrabold shrink-0">
              {latestBall.over_number}.{latestBall.ball_in_over} • {formatBallBadge(latestBall)}
            </span>
            <span className="text-base font-bold text-white truncate">
              {latestBall.commentary}
            </span>
            {latestBall.shot_zone && (
              <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/25 border border-emerald-400/50 text-emerald-300 font-mono text-xs font-extrabold shrink-0">
                {latestBall.shot_zone}
              </span>
            )}
            {formatTclSpecialRuleLabel(latestBall.special_rule, latestBall.no_ball_reason) && (
              <span className="px-2.5 py-0.5 rounded-full bg-amber-500/25 text-amber-300 border border-amber-400/60 font-mono text-xs font-extrabold shrink-0">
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
            className="absolute right-6 z-20 px-5 py-2 rounded-xl bg-amber-400 text-slate-950 font-mono text-base font-extrabold uppercase tracking-widest shadow-2xl border-2 border-white animate-pulse"
            style={{ bottom: bottomPx + scoreBarClearance }}
          >
            ★ FREE HIT ACTIVE
          </div>
        )}

      {/* TV Lower-Third Live Scorebug — Enlarged High-Contrast Championship Gold Edition */}
      {!showScorebug ? null : featuredMatch && activeInnings ? (
        <div
          className={clsx(
            "absolute left-6 right-6 z-20 rounded-2xl border-2 overflow-hidden",
            knockout.isKnockout
              ? knockout.kind === "final"
                ? "border-amber-300 shadow-[0_14px_54px_rgba(251,191,36,0.42)]"
                : "border-orange-400 shadow-[0_14px_54px_rgba(249,115,22,0.4)]"
              : "border-amber-400/90 shadow-[0_14px_48px_rgba(251,191,36,0.24)]"
          )}
          style={{ bottom: bottomPx, backgroundColor: "rgba(5, 11, 24, 0.97)" }}
        >
          <div
            className={clsx(
              "w-full",
              knockout.isKnockout ? "h-1.5 animate-knockout-shimmer" : "h-1"
            )}
            style={{
              backgroundImage:
                knockout.kind === "semi_final"
                  ? "linear-gradient(90deg, #9a3412, #f97316, #fbbf24, #ea580c, #9a3412)"
                  : "linear-gradient(90deg, #b45309, #fbbf24, #fef08a, #f59e0b, #b45309)",
            }}
          />

          <div className="grid grid-cols-12">
            {/* Left: Batting Team + High-Contrast Score */}
            <div
              className="col-span-4 px-5 py-3 flex items-center justify-between gap-3 border-r-2 border-amber-400/30"
              style={{ backgroundColor: "rgba(13, 23, 44, 0.98)" }}
            >
              <div className="flex items-center gap-3.5 min-w-0">
                {batTeam && (
                  <TeamLogo
                    src={batTeam.logo_url}
                    name={batTeam.name}
                    color={batTeam.primary_color}
                    size="lg"
                  />
                )}
                <div className="min-w-0">
                  <p className="text-sm font-mono font-extrabold uppercase tracking-wider text-amber-300 truncate">
                    {activeInnings.innings_number === 2 ? "2ND INN" : "1ST INN"} • VS{" "}
                    {bowlTeam?.name ?? "BOWL"}
                  </p>
                  <p className="font-display text-4xl font-bold tracking-wider text-white leading-none truncate mt-1 drop-shadow-sm">
                    {batTeam?.name ?? "BATTING"}
                  </p>
                </div>
              </div>

              <div className="text-right shrink-0">
                <span className="inline-block px-4 py-1.5 rounded-xl bg-gradient-to-br from-amber-300 via-amber-400 to-yellow-500 border border-yellow-200 text-slate-950 font-mono text-5xl font-extrabold leading-none tracking-tight shadow-[0_4px_18px_rgba(251,191,36,0.45)]">
                  {activeInnings.total_runs}/{activeInnings.wickets}
                </span>
                <p className="font-mono text-base font-extrabold text-white mt-1.5 tracking-wide">
                  {formatOvers(activeInnings.legal_balls)}/{featuredMatch.overs_limit} OV • CRR{" "}
                  <span className="text-cyan-300">
                    {computeRunRate(activeInnings.total_runs, activeInnings.legal_balls)}
                  </span>
                </p>
              </div>
            </div>

            {/* Center-Left: Active Batters (Big & Crisp) */}
            <div className="col-span-3 px-5 py-3 flex flex-col justify-center gap-2 border-r-2 border-amber-400/30">
              {[
                { stat: striker, isStriker: true },
                { stat: nonStriker, isStriker: false },
              ].map((item, i) => (
                <div key={i} className="flex items-center justify-between gap-3 min-w-0">
                  <span
                    className={clsx(
                      "truncate text-xl font-extrabold tracking-wide",
                      item.isStriker ? "text-amber-300" : "text-white"
                    )}
                  >
                    {item.isStriker ? "▸ " : "  "}
                    {item.stat?.name ?? "—"}
                  </span>
                  <span className="font-mono font-extrabold text-2xl text-white shrink-0 leading-none">
                    {item.stat ? `${item.stat.runs}` : "0"}
                    <span className="text-cyan-200 text-base font-bold ml-1.5">
                      ({item.stat?.balls ?? 0})
                    </span>
                  </span>
                </div>
              ))}
            </div>

            {/* Center-Right: Bowler + Large This Over Balls */}
            <div className="col-span-3 px-5 py-3 flex flex-col justify-center gap-2 border-r-2 border-amber-400/30">
              <div className="flex items-center justify-between gap-2 min-w-0">
                <span className="truncate text-xl font-extrabold text-emerald-300">
                  {bowler?.name ?? "Select Bowler"}
                </span>
                <span className="font-mono text-lg font-extrabold text-white shrink-0">
                  {bowler
                    ? `${bowler.oversDisplay}-${bowler.runsConceded}-${bowler.wickets}`
                    : "0.0-0-0"}
                </span>
              </div>
              <div className="flex items-center gap-1.5 overflow-hidden">
                <span className="text-sm font-mono font-extrabold uppercase text-amber-300 shrink-0 mr-1">
                  OV {thisOver.overNumber + 1}:
                </span>
                {thisOver.balls.map((b) => (
                  <span
                    key={b.id}
                    className={clsx(
                      "min-w-[32px] h-8 px-2 inline-flex items-center justify-center rounded-md font-mono text-base font-extrabold shrink-0 shadow",
                      getBallBadgeClass(b)
                    )}
                  >
                    {formatBallBadge(b)}
                  </span>
                ))}
              </div>
            </div>

            {/* Right: Target / Match Situation / Knockout Stage */}
            <div
              className="col-span-2 px-4 py-3 flex flex-col justify-center items-end text-right"
              style={{ backgroundColor: "rgba(13, 23, 44, 0.98)" }}
            >
              {featuredMatch.result_summary ? (
                <>
                  <span
                    className={clsx(
                      "px-2.5 py-0.5 rounded font-mono text-xs font-extrabold uppercase tracking-wider",
                      knockout.isKnockout ? "bg-amber-400 text-slate-950" : "bg-emerald-500 text-slate-950"
                    )}
                  >
                    {knockout.isKnockout ? knockout.resultHeadline : "RESULT"}
                  </span>
                  <span className="text-base font-extrabold text-white leading-snug mt-1 line-clamp-2">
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
                      <span className="px-2.5 py-0.5 rounded bg-amber-400 text-slate-950 font-mono text-xs font-extrabold uppercase tracking-wider">
                        TARGET {activeInnings.target_runs}
                      </span>
                      <span className="font-display text-3xl font-bold tracking-wider text-white leading-none mt-1">
                        NEED {eq.runsNeeded} OFF {eq.ballsRemaining}B
                      </span>
                      <span className="font-mono text-sm font-extrabold text-cyan-300 mt-1">
                        RRR {eq.requiredRate}
                      </span>
                    </>
                  );
                })()
              ) : (
                <>
                  <span
                    className={clsx(
                      "px-2.5 py-0.5 rounded font-mono text-xs font-extrabold uppercase tracking-wider",
                      knockout.isKnockout
                        ? "bg-amber-400 text-slate-950"
                        : "bg-slate-700 text-amber-300"
                    )}
                  >
                    {knockout.isKnockout ? knockout.shortLabel : featuredMatch.stage}
                  </span>
                  <span className="font-display text-3xl font-bold tracking-wider text-white leading-none mt-1">
                    1ST INNINGS
                  </span>
                  <span className="font-mono text-sm font-extrabold text-slate-200 mt-1">
                    {featuredMatch.overs_limit} OVERS MATCH
                  </span>
                </>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div
          className="absolute left-1/2 -translate-x-1/2 px-10 py-4 rounded-2xl border-2 border-amber-400 shadow-2xl flex items-center gap-3.5"
          style={{ bottom: bottomPx, backgroundColor: "rgba(5, 11, 24, 0.97)" }}
        >
          {knockout.isKnockout && <Trophy size={28} className="text-amber-300 animate-trophy-float" />}
          <span className="font-display text-4xl font-bold tracking-wider text-amber-300">
            {featuredMatch
              ? `${teamA?.name ?? "Team A"} VS ${teamB?.name ?? "Team B"} • ${
                  knockout.isKnockout ? knockout.shortLabel : "STARTING SOON"
                }`
              : "TCL ALIRAJPUR • SELECT MATCH IN SCORING ADMIN"}
          </span>
        </div>
      )}
    </div>
  );
}
