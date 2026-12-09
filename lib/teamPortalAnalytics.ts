import { computeComprehensivePlayerStats, type UnifiedPlayerStats } from "@/lib/cricketAiEngine";
import { computePointsTable, formatOvers, type PointsRow } from "@/lib/cricketScoring";
import type {
  BallEvent,
  CricketMatch,
  MatchInnings,
  Player,
  Team,
} from "@/types";

export interface PhaseSplitMetric {
  phase: "Powerplay / Opening" | "Middle Overs" | "Death / Final";
  balls: number;
  runs: number;
  wickets: number;
  fours: number;
  sixes: number;
  dots: number;
  runRate: number;
}

export interface PlayerPhaseProfile {
  playerId: string;
  battingPhases: PhaseSplitMetric[];
  bowlingPhases: PhaseSplitMetric[];
}

export interface MatchupRow {
  batterId: string;
  batterName: string;
  bowlerId: string;
  bowlerName: string;
  balls: number;
  runs: number;
  fours: number;
  sixes: number;
  dots: number;
  dismissals: number;
  strikeRate: number;
  economy: number;
}

export interface EnrichedTeamPlayer {
  id: string;
  name: string;
  role: Player["role"];
  photoUrl: string | null;
  battingStyle: string | null;
  bowlingStyle: string | null;
  soldPrice: number;
  hasLiveData: boolean;
  hasImportedStats: boolean;
  live: {
    innings: number;
    runs: number;
    balls: number;
    fours: number;
    sixes: number;
    highest: number;
    strikeRate: number;
    wickets: number;
    oversDisplay: string;
    legalBalls: number;
    runsConceded: number;
    economy: number;
    bowlingAvg: number;
    bowlingStrikeRate: number;
    dotBalls: number;
    maidens: number;
    catches: number;
    runOuts: number;
    stumpings: number;
    mvpPoints: number;
  };
  imported: {
    matches: number;
    runs: number;
    highest: number;
    strikeRate: number;
    average: number;
    fifties: number;
    wickets: number;
    economy: number;
    bestBowling: string;
    catches: number;
    runOuts: number;
  };
  phases: PlayerPhaseProfile;
}

export interface TeamStrengthSummary {
  team: Omit<Team, "passcode">;
  squadCount: number;
  roleCounts: Record<Player["role"], number>;
  budgetSpent: number;
  budgetRemaining: number;
  standings: PointsRow | null;
  matchesPlayed: number;
  recentMatches: {
    match: CricketMatch;
    opponentName: string;
    resultLabel: string;
    scoreline: string;
  }[];
  battingDepthScore: number; // transparent aggregate (runs/SR coverage across top batters)
  bowlingDepthScore: number; // transparent aggregate (wickets/economy coverage across bowlers)
  hasTournamentBallData: boolean;
  hasImportedCareerData: boolean;
  players: EnrichedTeamPlayer[];
  topBatters: EnrichedTeamPlayer[];
  topBowlers: EnrichedTeamPlayer[];
  teamBattingPhases: PhaseSplitMetric[];
  teamBowlingPhases: PhaseSplitMetric[];
}

function classifyTournamentPhase(
  overNumber: number,
  oversLimit: number
): PhaseSplitMetric["phase"] {
  const safeLimit = Math.max(1, oversLimit || 20);
  // Scales cleanly whether tournament uses 6-over, 10-over, or 20-over matches
  const ppEnd = Math.max(1, Math.round(safeLimit * 0.3));
  const midEnd = Math.max(ppEnd + 1, Math.round(safeLimit * 0.75));
  if (overNumber < ppEnd) return "Powerplay / Opening";
  if (overNumber < midEnd) return "Middle Overs";
  return "Death / Final";
}

function emptyPhaseMap(): Map<PhaseSplitMetric["phase"], PhaseSplitMetric> {
  const phases: PhaseSplitMetric["phase"][] = [
    "Powerplay / Opening",
    "Middle Overs",
    "Death / Final",
  ];
  return new Map(
    phases.map((phase) => [
      phase,
      { phase, balls: 0, runs: 0, wickets: 0, fours: 0, sixes: 0, dots: 0, runRate: 0 },
    ])
  );
}

function finalizePhaseMap(
  map: Map<PhaseSplitMetric["phase"], PhaseSplitMetric>
): PhaseSplitMetric[] {
  return Array.from(map.values()).map((row) => ({
    ...row,
    runRate: row.balls > 0 ? Number(((row.runs * 6) / row.balls).toFixed(2)) : 0,
  }));
}

export function buildTeamPortalDataset({
  targetTeamId,
  teams,
  players,
  matches,
  innings,
  balls,
}: {
  targetTeamId: string;
  teams: Team[];
  players: Player[];
  matches: CricketMatch[];
  innings: MatchInnings[];
  balls: BallEvent[];
}) {
  const teamMap = new Map(teams.map((t) => [t.id, t]));
  const matchMap = new Map(matches.map((m) => [m.id, m]));
  const inningsById = new Map(innings.map((i) => [i.id, i]));
  const playerMap = new Map(players.map((p) => [p.id, p]));

  const unified = computeComprehensivePlayerStats({ matches, innings, balls, players, teams });
  const unifiedById = new Map<string, UnifiedPlayerStats>(
    unified.map((u) => [u.player.id, u])
  );

  const pointsRows = computePointsTable(matches, innings, teams, players);
  const pointsByTeamId = new Map(pointsRows.map((r) => [r.team.id, r]));

  // Precompute player + team phase splits directly from observed ball_events
  const playerBatPhases = new Map<string, Map<PhaseSplitMetric["phase"], PhaseSplitMetric>>();
  const playerBowlPhases = new Map<string, Map<PhaseSplitMetric["phase"], PhaseSplitMetric>>();
  const teamBatPhases = new Map<string, Map<PhaseSplitMetric["phase"], PhaseSplitMetric>>();
  const teamBowlPhases = new Map<string, Map<PhaseSplitMetric["phase"], PhaseSplitMetric>>();
  const bowlerBallsMap = new Map<string, number>();

  for (const ball of balls) {
    const match = matchMap.get(ball.match_id);
    const inn = inningsById.get(ball.innings_id);
    const phase = classifyTournamentPhase(ball.over_number, match?.overs_limit ?? 20);

    const bowlerRuns =
      ball.extra_type === "bye" || ball.extra_type === "legbye" || ball.extra_type === "penalty"
        ? 0
        : ball.runs_bat + ball.runs_extras;

    if (ball.striker_id) {
      let map = playerBatPhases.get(ball.striker_id);
      if (!map) {
        map = emptyPhaseMap();
        playerBatPhases.set(ball.striker_id, map);
      }
      const bucket = map.get(phase)!;
      if (ball.extra_type !== "wide") bucket.balls += 1;
      bucket.runs += ball.runs_bat;
      if (ball.is_four) bucket.fours += 1;
      if (ball.is_six) bucket.sixes += 1;
      if (ball.is_legal_delivery && ball.runs_bat === 0 && ball.runs_extras === 0) bucket.dots += 1;
      if (ball.is_wicket && (ball.dismissed_player_id ?? ball.striker_id) === ball.striker_id) {
        bucket.wickets += 1;
      }
    }

    if (ball.bowler_id) {
      let map = playerBowlPhases.get(ball.bowler_id);
      if (!map) {
        map = emptyPhaseMap();
        playerBowlPhases.set(ball.bowler_id, map);
      }
      const bucket = map.get(phase)!;
      if (ball.is_legal_delivery) {
        bucket.balls += 1;
        bowlerBallsMap.set(ball.bowler_id, (bowlerBallsMap.get(ball.bowler_id) ?? 0) + 1);
      }
      bucket.runs += bowlerRuns;
      if (ball.is_four) bucket.fours += 1;
      if (ball.is_six) bucket.sixes += 1;
      if (ball.is_legal_delivery && bowlerRuns === 0) bucket.dots += 1;
      if (ball.is_wicket && ball.wicket_type !== "run_out" && ball.wicket_type !== "retired") {
        bucket.wickets += 1;
      }
    }

    if (inn?.batting_team_id) {
      let map = teamBatPhases.get(inn.batting_team_id);
      if (!map) {
        map = emptyPhaseMap();
        teamBatPhases.set(inn.batting_team_id, map);
      }
      const bucket = map.get(phase)!;
      if (ball.is_legal_delivery) bucket.balls += 1;
      bucket.runs += ball.runs_bat + ball.runs_extras;
      if (ball.is_four) bucket.fours += 1;
      if (ball.is_six) bucket.sixes += 1;
      if (ball.is_legal_delivery && ball.runs_bat === 0 && ball.runs_extras === 0) bucket.dots += 1;
      if (ball.is_wicket) bucket.wickets += 1;
    }

    if (inn?.bowling_team_id) {
      let map = teamBowlPhases.get(inn.bowling_team_id);
      if (!map) {
        map = emptyPhaseMap();
        teamBowlPhases.set(inn.bowling_team_id, map);
      }
      const bucket = map.get(phase)!;
      if (ball.is_legal_delivery) bucket.balls += 1;
      bucket.runs += bowlerRuns;
      if (ball.is_four) bucket.fours += 1;
      if (ball.is_six) bucket.sixes += 1;
      if (ball.is_legal_delivery && bowlerRuns === 0) bucket.dots += 1;
      if (ball.is_wicket && ball.wicket_type !== "run_out" && ball.wicket_type !== "retired") {
        bucket.wickets += 1;
      }
    }
  }

  const enrichPlayer = (player: Player): EnrichedTeamPlayer => {
    const u = unifiedById.get(player.id);
    const liveWkts = u?.liveWickets ?? 0;
    const liveRunsConceded = u?.liveRunsConceded ?? 0;
    const liveLegalBalls = u?.liveLegalBalls ?? 0;
    const liveRuns = u?.liveRuns ?? 0;
    const liveBalls = u?.liveBalls ?? 0;
    const hasLiveData = Boolean(
      u && (u.liveBalls > 0 || u.liveLegalBalls > 0 || u.liveFieldingTotal > 0 || u.liveInnings > 0)
    );
    const hasImportedStats = Boolean(
      u &&
        (u.careerMatches > 0 ||
          u.careerRuns > 0 ||
          u.careerWickets > 0 ||
          u.careerCatches > 0)
    );

    return {
      id: player.id,
      name: player.name,
      role: player.role,
      photoUrl: player.photo_url ?? null,
      battingStyle: player.batting_style ?? null,
      bowlingStyle: player.bowling_style ?? null,
      soldPrice: player.sold_price ?? player.base_price ?? 0,
      hasLiveData,
      hasImportedStats,
      live: {
        innings: u?.liveInnings ?? 0,
        runs: liveRuns,
        balls: liveBalls,
        fours: u?.liveFours ?? 0,
        sixes: u?.liveSixes ?? 0,
        highest: u?.liveHighest ?? 0,
        strikeRate: u?.liveStrikeRate ?? 0,
        wickets: liveWkts,
        oversDisplay: u?.liveOversDisplay ?? formatOvers(liveLegalBalls),
        legalBalls: liveLegalBalls,
        runsConceded: liveRunsConceded,
        economy: u?.liveEconomy ?? 0,
        bowlingAvg: liveWkts > 0 ? Number((liveRunsConceded / liveWkts).toFixed(2)) : 0,
        bowlingStrikeRate:
          liveWkts > 0 ? Number((liveLegalBalls / liveWkts).toFixed(1)) : 0,
        dotBalls: u?.liveDotBalls ?? 0,
        maidens: u?.liveMaidens ?? 0,
        catches: u?.liveCatches ?? 0,
        runOuts: u?.liveRunOuts ?? 0,
        stumpings: u?.liveStumpings ?? 0,
        mvpPoints: u?.liveMvpPoints ?? 0,
      },
      imported: {
        matches: u?.careerMatches ?? 0,
        runs: u?.careerRuns ?? 0,
        highest: u?.careerHighest ?? 0,
        strikeRate: u?.careerStrikeRate ?? 0,
        average: u?.careerAvg ?? 0,
        fifties: u?.careerFifties ?? 0,
        wickets: u?.careerWickets ?? 0,
        economy: u?.careerEconomy ?? 0,
        bestBowling: u?.careerBestBowling ?? "—",
        catches: u?.careerCatches ?? 0,
        runOuts: u?.careerRunOuts ?? 0,
      },
      phases: {
        playerId: player.id,
        battingPhases: finalizePhaseMap(playerBatPhases.get(player.id) ?? emptyPhaseMap()),
        bowlingPhases: finalizePhaseMap(playerBowlPhases.get(player.id) ?? emptyPhaseMap()),
      },
    };
  };

  const summarizeTeam = (team: Team): TeamStrengthSummary => {
    const squad = players.filter((p) => p.sold_to === team.id).map(enrichPlayer);
    const roleCounts: Record<Player["role"], number> = {
      Batsman: squad.filter((p) => p.role === "Batsman").length,
      "All-rounder": squad.filter((p) => p.role === "All-rounder").length,
      Bowler: squad.filter((p) => p.role === "Bowler").length,
      "Wicket-keeper": squad.filter((p) => p.role === "Wicket-keeper").length,
    };

    const teamBatPhasesList = finalizePhaseMap(teamBatPhases.get(team.id) ?? emptyPhaseMap());
    const teamBowlPhasesList = finalizePhaseMap(teamBowlPhases.get(team.id) ?? emptyPhaseMap());
    const hasTournamentBallData =
      teamBatPhasesList.some((p) => p.balls > 0) ||
      teamBowlPhasesList.some((p) => p.balls > 0);
    const hasImportedCareerData = squad.some((p) => p.hasImportedStats);

    const topBatters = [...squad]
      .sort(
        (a, b) =>
          b.live.runs - a.live.runs ||
          b.imported.runs - a.imported.runs ||
          b.imported.strikeRate - a.imported.strikeRate
      );

    const topBowlers = [...squad]
      .sort(
        (a, b) =>
          b.live.wickets - a.live.wickets ||
          b.imported.wickets - a.imported.wickets ||
          (a.imported.economy || 99) - (b.imported.economy || 99)
      );

    // Transparent team depth indicators derived solely from observed/imported squad metrics (0 if no data)
    const battingCoverage = squad.filter(
      (p) => p.live.runs > 0 || p.imported.runs > 0
    );
    const bowlingCoverage = squad.filter(
      (p) => p.live.wickets > 0 || p.imported.wickets > 0 || p.imported.economy > 0
    );

    const battingDepthScore =
      battingCoverage.length > 0
        ? Math.min(
            100,
            Math.round(
              battingCoverage
                .slice(0, 6)
                .reduce(
                  (acc, p) =>
                    acc +
                    Math.min(
                      18,
                      (p.live.runs * 0.25 + p.imported.runs * 0.04) +
                        Math.min(6, (p.live.strikeRate || p.imported.strikeRate) / 30)
                    ),
                  0
                )
            )
          )
        : 0;

    const bowlingDepthScore =
      bowlingCoverage.length > 0
        ? Math.min(
            100,
            Math.round(
              bowlingCoverage
                .slice(0, 5)
                .reduce(
                  (acc, p) =>
                    acc +
                    Math.min(
                      20,
                      p.live.wickets * 4 +
                        p.imported.wickets * 0.45 +
                        ((p.live.economy || p.imported.economy) > 0
                          ? Math.max(0, 12 - (p.live.economy || p.imported.economy)) * 0.7
                          : 0)
                    ),
                  0
                )
            )
          )
        : 0;

    const teamMatches = matches
      .filter((m) => m.team_a_id === team.id || m.team_b_id === team.id)
      .sort((a, b) => b.match_number - a.match_number)
      .map((m) => {
        const oppId = m.team_a_id === team.id ? m.team_b_id : m.team_a_id;
        const opp = teamMap.get(oppId);
        const matchInn = innings.filter((i) => i.match_id === m.id);
        const teamInn = matchInn.find((i) => i.batting_team_id === team.id);
        const oppInn = matchInn.find((i) => i.batting_team_id === oppId);
        const scoreParts: string[] = [];
        if (teamInn) {
          scoreParts.push(
            `${team.name}: ${teamInn.total_runs}/${teamInn.wickets} (${formatOvers(teamInn.legal_balls)})`
          );
        }
        if (oppInn) {
          scoreParts.push(
            `${opp?.name ?? "Opp"}: ${oppInn.total_runs}/${oppInn.wickets} (${formatOvers(oppInn.legal_balls)})`
          );
        }
        let resultLabel = m.status.toUpperCase();
        if (m.status === "completed") {
          if (m.winner_team_id === team.id) resultLabel = "WON";
          else if (m.winner_team_id) resultLabel = "LOST";
          else resultLabel = m.result_summary ?? "COMPLETED";
        }
        return {
          match: m,
          opponentName: opp?.name ?? "Opponent",
          resultLabel,
          scoreline: scoreParts.length > 0 ? scoreParts.join(" · ") : `${m.overs_limit} Overs · ${m.stage}`,
        };
      });

    const standings = pointsByTeamId.get(team.id) ?? null;
    const { passcode: _omitted, ...safeTeam } = team;
    void _omitted;

    return {
      team: safeTeam,
      squadCount: squad.length,
      roleCounts,
      budgetSpent: Math.max(0, team.budget - team.budget_remaining),
      budgetRemaining: team.budget_remaining,
      standings,
      matchesPlayed: standings?.played ?? teamMatches.filter((m) => m.match.status === "completed").length,
      recentMatches: teamMatches,
      battingDepthScore,
      bowlingDepthScore,
      hasTournamentBallData,
      hasImportedCareerData,
      players: squad,
      topBatters,
      topBowlers,
      teamBattingPhases: teamBatPhasesList,
      teamBowlingPhases: teamBowlPhasesList,
    };
  };

  // Head-to-head matchups computed directly from ball_events
  const matchupMap = new Map<string, MatchupRow>();
  for (const ball of balls) {
    if (!ball.striker_id || !ball.bowler_id) continue;
    const key = `${ball.striker_id}:${ball.bowler_id}`;
    let row = matchupMap.get(key);
    if (!row) {
      row = {
        batterId: ball.striker_id,
        batterName: playerMap.get(ball.striker_id)?.name ?? "Batter",
        bowlerId: ball.bowler_id,
        bowlerName: playerMap.get(ball.bowler_id)?.name ?? "Bowler",
        balls: 0,
        runs: 0,
        fours: 0,
        sixes: 0,
        dots: 0,
        dismissals: 0,
        strikeRate: 0,
        economy: 0,
      };
      matchupMap.set(key, row);
    }
    if (ball.extra_type !== "wide") row.balls += 1;
    row.runs += ball.runs_bat;
    if (ball.is_four) row.fours += 1;
    if (ball.is_six) row.sixes += 1;
    if (ball.is_legal_delivery && ball.runs_bat === 0 && ball.runs_extras === 0) row.dots += 1;
    if (
      ball.is_wicket &&
      ball.wicket_type !== "run_out" &&
      ball.wicket_type !== "retired" &&
      (ball.dismissed_player_id ?? ball.striker_id) === ball.striker_id
    ) {
      row.dismissals += 1;
    }
  }

  const matchups = Array.from(matchupMap.values()).map((r) => ({
    ...r,
    strikeRate: r.balls > 0 ? Number(((r.runs / r.balls) * 100).toFixed(1)) : 0,
    economy: r.balls > 0 ? Number(((r.runs * 6) / r.balls).toFixed(2)) : 0,
  }));

  const teamSummaries = teams.map(summarizeTeam);
  const myTeam = teamSummaries.find((t) => t.team.id === targetTeamId) ?? null;
  const opponents = teamSummaries.filter((t) => t.team.id !== targetTeamId);

  return {
    myTeam,
    opponents,
    pointsTable: pointsRows.map((row) => ({
      teamId: row.team.id,
      teamName: row.team.name,
      primaryColor: row.team.primary_color,
      played: row.played,
      won: row.won,
      lost: row.lost,
      tiedOrNr: row.tiedOrNr,
      points: row.points,
      nrr: row.nrr,
    })),
    matchups,
    tournamentBallCount: balls.length,
    tournamentMatchCount: matches.length,
  };
}
