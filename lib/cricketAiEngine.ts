import {
  computeHistoricalPlayerStats,
  computePointsTable,
  computeTournamentMvp,
  formatOvers,
} from "@/lib/cricketScoring";
import type {
  AiBroadcastSpec,
  AiQueryMetric,
  AiQueryPlan,
  AiQueryScope,
  AiWindowAccent,
  AiWindowLayout,
  BallEvent,
  CricketMatch,
  MatchInnings,
  Player,
  Team,
} from "@/types";

export interface CricketDataBundle {
  matches: CricketMatch[];
  innings: MatchInnings[];
  balls: BallEvent[];
  players: Player[];
  teams: Team[];
  featuredMatch?: CricketMatch | null;
}

export interface UnifiedPlayerStats {
  player: Player;
  teamName: string;
  teamId: string | null;
  liveRuns: number;
  liveBalls: number;
  liveFours: number;
  liveSixes: number;
  liveHighest: number;
  liveStrikeRate: number;
  liveInnings: number;
  liveWickets: number;
  liveLegalBalls: number;
  liveOversDisplay: string;
  liveRunsConceded: number;
  liveEconomy: number;
  liveDotBalls: number;
  liveMaidens: number;
  liveCatches: number;
  liveRunOuts: number;
  liveStumpings: number;
  liveFieldingTotal: number;
  liveMvpPoints: number;
  careerMatches: number;
  careerRuns: number;
  careerHighest: number;
  careerStrikeRate: number;
  careerAvg: number;
  careerFifties: number;
  careerWickets: number;
  careerEconomy: number;
  careerBestBowling: string;
  careerBestWickets: number;
  careerBestRuns: number;
  careerCatches: number;
  careerRunOuts: number;
  totalCatches: number;
  totalRunOuts: number;
  totalFielding: number;
  totalRuns: number;
  totalWickets: number;
}

export function computeComprehensivePlayerStats({
  matches,
  balls,
  players,
  teams,
}: CricketDataBundle): UnifiedPlayerStats[] {
  const teamMap = new Map(teams.map((t) => [t.id, t]));
  const historical = computeHistoricalPlayerStats(players, teams);
  const mvpList = computeTournamentMvp(balls, matches, players, teams);
  const mvpMap = new Map(mvpList.map((m) => [m.playerId, m]));

  type LiveAcc = {
    runs: number;
    balls: number;
    fours: number;
    sixes: number;
    inningsSet: Set<string>;
    runsByInnings: Map<string, number>;
    wickets: number;
    legalBalls: number;
    runsConceded: number;
    dotBalls: number;
    catches: number;
    runOuts: number;
    stumpings: number;
    overRunsByKey: Map<string, { legal: number; runs: number }>;
  };

  const liveMap = new Map<string, LiveAcc>();
  const ensure = (id?: string | null): LiveAcc | null => {
    if (!id) return null;
    let entry = liveMap.get(id);
    if (!entry) {
      entry = {
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        inningsSet: new Set(),
        runsByInnings: new Map(),
        wickets: 0,
        legalBalls: 0,
        runsConceded: 0,
        dotBalls: 0,
        catches: 0,
        runOuts: 0,
        stumpings: 0,
        overRunsByKey: new Map(),
      };
      liveMap.set(id, entry);
    }
    return entry;
  };

  for (const ball of balls) {
    const bat = ensure(ball.striker_id);
    if (bat) {
      bat.inningsSet.add(ball.innings_id);
      bat.runs += ball.runs_bat;
      if (ball.extra_type !== "wide") bat.balls += 1;
      if (ball.is_four) bat.fours += 1;
      if (ball.is_six) bat.sixes += 1;
      bat.runsByInnings.set(
        ball.innings_id,
        (bat.runsByInnings.get(ball.innings_id) ?? 0) + ball.runs_bat
      );
    }

    const bowl = ensure(ball.bowler_id);
    if (bowl) {
      if (ball.is_legal_delivery) bowl.legalBalls += 1;
      const runs =
        ball.extra_type === "bye" || ball.extra_type === "legbye" || ball.extra_type === "penalty"
          ? 0
          : ball.runs_bat + ball.runs_extras;
      bowl.runsConceded += runs;
      if (ball.is_legal_delivery && ball.runs_bat === 0 && ball.runs_extras === 0) {
        bowl.dotBalls += 1;
      }
      if (ball.is_wicket && ball.wicket_type !== "run_out" && ball.wicket_type !== "retired") {
        bowl.wickets += 1;
      }
      const key = `${ball.innings_id}:${ball.over_number}`;
      const ov = bowl.overRunsByKey.get(key) ?? { legal: 0, runs: 0 };
      if (ball.is_legal_delivery) ov.legal += 1;
      ov.runs += runs;
      bowl.overRunsByKey.set(key, ov);
    }

    if (ball.is_wicket && ball.fielder_id) {
      const fld = ensure(ball.fielder_id);
      if (fld) {
        if (ball.wicket_type === "caught") fld.catches += 1;
        else if (ball.wicket_type === "run_out") fld.runOuts += 1;
        else if (ball.wicket_type === "stumped") fld.stumpings += 1;
      }
    }
  }

  return players.map((player) => {
    const live = liveMap.get(player.id);
    const hist = historical.byPlayerId.get(player.id);
    const mvp = mvpMap.get(player.id);
    const team = player.sold_to ? teamMap.get(player.sold_to) : undefined;

    let liveHighest = 0;
    live?.runsByInnings.forEach((r) => {
      if (r > liveHighest) liveHighest = r;
    });

    let liveMaidens = 0;
    live?.overRunsByKey.forEach((ov) => {
      if (ov.legal >= 6 && ov.runs === 0) liveMaidens += 1;
    });

    const liveRuns = live?.runs ?? 0;
    const liveBalls = live?.balls ?? 0;
    const liveLegalBalls = live?.legalBalls ?? 0;
    const liveRunsConceded = live?.runsConceded ?? 0;
    const liveCatches = live?.catches ?? 0;
    const liveRunOuts = live?.runOuts ?? 0;
    const liveStumpings = live?.stumpings ?? 0;
    const liveFieldingTotal = liveCatches + liveRunOuts + liveStumpings;

    const careerCatches = hist?.catches ?? 0;
    const careerRunOuts = hist?.runOuts ?? 0;
    const careerRuns = hist?.runs ?? 0;
    const careerWickets = hist?.wickets ?? 0;

    return {
      player,
      teamName: team?.name ?? "TCL",
      teamId: player.sold_to ?? null,
      liveRuns,
      liveBalls,
      liveFours: live?.fours ?? 0,
      liveSixes: live?.sixes ?? 0,
      liveHighest,
      liveStrikeRate: liveBalls > 0 ? Number(((liveRuns / liveBalls) * 100).toFixed(1)) : 0,
      liveInnings: live?.inningsSet.size ?? 0,
      liveWickets: live?.wickets ?? 0,
      liveLegalBalls,
      liveOversDisplay: formatOvers(liveLegalBalls),
      liveRunsConceded,
      liveEconomy:
        liveLegalBalls > 0 ? Number(((liveRunsConceded * 6) / liveLegalBalls).toFixed(2)) : 0,
      liveDotBalls: live?.dotBalls ?? 0,
      liveMaidens,
      liveCatches,
      liveRunOuts,
      liveStumpings,
      liveFieldingTotal,
      liveMvpPoints: mvp?.mvpPoints ?? 0,
      careerMatches: hist?.matches ?? 0,
      careerRuns,
      careerHighest: hist?.highestScore ?? 0,
      careerStrikeRate: hist?.strikeRate ?? 0,
      careerAvg: hist?.battingAverage ?? 0,
      careerFifties: hist?.fifties ?? 0,
      careerWickets,
      careerEconomy: hist?.economy ?? 0,
      careerBestBowling: hist?.bestBowling ?? "—",
      careerBestWickets: hist?.bestWickets ?? 0,
      careerBestRuns: hist?.bestRuns ?? 0,
      careerCatches,
      careerRunOuts,
      totalCatches: liveCatches + careerCatches,
      totalRunOuts: liveRunOuts + careerRunOuts,
      totalFielding: liveFieldingTotal + careerCatches + careerRunOuts,
      totalRuns: liveRuns + careerRuns,
      totalWickets: (live?.wickets ?? 0) + careerWickets,
    };
  });
}

function detectLimit(text: string, fallback = 7): number {
  const m = text.match(/\btop\s+(\d+)\b/i) ?? text.match(/\bfirst\s+(\d+)\b/i);
  if (!m) return fallback;
  const n = Number(m[1]);
  return Number.isFinite(n) ? Math.max(1, Math.min(12, n)) : fallback;
}

function detectTeam(text: string, teams: Team[]): Team | null {
  const lower = text.toLowerCase();
  for (const t of teams) {
    const nameLower = t.name.toLowerCase();
    if (lower.includes(nameLower)) return t;
    const words = nameLower.split(/\s+/).filter((w) => w.length >= 4);
    if (words.length >= 1 && words.every((w) => lower.includes(w))) return t;
  }
  return null;
}

function detectMentionedPlayers(text: string, players: Player[]): Player[] {
  const lower = text.toLowerCase();
  const matched: Player[] = [];
  for (const p of players) {
    const clean = p.name.toLowerCase().replace(/\(.*?\)/g, "").trim();
    if (clean.length >= 4 && lower.includes(clean)) {
      matched.push(p);
      continue;
    }
    const tokens = clean.split(/\s+/).filter((t) => t.length >= 5);
    if (tokens.length >= 2 && tokens.slice(0, 2).every((t) => lower.includes(t))) {
      matched.push(p);
    }
  }
  return matched;
}

export function parsePromptDeterministically(
  prompt: string,
  context: Pick<CricketDataBundle, "teams" | "players" | "matches" | "balls">
): AiQueryPlan {
  const lower = prompt.toLowerCase();
  const limit = detectLimit(prompt, 7);
  const matchedTeam = detectTeam(prompt, context.teams);
  const mentionedPlayers = detectMentionedPlayers(prompt, context.players);

  const scope: AiQueryScope =
    /\b(career|historical|all[- ]?time|history|past)\b/.test(lower)
      ? "career_historical"
      : /\b(this match|current match|today|live match)\b/.test(lower)
        ? "featured_match"
        : /\b(this tournament|this season|tournament only|live only)\b/.test(lower)
          ? "live_tournament"
          : "combined";

  let filterRole: Player["role"] | null = null;
  if (/\ball[- ]?rounder/.test(lower)) filterRole = "All-rounder";
  else if (/\bwicket[- ]?keeper|\bkeeper/.test(lower)) filterRole = "Wicket-keeper";
  else if (/\bbowler/.test(lower) && !/\beconomy|wicket|dot|maiden/.test(lower))
    filterRole = "Bowler";
  else if (/\bbatter|\bbatsman|\bbatsmen/.test(lower) && !/\brun|six|four|strike/.test(lower))
    filterRole = "Batsman";

  if (
    (/\bcompare|\bvs\b|\bversus\b/.test(lower) && mentionedPlayers.length >= 1) ||
    mentionedPlayers.length >= 2
  ) {
    return {
      metric: "player_comparison",
      scope,
      layout: "comparison",
      title:
        mentionedPlayers.length >= 2
          ? `${mentionedPlayers[0].name} VS ${mentionedPlayers[1].name}`
          : "PLAYER HEAD-TO-HEAD SPOTLIGHT",
      subtitle: "Live Tournament & Career Comparison",
      badge: "AI COMPARISON",
      accentColor: "sky",
      limit: Math.min(3, Math.max(2, mentionedPlayers.length)),
      filterTeamId: matchedTeam?.id ?? null,
      filterRole,
      filterPlayerIds: mentionedPlayers.map((p) => p.id),
    };
  }

  let metric: AiQueryMetric = "runs";
  let title = "TOURNAMENT STAT LEADERS";
  let subtitle = "Real-time AI Broadcast Window";
  let badge = "AI LIVE GRAPHIC";
  let accentColor: AiWindowAccent = "gold";
  let layout: AiWindowLayout = "leaderboard";

  if (/\bcatch/.test(lower)) {
    metric = "catches";
    title = "MOST CATCHES LEADERBOARD";
    subtitle = "Tournament Live & Career Fielding Catches";
    badge = "FIELDING • CATCHES";
    accentColor = "sky";
  } else if (/\brun[- ]?out/.test(lower)) {
    metric = "run_outs";
    title = "MOST RUN OUTS LEADERBOARD";
    subtitle = "Live & Career Direct Hits / Run Outs";
    badge = "FIELDING • RUN OUTS";
    accentColor = "sky";
  } else if (/\bstump/.test(lower)) {
    metric = "stumpings";
    title = "MOST STUMPINGS";
    subtitle = "Wicketkeeper & Fielding Stumpings";
    badge = "WICKETKEEPING";
    accentColor = "sky";
  } else if (/\bfield/.test(lower)) {
    metric = "fielding_total";
    title = "BEST FIELDERS (CATCHES & RUN OUTS)";
    subtitle = "Combined Fielding Impact";
    badge = "TOP FIELDERS";
    accentColor = "sky";
  } else if (/\bwagon\s*wheel|\bground\s*map|\bshot\s*map/.test(lower)) {
    metric = "wagon_wheel";
    title = "WAGON WHEEL — SHOT MAP";
    subtitle = "Square Ground Shot Directions & Zones";
    badge = "WAGON WHEEL";
    accentColor = "green";
    layout = "metric_cards";
  } else if (/\bmanhattan|\bover[- ]?by[- ]?over|\bruns\s+per\s+over/.test(lower)) {
    metric = "manhattan_graph";
    title = "MANHATTAN GRAPH — RUNS PER OVER";
    subtitle = "Over-by-Over Scoring & Wickets Comparison";
    badge = "MANHATTAN GRAPH";
    accentColor = "gold";
    layout = "metric_cards";
  } else if (/\bworm|\brun\s+progression|\bcumulative/.test(lower)) {
    metric = "worm_graph";
    title = "WORM GRAPH — RUN PROGRESSION";
    subtitle = "Cumulative Innings Comparison & Wickets";
    badge = "WORM GRAPH";
    accentColor = "sky";
    layout = "metric_cards";
  } else if (/\bshot\s*zone|\bdirection/.test(lower)) {
    metric = "shot_zones";
    title = "SCORING SHOT ZONES (WAGON WHEEL)";
    subtitle = "Runs & Shots Scored by Ground Direction";
    badge = "WAGON WHEEL";
    accentColor = "green";
    layout = "metric_cards";
  } else if (/\bsix(es)?\b|\b6s\b/.test(lower)) {
    metric = "sixes";
    title = "MOST SIXES IN TOURNAMENT";
    subtitle = "Maximum Power Hitters";
    badge = "POWER HITTING";
    accentColor = "purple";
  } else if (/\bfour(s)?\b|\b4s\b/.test(lower)) {
    metric = "fours";
    title = "MOST FOURS IN TOURNAMENT";
    subtitle = "Boundary Finding Specialists";
    badge = "BOUNDARY HITTERS";
    accentColor = "sky";
  } else if (/\bboundar/.test(lower)) {
    metric = "boundaries";
    title = "MOST BOUNDARIES (4s & 6s)";
    subtitle = "Total Boundaries & Boundary Runs";
    badge = "BOUNDARIES";
    accentColor = "gold";
  } else if (/\bdot\s*ball|\bdots\b/.test(lower)) {
    metric = "dot_balls";
    title = "MOST DOT BALLS BOWLED";
    subtitle = "Pressure Building Bowlers";
    badge = "DOT BALL KING";
    accentColor = "green";
  } else if (/\bmaiden/.test(lower)) {
    metric = "maidens";
    title = "MOST MAIDEN OVERS";
    subtitle = "Tightest Over Specialists";
    badge = "MAIDEN OVERS";
    accentColor = "green";
  } else if (/\becon/.test(lower)) {
    metric = "economy";
    title = "BEST BOWLING ECONOMY";
    subtitle = "Lowest Runs Conceded Per Over";
    badge = "ECONOMY RATE";
    accentColor = "green";
    layout = "table";
  } else if (/\bbest bowling|\bbest fig/.test(lower)) {
    metric = "best_bowling";
    title = "BEST BOWLING FIGURES";
    subtitle = "All-Time Career Best Spells";
    badge = "BOWLING RECORDS";
    accentColor = "green";
  } else if (/\bwicket|\bpurple/.test(lower)) {
    metric = "wickets";
    title = "MOST WICKETS LEADERBOARD";
    subtitle = scope === "career_historical" ? "All-Time Career Wickets" : "Top Wicket Takers";
    badge = "BOWLING";
    accentColor = "green";
  } else if (/\bstrike\s*rate|\bsr\b|\bfastest/.test(lower)) {
    metric = "strike_rate";
    title = "HIGHEST STRIKE RATE";
    subtitle = "Explosive Scoring Speed";
    badge = "STRIKE RATE";
    accentColor = "purple";
  } else if (/\bfifties|\b50s\b/.test(lower)) {
    metric = "fifties";
    title = "MOST FIFTIES (CAREER 50s)";
    subtitle = "Historical Half-Century Makers";
    badge = "CAREER 50s";
    accentColor = "gold";
  } else if (/\bhighest|\bhigh score/.test(lower)) {
    metric = "highest_score";
    title = "HIGHEST INDIVIDUAL SCORES";
    subtitle = scope === "career_historical" ? "All-Time Best Knocks" : "Top Individual Innings";
    badge = "HIGH SCORES";
    accentColor = "gold";
  } else if (/\bmvp|\bmost valuable|\ball[- ]?round/.test(lower)) {
    metric = "mvp";
    title = "TOURNAMENT MVP STANDINGS";
    subtitle = "Batting, Bowling, Fielding & MOM Impact";
    badge = "MVP RACE";
    accentColor = "sky";
  } else if (/\bnrr|\bnet run rate|\bpoints|\bstandings|\btable/.test(lower)) {
    metric = "team_points";
    title = "POINTS TABLE & NET RUN RATE";
    subtitle = "Tournament Standings";
    badge = "STANDINGS";
    accentColor = "gold";
    layout = "table";
  } else if (/\bmatch(es)? played|\bmost matches|\bexperienced/.test(lower)) {
    metric = "matches_played";
    title = "MOST EXPERIENCED PLAYERS";
    subtitle = "Most TCL Career Matches Played";
    badge = "EXPERIENCE";
    accentColor = "gold";
  }

  if (matchedTeam && metric !== "team_points") {
    title = `${matchedTeam.name.toUpperCase()} — ${title}`;
  }

  return {
    metric,
    scope,
    layout,
    title,
    subtitle,
    badge,
    accentColor,
    limit,
    filterTeamId: matchedTeam?.id ?? null,
    filterRole,
    filterPlayerIds: mentionedPlayers.map((p) => p.id),
  };
}

export function buildAiBroadcastSpecFromPlan(
  plan: AiQueryPlan,
  data: CricketDataBundle,
  prompt: string,
  generatedBy: "ai_gateway" | "smart_engine",
  existingId?: string
): AiBroadcastSpec {
  const { matches, innings, balls, players, teams, featuredMatch } = data;
  const targetMatch =
    featuredMatch ??
    matches.find((m) => m.is_broadcast_featured) ??
    matches.find((m) => m.status === "live" || m.status === "innings_break") ??
    matches[0] ??
    null;

  const filteredBalls =
    plan.scope === "featured_match" && targetMatch
      ? balls.filter((b) => b.match_id === targetMatch.id)
      : balls;

  let stats = computeComprehensivePlayerStats({
    matches,
    innings,
    balls: filteredBalls,
    players,
    teams,
  });

  if (plan.filterTeamId) {
    stats = stats.filter((s) => s.teamId === plan.filterTeamId);
  }
  if (plan.filterRole) {
    stats = stats.filter((s) => s.player.role === plan.filterRole);
  }

  const limit = Math.max(1, Math.min(12, plan.limit || 7));
  const metric = plan.metric;

  // Visual Cricket Graphs: Wagon Wheel, Manhattan, Worm (delegated directly to graph components)
  if (metric === "wagon_wheel" || metric === "manhattan_graph" || metric === "worm_graph") {
    return {
      id: existingId ?? `ai_${Date.now()}`,
      prompt,
      title: plan.title,
      subtitle: plan.subtitle,
      badge: plan.badge,
      accentColor: plan.accentColor,
      layout: "metric_cards",
      columns: [],
      rows: [],
      queryPlan: plan,
      generatedBy,
      generatedAt: new Date().toISOString(),
    };
  }

  // Special non-player layouts: Shot Zones
  if (metric === "shot_zones") {
    const zoneMap = new Map<string, { zone: string; shots: number; runs: number; fours: number; sixes: number }>();
    for (const b of filteredBalls) {
      if (!b.shot_zone) continue;
      const z = zoneMap.get(b.shot_zone) ?? { zone: b.shot_zone, shots: 0, runs: 0, fours: 0, sixes: 0 };
      z.shots += 1;
      z.runs += b.runs_bat;
      if (b.is_four) z.fours += 1;
      if (b.is_six) z.sixes += 1;
      zoneMap.set(b.shot_zone, z);
    }
    const zones = Array.from(zoneMap.values())
      .sort((a, b) => b.runs - a.runs || b.shots - a.shots)
      .slice(0, limit);

    return {
      id: existingId ?? `ai_${Date.now()}`,
      prompt,
      title: plan.title,
      subtitle: plan.subtitle,
      badge: plan.badge ?? "WAGON WHEEL",
      accentColor: plan.accentColor,
      layout: "metric_cards",
      columns: [
        { key: "runs", label: "Runs", align: "right", highlight: true },
        { key: "shots", label: "Shots", align: "right" },
        { key: "boundaries", label: "4s / 6s", align: "right" },
      ],
      rows: zones.map((z) => ({
        id: z.zone,
        name: z.zone,
        subtitle: `${z.shots} deliveries hit here`,
        primaryValue: `${z.runs} R`,
        primaryLabel: "RUNS",
        cells: {
          runs: z.runs,
          shots: z.shots,
          boundaries: `${z.fours}×4 / ${z.sixes}×6`,
        },
      })),
      summaryNote:
        zones.length === 0
          ? "Shot directions populate as batters select ground zones during live scoring."
          : undefined,
      queryPlan: plan,
      generatedBy,
      generatedAt: new Date().toISOString(),
    };
  }

  // Team points table
  if (metric === "team_points" || metric === "team_nrr") {
    const pts = computePointsTable(matches, innings, teams, players).slice(0, limit);
    return {
      id: existingId ?? `ai_${Date.now()}`,
      prompt,
      title: plan.title,
      subtitle: plan.subtitle,
      badge: plan.badge ?? "POINTS & NRR",
      accentColor: plan.accentColor,
      layout: "table",
      columns: [
        { key: "p", label: "P", align: "right" },
        { key: "w", label: "W", align: "right" },
        { key: "l", label: "L", align: "right" },
        { key: "nrr", label: "NRR", align: "right" },
        { key: "pts", label: "PTS", align: "right", highlight: true },
      ],
      rows: pts.map((r) => ({
        id: r.team.id,
        name: r.team.name,
        photoUrl: r.team.logo_url,
        primaryValue: String(r.points),
        primaryLabel: "PTS",
        cells: {
          p: r.played,
          w: r.won,
          l: r.lost,
          nrr: `${r.nrr >= 0 ? "+" : ""}${r.nrr.toFixed(3)}`,
          pts: r.points,
        },
      })),
      queryPlan: plan,
      generatedBy,
      generatedAt: new Date().toISOString(),
    };
  }

  // Player comparison
  if (metric === "player_comparison") {
    let targets = stats;
    if (plan.filterPlayerIds && plan.filterPlayerIds.length > 0) {
      const idSet = new Set(plan.filterPlayerIds);
      const exact = stats.filter((s) => idSet.has(s.player.id));
      if (exact.length > 0) targets = exact;
    } else {
      targets = [...stats].sort((a, b) => b.liveMvpPoints - a.liveMvpPoints || b.careerRuns - a.careerRuns);
    }
    const picked = targets.slice(0, Math.min(3, Math.max(2, targets.length)));
    return {
      id: existingId ?? `ai_${Date.now()}`,
      prompt,
      title: plan.title,
      subtitle: plan.subtitle,
      badge: plan.badge ?? "HEAD TO HEAD",
      accentColor: plan.accentColor,
      layout: "comparison",
      columns: [
        { key: "live", label: "Live", align: "right" },
        { key: "matches", label: "Car.Mat", align: "right" },
        { key: "runs", label: "Car.Runs", align: "right", highlight: true },
        { key: "sr", label: "Car.SR", align: "right" },
        { key: "wickets", label: "Car.Wkts", align: "right" },
        { key: "catches", label: "Catches", align: "right" },
      ],
      rows: picked.map((s) => ({
        id: s.player.id,
        name: s.player.name,
        subtitle: `${s.teamName} • ${s.player.role}`,
        photoUrl: s.player.photo_url,
        primaryValue: `${s.liveRuns > 0 ? s.liveRuns : s.careerRuns}`,
        primaryLabel: s.liveRuns > 0 ? "LIVE RUNS" : "CAREER RUNS",
        cells: {
          live: s.liveBalls > 0 ? `${s.liveRuns}(${s.liveBalls})` : s.liveLegalBalls > 0 ? `${s.liveWickets}/${s.liveRunsConceded}` : "—",
          matches: s.careerMatches,
          runs: s.careerRuns,
          sr: s.careerStrikeRate ? s.careerStrikeRate.toFixed(1) : "—",
          wickets: s.careerWickets,
          catches: s.totalCatches,
        },
      })),
      queryPlan: plan,
      generatedBy,
      generatedAt: new Date().toISOString(),
    };
  }

  // Player-based leaderboards & tables
  const hasLiveCatches = stats.some((s) => s.liveCatches > 0);
  const hasLiveRunOuts = stats.some((s) => s.liveRunOuts > 0);
  const hasLiveRuns = stats.some((s) => s.liveRuns > 0);
  const hasLiveWickets = stats.some((s) => s.liveWickets > 0);

  if (metric === "catches") {
    const useCareerPrimary = plan.scope === "career_historical" || (!hasLiveCatches && plan.scope !== "live_tournament");
    const sorted = [...stats]
      .filter((s) => (plan.scope === "live_tournament" ? s.liveCatches > 0 : s.totalCatches > 0))
      .sort((a, b) =>
        plan.scope === "live_tournament"
          ? b.liveCatches - a.liveCatches || b.careerCatches - a.careerCatches
          : hasLiveCatches && plan.scope !== "career_historical"
            ? b.liveCatches - a.liveCatches || b.totalCatches - a.totalCatches
            : b.careerCatches - a.careerCatches || b.careerMatches - a.careerMatches
      )
      .slice(0, limit);

    return {
      id: existingId ?? `ai_${Date.now()}`,
      prompt,
      title: plan.title,
      subtitle: useCareerPrimary && !hasLiveCatches ? "Career Historical Catch Leaders (Live updates automatically)" : plan.subtitle,
      badge: plan.badge ?? "CATCHES",
      accentColor: plan.accentColor,
      layout: plan.layout,
      columns: [
        { key: "live", label: "Live", align: "right" },
        { key: "career", label: "Career", align: "right" },
        { key: "total", label: "Total", align: "right", highlight: true },
        { key: "matches", label: "Mat", align: "right" },
      ],
      rows: sorted.map((s) => ({
        id: s.player.id,
        name: s.player.name,
        subtitle: `${s.teamName} • ${s.player.role}`,
        photoUrl: s.player.photo_url,
        primaryValue: String(
          plan.scope === "live_tournament"
            ? s.liveCatches
            : hasLiveCatches && plan.scope !== "career_historical"
              ? s.totalCatches
              : s.careerCatches
        ),
        primaryLabel: "CATCHES",
        secondaryText: `Live ${s.liveCatches} · Career ${s.careerCatches}`,
        cells: {
          live: s.liveCatches,
          career: s.careerCatches,
          total: s.totalCatches,
          matches: s.careerMatches,
        },
      })),
      queryPlan: plan,
      generatedBy,
      generatedAt: new Date().toISOString(),
    };
  }

  if (metric === "run_outs" || metric === "stumpings" || metric === "fielding_total") {
    const sorted = [...stats]
      .filter((s) =>
        metric === "run_outs"
          ? s.totalRunOuts > 0
          : metric === "stumpings"
            ? s.liveStumpings > 0 || s.player.role === "Wicket-keeper"
            : s.totalFielding > 0
      )
      .sort((a, b) =>
        metric === "run_outs"
          ? b.totalRunOuts - a.totalRunOuts || b.liveRunOuts - a.liveRunOuts
          : metric === "stumpings"
            ? b.liveStumpings - a.liveStumpings || b.totalCatches - a.totalCatches
            : b.totalFielding - a.totalFielding
      )
      .slice(0, limit);

    return {
      id: existingId ?? `ai_${Date.now()}`,
      prompt,
      title: plan.title,
      subtitle:
        metric === "run_outs" && !hasLiveRunOuts
          ? "Combined Live & Career Run Outs"
          : plan.subtitle,
      badge: plan.badge ?? "FIELDING",
      accentColor: plan.accentColor,
      layout: plan.layout,
      columns: [
        { key: "catches", label: "Catches", align: "right" },
        { key: "runouts", label: "Run Outs", align: "right" },
        { key: "live", label: "Live", align: "right" },
        { key: "total", label: "Total", align: "right", highlight: true },
      ],
      rows: sorted.map((s) => {
        const val =
          metric === "run_outs"
            ? s.totalRunOuts
            : metric === "stumpings"
              ? s.liveStumpings
              : s.totalFielding;
        return {
          id: s.player.id,
          name: s.player.name,
          subtitle: `${s.teamName} • ${s.player.role}`,
          photoUrl: s.player.photo_url,
          primaryValue: String(val),
          primaryLabel: metric === "run_outs" ? "RUN OUTS" : metric === "stumpings" ? "STUMPINGS" : "DISMISSALS",
          secondaryText: `${s.totalCatches} catches · ${s.totalRunOuts} run outs`,
          cells: {
            catches: s.totalCatches,
            runouts: s.totalRunOuts,
            live: s.liveFieldingTotal,
            total: val,
          },
        };
      }),
      queryPlan: plan,
      generatedBy,
      generatedAt: new Date().toISOString(),
    };
  }

  if (metric === "sixes" || metric === "fours" || metric === "boundaries") {
    const sorted = [...stats]
      .filter((s) =>
        metric === "sixes"
          ? s.liveSixes > 0
          : metric === "fours"
            ? s.liveFours > 0
            : s.liveFours + s.liveSixes > 0
      )
      .sort((a, b) =>
        metric === "sixes"
          ? b.liveSixes - a.liveSixes || b.liveRuns - a.liveRuns
          : metric === "fours"
            ? b.liveFours - a.liveFours || b.liveRuns - a.liveRuns
            : b.liveSixes * 6 + b.liveFours * 4 - (a.liveSixes * 6 + a.liveFours * 4)
      )
      .slice(0, limit);

    return {
      id: existingId ?? `ai_${Date.now()}`,
      prompt,
      title: plan.title,
      subtitle: plan.subtitle,
      badge: plan.badge ?? "BOUNDARIES",
      accentColor: plan.accentColor,
      layout: plan.layout,
      columns: [
        { key: "sixes", label: "6s", align: "right", highlight: metric === "sixes" },
        { key: "fours", label: "4s", align: "right", highlight: metric === "fours" },
        { key: "runs", label: "Runs", align: "right" },
        { key: "sr", label: "SR", align: "right" },
      ],
      rows: sorted.map((s) => {
        const val =
          metric === "sixes"
            ? s.liveSixes
            : metric === "fours"
              ? s.liveFours
              : s.liveFours + s.liveSixes;
        return {
          id: s.player.id,
          name: s.player.name,
          subtitle: `${s.teamName} • ${s.liveRuns}(${s.liveBalls}) • SR ${s.liveStrikeRate.toFixed(1)}`,
          photoUrl: s.player.photo_url,
          primaryValue: String(val),
          primaryLabel: metric === "sixes" ? "SIXES" : metric === "fours" ? "FOURS" : "4s+6s",
          secondaryText: `${s.liveSixes}×6 · ${s.liveFours}×4`,
          cells: {
            sixes: s.liveSixes,
            fours: s.liveFours,
            runs: s.liveRuns,
            sr: s.liveStrikeRate.toFixed(1),
          },
        };
      }),
      queryPlan: plan,
      generatedBy,
      generatedAt: new Date().toISOString(),
    };
  }

  if (metric === "economy" || metric === "dot_balls" || metric === "maidens") {
    const useCareerEcon = metric === "economy" && (plan.scope === "career_historical" || !hasLiveWickets && stats.every((s) => s.liveLegalBalls < 3));
    const sorted = [...stats]
      .filter((s) =>
        useCareerEcon
          ? s.careerEconomy > 0
          : metric === "dot_balls"
            ? s.liveDotBalls > 0
            : metric === "maidens"
              ? s.liveMaidens > 0
              : s.liveLegalBalls > 0
      )
      .sort((a, b) =>
        useCareerEcon
          ? a.careerEconomy - b.careerEconomy
          : metric === "dot_balls"
            ? b.liveDotBalls - a.liveDotBalls || a.liveEconomy - b.liveEconomy
            : metric === "maidens"
              ? b.liveMaidens - a.liveMaidens || b.liveDotBalls - a.liveDotBalls
              : a.liveEconomy - b.liveEconomy || b.liveWickets - a.liveWickets
      )
      .slice(0, limit);

    return {
      id: existingId ?? `ai_${Date.now()}`,
      prompt,
      title: plan.title,
      subtitle: useCareerEcon ? "Career Economy Leaders (Matches with stats)" : plan.subtitle,
      badge: plan.badge ?? "BOWLING CONTROL",
      accentColor: plan.accentColor,
      layout: plan.layout,
      columns: [
        { key: "overs", label: "Ov", align: "right" },
        { key: "wickets", label: "Wkts", align: "right" },
        { key: "dots", label: "Dots", align: "right" },
        { key: "econ", label: "Econ", align: "right", highlight: true },
      ],
      rows: sorted.map((s) => ({
        id: s.player.id,
        name: s.player.name,
        subtitle: useCareerEcon
          ? `${s.teamName} • ${s.careerWickets} Career Wkts • Best ${s.careerBestBowling}`
          : `${s.teamName} • ${s.liveOversDisplay} ov • ${s.liveWickets}/${s.liveRunsConceded}`,
        photoUrl: s.player.photo_url,
        primaryValue:
          metric === "dot_balls"
            ? String(s.liveDotBalls)
            : metric === "maidens"
              ? String(s.liveMaidens)
              : useCareerEcon
                ? s.careerEconomy.toFixed(2)
                : s.liveEconomy.toFixed(2),
        primaryLabel: metric === "dot_balls" ? "DOTS" : metric === "maidens" ? "MAIDENS" : "ECON",
        cells: {
          overs: useCareerEcon ? `${s.careerMatches}m` : s.liveOversDisplay,
          wickets: useCareerEcon ? s.careerWickets : s.liveWickets,
          dots: s.liveDotBalls,
          econ: useCareerEcon ? s.careerEconomy.toFixed(2) : s.liveEconomy.toFixed(2),
        },
      })),
      queryPlan: plan,
      generatedBy,
      generatedAt: new Date().toISOString(),
    };
  }

  if (metric === "wickets" || metric === "best_bowling") {
    const useCareer = plan.scope === "career_historical" || (!hasLiveWickets && plan.scope !== "live_tournament") || metric === "best_bowling";
    const sorted = [...stats]
      .filter((s) => (useCareer ? s.careerWickets > 0 || s.careerBestWickets > 0 : s.liveWickets > 0 || s.liveLegalBalls > 0))
      .sort((a, b) =>
        metric === "best_bowling"
          ? b.careerBestWickets - a.careerBestWickets || a.careerBestRuns - b.careerBestRuns
          : useCareer
            ? b.careerWickets - a.careerWickets || (a.careerEconomy || 999) - (b.careerEconomy || 999)
            : b.liveWickets - a.liveWickets || a.liveEconomy - b.liveEconomy
      )
      .slice(0, limit);

    return {
      id: existingId ?? `ai_${Date.now()}`,
      prompt,
      title: plan.title,
      subtitle: useCareer ? "Career Bowling Records" : plan.subtitle,
      badge: plan.badge ?? "BOWLING",
      accentColor: plan.accentColor,
      layout: plan.layout,
      columns: [
        { key: "wickets", label: "Wkts", align: "right", highlight: true },
        { key: "best", label: "Best", align: "right" },
        { key: "econ", label: "Econ", align: "right" },
        { key: "live", label: "Live", align: "right" },
      ],
      rows: sorted.map((s) => ({
        id: s.player.id,
        name: s.player.name,
        subtitle: useCareer
          ? `${s.teamName} • ${s.careerMatches}m • Best ${s.careerBestBowling} • Econ ${s.careerEconomy.toFixed(2)}`
          : `${s.teamName} • ${s.liveOversDisplay} ov • Econ ${s.liveEconomy.toFixed(2)}`,
        photoUrl: s.player.photo_url,
        primaryValue:
          metric === "best_bowling"
            ? s.careerBestBowling
            : useCareer
              ? `${s.careerWickets}W`
              : `${s.liveWickets}W`,
        primaryLabel: metric === "best_bowling" ? "BEST" : "WICKETS",
        cells: {
          wickets: useCareer ? s.careerWickets : s.liveWickets,
          best: s.careerBestBowling,
          econ: (useCareer ? s.careerEconomy : s.liveEconomy).toFixed(2),
          live: s.liveLegalBalls > 0 ? `${s.liveWickets}/${s.liveRunsConceded}` : "—",
        },
      })),
      queryPlan: plan,
      generatedBy,
      generatedAt: new Date().toISOString(),
    };
  }

  if (metric === "mvp") {
    const sorted = [...stats]
      .filter((s) => s.liveMvpPoints > 0)
      .sort((a, b) => b.liveMvpPoints - a.liveMvpPoints)
      .slice(0, limit);

    return {
      id: existingId ?? `ai_${Date.now()}`,
      prompt,
      title: plan.title,
      subtitle: plan.subtitle,
      badge: plan.badge ?? "MVP",
      accentColor: plan.accentColor,
      layout: plan.layout,
      columns: [
        { key: "runs", label: "R", align: "right" },
        { key: "wickets", label: "W", align: "right" },
        { key: "fld", label: "Fld", align: "right" },
        { key: "mvp", label: "MVP", align: "right", highlight: true },
      ],
      rows: sorted.map((s) => ({
        id: s.player.id,
        name: s.player.name,
        subtitle: `${s.teamName} • ${s.liveRuns}R · ${s.liveWickets}W · ${s.liveFieldingTotal} Fld`,
        photoUrl: s.player.photo_url,
        primaryValue: String(s.liveMvpPoints),
        primaryLabel: "MVP PTS",
        cells: {
          runs: s.liveRuns,
          wickets: s.liveWickets,
          fld: s.liveFieldingTotal,
          mvp: s.liveMvpPoints,
        },
      })),
      queryPlan: plan,
      generatedBy,
      generatedAt: new Date().toISOString(),
    };
  }

  // Batting metrics default: runs, strike_rate, highest_score, fifties, batting_average, matches_played
  const useCareerBatting =
    plan.scope === "career_historical" ||
    metric === "fifties" ||
    metric === "batting_average" ||
    metric === "matches_played" ||
    (!hasLiveRuns && plan.scope !== "live_tournament");

  const sorted = [...stats]
    .filter((s) => {
      if (useCareerBatting) {
        if (metric === "fifties") return s.careerFifties > 0;
        if (metric === "strike_rate") return s.careerRuns >= 30 && s.careerStrikeRate > 0;
        return s.careerRuns > 0 || s.careerMatches > 0;
      }
      if (metric === "strike_rate") return s.liveBalls >= 2;
      return s.liveRuns > 0 || s.liveBalls > 0;
    })
    .sort((a, b) => {
      if (metric === "strike_rate") {
        return useCareerBatting ? b.careerStrikeRate - a.careerStrikeRate : b.liveStrikeRate - a.liveStrikeRate;
      }
      if (metric === "highest_score") {
        return useCareerBatting ? b.careerHighest - a.careerHighest : b.liveHighest - a.liveHighest;
      }
      if (metric === "fifties") {
        return b.careerFifties - a.careerFifties || b.careerRuns - a.careerRuns;
      }
      if (metric === "batting_average") {
        return b.careerAvg - a.careerAvg || b.careerRuns - a.careerRuns;
      }
      if (metric === "matches_played") {
        return b.careerMatches - a.careerMatches || b.careerRuns - a.careerRuns;
      }
      return useCareerBatting ? b.careerRuns - a.careerRuns : b.liveRuns - a.liveRuns;
    })
    .slice(0, limit);

  return {
    id: existingId ?? `ai_${Date.now()}`,
    prompt,
    title: plan.title,
    subtitle: useCareerBatting && metric !== "fifties" && metric !== "matches_played" ? "Career Historical Batting Records" : plan.subtitle,
    badge: plan.badge ?? "BATTING",
    accentColor: plan.accentColor,
    layout: plan.layout,
    columns: [
      { key: "runs", label: "Runs", align: "right", highlight: metric === "runs" },
      { key: "hs", label: "HS", align: "right", highlight: metric === "highest_score" },
      { key: "sr", label: "SR", align: "right", highlight: metric === "strike_rate" },
      { key: "mat", label: useCareerBatting ? "Mat" : "6s", align: "right" },
    ],
    rows: sorted.map((s) => {
      const runs = useCareerBatting ? s.careerRuns : s.liveRuns;
      const hs = useCareerBatting ? s.careerHighest : s.liveHighest;
      const sr = useCareerBatting ? s.careerStrikeRate : s.liveStrikeRate;
      const primary =
        metric === "strike_rate"
          ? sr.toFixed(1)
          : metric === "highest_score"
            ? String(hs)
            : metric === "fifties"
              ? `${s.careerFifties}`
              : metric === "batting_average"
                ? s.careerAvg.toFixed(1)
                : metric === "matches_played"
                  ? String(s.careerMatches)
                  : String(runs);

      return {
        id: s.player.id,
        name: s.player.name,
        subtitle: useCareerBatting
          ? `${s.teamName} • ${s.careerMatches}m • HS ${s.careerHighest} • SR ${s.careerStrikeRate.toFixed(1)}`
          : `${s.teamName} • ${s.liveRuns}(${s.liveBalls}) • ${s.liveFours}×4 · ${s.liveSixes}×6`,
        photoUrl: s.player.photo_url,
        primaryValue: primary,
        primaryLabel:
          metric === "strike_rate"
            ? "SR"
            : metric === "highest_score"
              ? "HIGH SCORE"
              : metric === "fifties"
                ? "FIFTIES"
                : metric === "matches_played"
                  ? "MATCHES"
                  : "RUNS",
        cells: {
          runs,
          hs,
          sr: sr.toFixed(1),
          mat: useCareerBatting ? s.careerMatches : s.liveSixes,
        },
      };
    }),
    queryPlan: plan,
    generatedBy,
    generatedAt: new Date().toISOString(),
  };
}
