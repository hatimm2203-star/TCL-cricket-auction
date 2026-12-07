import type {
  BallEvent,
  CricketMatch,
  MatchInnings,
  Player,
  Team,
} from "@/types";

export interface BatterStat {
  playerId: string;
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  strikeRate: string;
  isOut: boolean;
  dismissalText: string;
  orderIndex: number;
}

export interface BowlerStat {
  playerId: string;
  name: string;
  legalBalls: number;
  oversDisplay: string;
  maidens: number;
  runsConceded: number;
  wickets: number;
  economy: string;
  wides: number;
  noballs: number;
}

export interface FallOfWicket {
  wicketNumber: number;
  score: number;
  oversDisplay: string;
  playerId: string;
  playerName: string;
}

export interface PointsRow {
  team: Team;
  played: number;
  won: number;
  lost: number;
  tiedOrNr: number;
  points: number;
  runsFor: number;
  oversFacedDecimal: number;
  runsAgainst: number;
  oversBowledDecimal: number;
  nrr: number;
}

export interface TournamentBattingLeader {
  playerId: string;
  name: string;
  teamId?: string | null;
  teamName: string;
  photoUrl?: string | null;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  innings: number;
  highest: number;
  strikeRate: string;
}

export interface TournamentBowlingLeader {
  playerId: string;
  name: string;
  teamId?: string | null;
  teamName: string;
  photoUrl?: string | null;
  wickets: number;
  legalBalls: number;
  runsConceded: number;
  oversDisplay: string;
  economy: string;
  bestWickets: number;
  bestRuns: number;
}

export function formatOvers(legalBalls: number): string {
  const safe = Math.max(0, Math.floor(legalBalls));
  return `${Math.floor(safe / 6)}.${safe % 6}`;
}

export function ballsToNrrOvers(legalBalls: number): number {
  const safe = Math.max(0, Math.floor(legalBalls));
  return Math.floor(safe / 6) + (safe % 6) / 6;
}

export function computeRunRate(runs: number, legalBalls: number): string {
  if (legalBalls <= 0) return "0.00";
  return ((runs * 6) / legalBalls).toFixed(2);
}

export function computeRequiredRate(
  targetRuns: number,
  currentRuns: number,
  legalBalls: number,
  oversLimit: number
): { runsNeeded: number; ballsRemaining: number; requiredRate: string } {
  const runsNeeded = Math.max(0, targetRuns - currentRuns);
  const ballsRemaining = Math.max(0, oversLimit * 6 - legalBalls);
  const requiredRate =
    ballsRemaining > 0 && runsNeeded > 0
      ? ((runsNeeded * 6) / ballsRemaining).toFixed(2)
      : "0.00";
  return { runsNeeded, ballsRemaining, requiredRate };
}

export function formatBallBadge(ball: BallEvent): string {
  if (ball.is_wicket) {
    if (ball.extra_type === "wide") return "Wd+W";
    if (ball.extra_type === "noball") return "Nb+W";
    return "W";
  }
  if (ball.extra_type === "wide") {
    return ball.runs_extras > 1 ? `Wd+${ball.runs_extras - 1}` : "Wd";
  }
  if (ball.extra_type === "noball") {
    const totalOffBat = ball.runs_bat;
    return totalOffBat > 0 ? `Nb+${totalOffBat}` : "Nb";
  }
  if (ball.extra_type === "bye") return `B${ball.runs_extras}`;
  if (ball.extra_type === "legbye") return `Lb${ball.runs_extras}`;
  if (ball.extra_type === "penalty") return `P+${ball.runs_extras}`;
  if (ball.runs_bat === 0) return "•";
  return String(ball.runs_bat);
}

export function getThisOverBalls(
  ballsAsc: BallEvent[],
  currentLegalBalls: number
): { overNumber: number; balls: BallEvent[] } {
  if (ballsAsc.length === 0) return { overNumber: 0, balls: [] };
  const lastBall = ballsAsc[ballsAsc.length - 1];
  const overCompletedJustNow =
    currentLegalBalls > 0 &&
    currentLegalBalls % 6 === 0 &&
    lastBall.is_legal_delivery;
  const activeOver = overCompletedJustNow
    ? Math.floor(currentLegalBalls / 6) - 1
    : Math.floor(currentLegalBalls / 6);

  return {
    overNumber: Math.max(0, activeOver),
    balls: ballsAsc.filter((b) => b.over_number === Math.max(0, activeOver)),
  };
}

function formatWicketLabel(
  ball: BallEvent,
  playerMap: Map<string, Player>
): string {
  const bowlerName = ball.bowler_id
    ? playerMap.get(ball.bowler_id)?.name ?? "Bowler"
    : "Bowler";
  const fielderName = ball.fielder_id
    ? playerMap.get(ball.fielder_id)?.name ?? "Fielder"
    : null;

  switch (ball.wicket_type) {
    case "bowled":
      return `b ${bowlerName}`;
    case "caught":
      return fielderName ? `c ${fielderName} b ${bowlerName}` : `c & b ${bowlerName}`;
    case "lbw":
      return `lbw b ${bowlerName}`;
    case "stumped":
      return fielderName ? `st ${fielderName} b ${bowlerName}` : `st b ${bowlerName}`;
    case "run_out":
      return fielderName ? `run out (${fielderName})` : "run out";
    case "hit_wicket":
      return `hit wicket b ${bowlerName}`;
    case "retired":
      return "retired";
    default:
      return `out b ${bowlerName}`;
  }
}

export function computeBattingCard(
  ballsAsc: BallEvent[],
  players: Player[],
  activeStrikerId?: string | null,
  activeNonStrikerId?: string | null
): BatterStat[] {
  const playerMap = new Map(players.map((p) => [p.id, p]));
  const map = new Map<string, BatterStat>();
  let orderCounter = 0;

  const ensureBatter = (id?: string | null) => {
    if (!id) return null;
    let entry = map.get(id);
    if (!entry) {
      orderCounter += 1;
      entry = {
        playerId: id,
        name: playerMap.get(id)?.name ?? "Unknown Batter",
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        strikeRate: "0.0",
        isOut: false,
        dismissalText: "not out",
        orderIndex: orderCounter,
      };
      map.set(id, entry);
    }
    return entry;
  };

  for (const ball of ballsAsc) {
    const striker = ensureBatter(ball.striker_id);
    ensureBatter(ball.non_striker_id);

    if (striker) {
      striker.runs += ball.runs_bat;
      if (ball.extra_type !== "wide") {
        striker.balls += 1;
      }
      if (ball.is_four) striker.fours += 1;
      if (ball.is_six) striker.sixes += 1;
    }

    if (ball.is_wicket) {
      const dismissed = ensureBatter(ball.dismissed_player_id || ball.striker_id);
      if (dismissed) {
        dismissed.isOut = true;
        dismissed.dismissalText = formatWicketLabel(ball, playerMap);
      }
    }
  }

  ensureBatter(activeStrikerId);
  ensureBatter(activeNonStrikerId);

  return Array.from(map.values())
    .map((b) => ({
      ...b,
      strikeRate: b.balls > 0 ? ((b.runs / b.balls) * 100).toFixed(1) : "0.0",
    }))
    .sort((a, b) => a.orderIndex - b.orderIndex);
}

export function computeBowlingCard(
  ballsAsc: BallEvent[],
  players: Player[],
  activeBowlerId?: string | null
): BowlerStat[] {
  const playerMap = new Map(players.map((p) => [p.id, p]));
  const map = new Map<string, BowlerStat>();
  const overRunsByBowler = new Map<string, Map<number, { legal: number; runs: number }>>();

  const ensureBowler = (id?: string | null) => {
    if (!id) return null;
    let entry = map.get(id);
    if (!entry) {
      entry = {
        playerId: id,
        name: playerMap.get(id)?.name ?? "Unknown Bowler",
        legalBalls: 0,
        oversDisplay: "0.0",
        maidens: 0,
        runsConceded: 0,
        wickets: 0,
        economy: "0.00",
        wides: 0,
        noballs: 0,
      };
      map.set(id, entry);
    }
    return entry;
  };

  for (const ball of ballsAsc) {
    const bowler = ensureBowler(ball.bowler_id);
    if (!bowler) continue;

    if (ball.is_legal_delivery) {
      bowler.legalBalls += 1;
    }

    const runsCreditedToBowler =
      ball.extra_type === "bye" || ball.extra_type === "legbye" || ball.extra_type === "penalty"
        ? 0
        : ball.runs_bat + ball.runs_extras;
    bowler.runsConceded += runsCreditedToBowler;

    if (ball.extra_type === "wide") bowler.wides += 1;
    if (ball.extra_type === "noball") bowler.noballs += 1;

    if (ball.is_wicket && ball.wicket_type !== "run_out" && ball.wicket_type !== "retired") {
      bowler.wickets += 1;
    }

    let overMap = overRunsByBowler.get(bowler.playerId);
    if (!overMap) {
      overMap = new Map();
      overRunsByBowler.set(bowler.playerId, overMap);
    }
    const overAcc = overMap.get(ball.over_number) ?? { legal: 0, runs: 0 };
    if (ball.is_legal_delivery) overAcc.legal += 1;
    overAcc.runs += runsCreditedToBowler;
    overMap.set(ball.over_number, overAcc);
  }

  ensureBowler(activeBowlerId);

  return Array.from(map.values()).map((b) => {
    const overMap = overRunsByBowler.get(b.playerId);
    let maidens = 0;
    if (overMap) {
      overMap.forEach((acc) => {
        if (acc.legal >= 6 && acc.runs === 0) maidens += 1;
      });
    }
    return {
      ...b,
      maidens,
      oversDisplay: formatOvers(b.legalBalls),
      economy: b.legalBalls > 0 ? ((b.runsConceded * 6) / b.legalBalls).toFixed(2) : "0.00",
    };
  });
}

export function computeFallOfWickets(
  ballsAsc: BallEvent[],
  players: Player[]
): FallOfWicket[] {
  const playerMap = new Map(players.map((p) => [p.id, p]));
  const fows: FallOfWicket[] = [];
  let runningScore = 0;
  let runningBalls = 0;
  let wicketNum = 0;

  for (const ball of ballsAsc) {
    runningScore += ball.runs_bat + ball.runs_extras;
    if (ball.is_legal_delivery) runningBalls += 1;
    if (ball.is_wicket) {
      wicketNum += 1;
      const pid = ball.dismissed_player_id || ball.striker_id || "";
      fows.push({
        wicketNumber: wicketNum,
        score: runningScore,
        oversDisplay: formatOvers(runningBalls),
        playerId: pid,
        playerName: playerMap.get(pid)?.name ?? "Batter",
      });
    }
  }

  return fows;
}

export function computeSuggestedMatchResult(
  match: CricketMatch,
  inn1: MatchInnings | undefined,
  inn2: MatchInnings | undefined,
  teams: Team[],
  squadSizeDefault = 8
): { winnerTeamId: string | null; summary: string } | null {
  if (!inn1 || !inn2) return null;
  const teamMap = new Map(teams.map((t) => [t.id, t]));
  const batFirst = teamMap.get(inn1.batting_team_id);
  const batSecond = teamMap.get(inn2.batting_team_id);
  if (!batFirst || !batSecond) return null;

  if (inn2.total_runs > inn1.total_runs) {
    const maxWickets = Math.max(1, squadSizeDefault - 1);
    const wicketsRemaining = Math.max(1, maxWickets - inn2.wickets);
    return {
      winnerTeamId: batSecond.id,
      summary: `${batSecond.name} won by ${wicketsRemaining} wicket${wicketsRemaining === 1 ? "" : "s"}`,
    };
  }
  if (inn1.total_runs > inn2.total_runs) {
    const margin = inn1.total_runs - inn2.total_runs;
    return {
      winnerTeamId: batFirst.id,
      summary: `${batFirst.name} won by ${margin} run${margin === 1 ? "" : "s"}`,
    };
  }
  return {
    winnerTeamId: null,
    summary: `Match Tied (${inn1.total_runs} - ${inn2.total_runs})`,
  };
}

export function computePointsTable(
  matches: CricketMatch[],
  innings: MatchInnings[],
  teams: Team[],
  players: Player[]
): PointsRow[] {
  const squadCounts = new Map<string, number>();
  for (const p of players) {
    if (p.sold_to && p.status === "sold") {
      squadCounts.set(p.sold_to, (squadCounts.get(p.sold_to) ?? 0) + 1);
    }
  }

  const rows = new Map<string, PointsRow>(
    teams.map((team) => [
      team.id,
      {
        team,
        played: 0,
        won: 0,
        lost: 0,
        tiedOrNr: 0,
        points: 0,
        runsFor: 0,
        oversFacedDecimal: 0,
        runsAgainst: 0,
        oversBowledDecimal: 0,
        nrr: 0,
      },
    ])
  );

  for (const m of matches) {
    if (m.status !== "completed" && m.status !== "abandoned") continue;
    const rowA = rows.get(m.team_a_id);
    const rowB = rows.get(m.team_b_id);
    if (!rowA || !rowB) continue;

    rowA.played += 1;
    rowB.played += 1;

    if (m.winner_team_id === m.team_a_id) {
      rowA.won += 1;
      rowA.points += 2;
      rowB.lost += 1;
    } else if (m.winner_team_id === m.team_b_id) {
      rowB.won += 1;
      rowB.points += 2;
      rowA.lost += 1;
    } else {
      rowA.tiedOrNr += 1;
      rowB.tiedOrNr += 1;
      rowA.points += 1;
      rowB.points += 1;
    }

    const mInnings = innings.filter((i) => i.match_id === m.id);
    for (const inn of mInnings) {
      const batRow = rows.get(inn.batting_team_id);
      const bowlRow = rows.get(inn.bowling_team_id);
      if (!batRow || !bowlRow) continue;

      const batSquadSize = Math.max(2, squadCounts.get(inn.batting_team_id) ?? 8);
      const isAllOut = inn.wickets >= batSquadSize - 1;
      const oversUsed = isAllOut
        ? m.overs_limit
        : ballsToNrrOvers(inn.legal_balls);

      batRow.runsFor += inn.total_runs;
      batRow.oversFacedDecimal += oversUsed;

      bowlRow.runsAgainst += inn.total_runs;
      bowlRow.oversBowledDecimal += oversUsed;
    }
  }

  return Array.from(rows.values())
    .map((r) => {
      const rateFor = r.oversFacedDecimal > 0 ? r.runsFor / r.oversFacedDecimal : 0;
      const rateAgainst =
        r.oversBowledDecimal > 0 ? r.runsAgainst / r.oversBowledDecimal : 0;
      return {
        ...r,
        nrr: rateFor - rateAgainst,
      };
    })
    .sort(
      (a, b) =>
        b.points - a.points ||
        b.nrr - a.nrr ||
        b.won - a.won ||
        a.team.name.localeCompare(b.team.name)
    );
}

export function computeTournamentLeaders(
  balls: BallEvent[],
  players: Player[],
  teams: Team[]
): {
  battingLeaders: TournamentBattingLeader[];
  bowlingLeaders: TournamentBowlingLeader[];
} {
  const playerMap = new Map(players.map((p) => [p.id, p]));
  const teamMap = new Map(teams.map((t) => [t.id, t]));

  const batMap = new Map<
    string,
    {
      runs: number;
      balls: number;
      fours: number;
      sixes: number;
      inningsSet: Set<string>;
      runsByInnings: Map<string, number>;
    }
  >();

  const bowlMap = new Map<
    string,
    {
      wickets: number;
      legalBalls: number;
      runsConceded: number;
      figuresByInnings: Map<string, { wickets: number; runs: number }>;
    }
  >();

  for (const ball of balls) {
    if (ball.striker_id) {
      let b = batMap.get(ball.striker_id);
      if (!b) {
        b = {
          runs: 0,
          balls: 0,
          fours: 0,
          sixes: 0,
          inningsSet: new Set(),
          runsByInnings: new Map(),
        };
        batMap.set(ball.striker_id, b);
      }
      b.inningsSet.add(ball.innings_id);
      b.runs += ball.runs_bat;
      if (ball.extra_type !== "wide") b.balls += 1;
      if (ball.is_four) b.fours += 1;
      if (ball.is_six) b.sixes += 1;
      b.runsByInnings.set(
        ball.innings_id,
        (b.runsByInnings.get(ball.innings_id) ?? 0) + ball.runs_bat
      );
    }

    if (ball.bowler_id) {
      let bw = bowlMap.get(ball.bowler_id);
      if (!bw) {
        bw = {
          wickets: 0,
          legalBalls: 0,
          runsConceded: 0,
          figuresByInnings: new Map(),
        };
        bowlMap.set(ball.bowler_id, bw);
      }
      if (ball.is_legal_delivery) bw.legalBalls += 1;
      const runs =
        ball.extra_type === "bye" || ball.extra_type === "legbye" || ball.extra_type === "penalty"
          ? 0
          : ball.runs_bat + ball.runs_extras;
      bw.runsConceded += runs;

      const isBowlerWicket =
        ball.is_wicket && ball.wicket_type !== "run_out" && ball.wicket_type !== "retired";
      if (isBowlerWicket) bw.wickets += 1;

      const fig = bw.figuresByInnings.get(ball.innings_id) ?? { wickets: 0, runs: 0 };
      fig.runs += runs;
      if (isBowlerWicket) fig.wickets += 1;
      bw.figuresByInnings.set(ball.innings_id, fig);
    }
  }

  const battingLeaders: TournamentBattingLeader[] = Array.from(batMap.entries())
    .map(([playerId, stat]) => {
      const p = playerMap.get(playerId);
      const t = p?.sold_to ? teamMap.get(p.sold_to) : undefined;
      let highest = 0;
      stat.runsByInnings.forEach((r) => {
        if (r > highest) highest = r;
      });
      return {
        playerId,
        name: p?.name ?? "Batter",
        teamId: p?.sold_to ?? null,
        teamName: t?.name ?? "TCL",
        photoUrl: p?.photo_url ?? null,
        runs: stat.runs,
        balls: stat.balls,
        fours: stat.fours,
        sixes: stat.sixes,
        innings: stat.inningsSet.size,
        highest,
        strikeRate: stat.balls > 0 ? ((stat.runs / stat.balls) * 100).toFixed(1) : "0.0",
      };
    })
    .sort((a, b) => b.runs - a.runs || b.sixes - a.sixes || a.balls - b.balls);

  const bowlingLeaders: TournamentBowlingLeader[] = Array.from(bowlMap.entries())
    .map(([playerId, stat]) => {
      const p = playerMap.get(playerId);
      const t = p?.sold_to ? teamMap.get(p.sold_to) : undefined;
      let bestWickets = 0;
      let bestRuns = 0;
      stat.figuresByInnings.forEach((fig) => {
        if (
          fig.wickets > bestWickets ||
          (fig.wickets === bestWickets && (bestWickets > 0 ? fig.runs < bestRuns : fig.runs < bestRuns))
        ) {
          bestWickets = fig.wickets;
          bestRuns = fig.runs;
        }
      });
      return {
        playerId,
        name: p?.name ?? "Bowler",
        teamId: p?.sold_to ?? null,
        teamName: t?.name ?? "TCL",
        photoUrl: p?.photo_url ?? null,
        wickets: stat.wickets,
        legalBalls: stat.legalBalls,
        runsConceded: stat.runsConceded,
        oversDisplay: formatOvers(stat.legalBalls),
        economy:
          stat.legalBalls > 0 ? ((stat.runsConceded * 6) / stat.legalBalls).toFixed(2) : "0.00",
        bestWickets,
        bestRuns,
      };
    })
    .sort(
      (a, b) =>
        b.wickets - a.wickets ||
        Number(a.economy) - Number(b.economy) ||
        b.legalBalls - a.legalBalls
    );

  return { battingLeaders, bowlingLeaders };
}

export function classifyCricketShotZone(
  xNorm: number,
  yNorm: number,
  leftHanded = false
): string {
  const effectiveX = leftHanded ? 100 - xNorm : xNorm;
  const dx = effectiveX - 50;
  const dy = yNorm - 44;
  // Use square infield bounds matching the 23..77 x 21..77 inner box
  const isDeep = xNorm < 23 || xNorm > 77 || yNorm < 21 || yNorm > 77;

  const deg = (Math.atan2(dy, dx) * 180) / Math.PI; // -180 .. 180

  if (deg >= 45 && deg < 90) return isDeep ? "Long-On" : "Mid-On";
  if (deg >= 90 && deg < 135) return isDeep ? "Long-Off" : "Mid-Off";
  if (deg >= 0 && deg < 45) return isDeep ? "Deep Mid-Wicket" : "Mid-Wicket";
  if (deg >= 135 && deg <= 180) return isDeep ? "Deep Extra Cover" : "Extra Cover";
  if (deg >= -45 && deg < 0) return isDeep ? "Deep Square Leg" : "Square Leg";
  if (deg >= -180 && deg < -135) return isDeep ? "Deep Point" : "Point";
  if (deg >= -90 && deg < -45) return isDeep ? "Deep Fine Leg" : "Fine Leg";
  return isDeep ? "Deep Third Man" : "Third Man";
}

export function buildAutoCommentary(params: {
  batterName?: string | null;
  bowlerName?: string | null;
  runsBat?: number;
  runsExtras?: number;
  extraType?: BallEvent["extra_type"];
  isWicket?: boolean;
  wicketType?: BallEvent["wicket_type"];
  shotZone?: string | null;
}): string {
  const batter = params.batterName || "Batter";
  const bowler = params.bowlerName || "Bowler";
  const zone = params.shotZone?.trim();
  const runsBat = params.runsBat ?? 0;
  const runsExtras = params.runsExtras ?? 0;

  if (params.isWicket) {
    const wt = (params.wicketType || "out").replace("_", " ");
    return `${bowler} to ${batter}, OUT (${wt})${zone ? ` near ${zone}` : ""}!`;
  }

  if (params.extraType === "wide") {
    const extra = runsExtras - 1;
    return `${bowler} to ${batter}, WIDE${extra > 0 ? ` + ${extra} extra` : ""}!`;
  }

  if (params.extraType === "noball") {
    return `${bowler} to ${batter}, NO BALL${runsBat > 0 ? ` and ${runsBat} off the bat${zone ? ` through ${zone}` : ""}` : ""}!`;
  }

  if (params.extraType === "bye" || params.extraType === "legbye") {
    const label = params.extraType === "bye" ? "bye" : "leg bye";
    return `${bowler} to ${batter}, ${runsExtras} ${label}${runsExtras > 1 ? "s" : ""}${zone ? ` down to ${zone}` : ""}.`;
  }

  if (runsBat === 6) {
    return `${bowler} to ${batter}, SIX! Launched cleanly${zone ? ` over ${zone}` : " into the stands"}!`;
  }
  if (runsBat === 4) {
    return `${bowler} to ${batter}, FOUR! Cracked away${zone ? ` through ${zone}` : " to the boundary"}!`;
  }
  if (runsBat === 0) {
    return `${bowler} to ${batter}, dot ball${zone ? ` defended toward ${zone}` : ""}.`;
  }
  return `${bowler} to ${batter}, ${runsBat} run${runsBat > 1 ? "s" : ""}${zone ? ` played toward ${zone}` : ""}.`;
}
