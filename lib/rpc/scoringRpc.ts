import crypto from "crypto";
import {
  deleteRow,
  isValidAdminSession,
  isValidScorerSession,
  nowIso,
  patchRow,
  readCollection,
  readRow,
  readSingleton,
  writeRow,
} from "@/lib/rpc/rtdbStore";
import { DEFAULT_TCL_RULE_CONFIG } from "@/lib/tclRules";

type RpcArgs = Record<string, unknown>;

function strOrNull(val: unknown): string | null {
  if (typeof val !== "string") return null;
  const trimmed = val.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function doesNoballTriggerFreeHit(cfg: Record<string, unknown>, reason: string | null): boolean {
  const enabled = cfg.free_hit_enabled !== false;
  if (!enabled) return false;
  const confirmed = cfg.confirmed_admin_rules as Record<string, unknown> | undefined;
  const reasons = confirmed?.free_hit_no_ball_reasons;
  const eff = reason && reason.trim() ? reason.trim() : "front_foot";
  if (!Array.isArray(reasons)) return true;
  return reasons.includes(eff);
}

async function getEffectiveTclCfg(): Promise<Record<string, unknown>> {
  const row = await readSingleton<Record<string, unknown>>("tcl_rule_config");
  return (row?.config as Record<string, unknown>) ?? { ...DEFAULT_TCL_RULE_CONFIG };
}

export async function recomputeInningsState(inningsId: string): Promise<void> {
  const inn = await readRow<Record<string, unknown>>("match_innings", inningsId);
  if (!inn) return;

  const [match, cfg, allBalls] = await Promise.all([
    readRow<Record<string, unknown>>("matches", String(inn.match_id)),
    getEffectiveTclCfg(),
    readCollection<Record<string, unknown>>("ball_events"),
  ]);

  const ballsPerOver = Math.max(1, Number(cfg.legal_balls_per_over ?? 6));
  const playersPerTeam = Math.max(2, Number(cfg.players_per_team ?? 8));
  const maxWickets = playersPerTeam - 1;
  const oversLimit = Number(match?.overs_limit ?? cfg.overs_per_innings ?? 6);
  const curtainRotate = Boolean(cfg.behind_curtain_bat_rotate_strike ?? false);

  const innBalls = allBalls
    .filter((b) => b.innings_id === inningsId)
    .sort((a, b) => Number(a.sequence_number ?? 0) - Number(b.sequence_number ?? 0));

  let legal = 0;
  let runs = 0;
  let wkts = 0;
  let wides = 0;
  let noballs = 0;
  let byes = 0;
  let legbyes = 0;
  let penalty = 0;
  let freeHit = false;
  let lastOverBowler: string | null = null;
  const ts = nowIso();

  const ballUpdates: Promise<void>[] = [];

  for (const rec of innBalls) {
    const isCurtainBat = String(rec.special_rule ?? "") === "behind_curtain_bat";
    const isLegal = rec.is_legal_delivery !== false;
    let overNum: number;
    let ballInOver: number;
    let lastOverFinished = false;

    if (isLegal) {
      legal += 1;
      overNum = Math.floor((legal - 1) / ballsPerOver);
      ballInOver = ((legal - 1) % ballsPerOver) + 1;
      lastOverFinished = legal % ballsPerOver === 0;
      if (lastOverFinished) {
        lastOverBowler = rec.bowler_id ? String(rec.bowler_id) : null;
      }
    } else {
      overNum = Math.floor(legal / ballsPerOver);
      ballInOver = (legal % ballsPerOver) + 1;
    }

    const rBat = Number(rec.runs_bat ?? 0);
    const rExt = Number(rec.runs_extras ?? 0);
    runs += rBat + rExt;
    if (rec.is_wicket) wkts += 1;

    const extraType = rec.extra_type ? String(rec.extra_type) : null;
    let crossed = 0;
    if (extraType === "wide") {
      wides += rExt;
      crossed = Math.max(0, rExt - 1);
    } else if (extraType === "noball") {
      noballs += rExt;
      crossed =
        isCurtainBat && !curtainRotate ? 0 : rBat + Math.max(0, rExt - 1);
    } else if (extraType === "bye") {
      byes += rExt;
      crossed = rExt;
    } else if (extraType === "legbye") {
      legbyes += rExt;
      crossed = rExt;
    } else if (extraType === "penalty") {
      penalty += rExt;
      crossed = 0;
    } else {
      crossed = isCurtainBat && !curtainRotate ? 0 : rBat;
    }

    let rotate = crossed % 2 === 1;
    if (lastOverFinished) rotate = !rotate;

    let nextFreeHit = false;
    if (
      freeHit &&
      (extraType === "wide" ||
        extraType === "noball" ||
        String(rec.special_rule ?? "") === "dead_ball")
    ) {
      nextFreeHit = true;
    } else if (
      extraType === "noball" &&
      doesNoballTriggerFreeHit(cfg, strOrNull(rec.no_ball_reason))
    ) {
      nextFreeHit = true;
    }

    ballUpdates.push(
      patchRow("ball_events", String(rec.id), {
        over_number: overNum,
        ball_in_over: ballInOver,
        is_four: rBat === 4 && !isCurtainBat,
        is_six: rBat === 6,
        strike_rotated: rotate,
        is_free_hit: freeHit,
        next_is_free_hit: nextFreeHit,
        prev_is_free_hit: freeHit,
        updated_at: ts,
      })
    );

    freeHit = nextFreeHit;
  }

  if (innBalls.length === 0) {
    lastOverBowler = null;
    freeHit = false;
  }

  const targetRuns = inn.target_runs !== null && inn.target_runs !== undefined
    ? Number(inn.target_runs)
    : null;
  const completed =
    legal >= oversLimit * ballsPerOver ||
    wkts >= maxWickets ||
    (targetRuns !== null && runs >= targetRuns);

  await Promise.all([
    ...ballUpdates,
    patchRow("match_innings", inningsId, {
      total_runs: runs,
      wickets: wkts,
      legal_balls: legal,
      extras_wides: wides,
      extras_noballs: noballs,
      extras_byes: byes,
      extras_legbyes: legbyes,
      extras_penalty: penalty,
      is_free_hit: freeHit,
      last_bowler_id: lastOverBowler,
      is_completed: completed,
      updated_at: ts,
    }),
  ]);

  if (match) {
    if (completed && Number(inn.innings_number) === 1 && match.status === "live") {
      await patchRow("matches", String(match.id), {
        status: "innings_break",
        updated_at: ts,
      });
    } else if (!completed && Number(inn.innings_number) === 1 && match.status === "innings_break") {
      await patchRow("matches", String(match.id), {
        status: "live",
        updated_at: ts,
      });
    }
  }
}

export async function scoringUpsertFixture(args: RpcArgs) {
  if (!(await isValidScorerSession(strOrNull(args.p_token)))) {
    return { error: "Scoring Admin authentication required" };
  }
  const teamA = strOrNull(args.p_team_a_id);
  const teamB = strOrNull(args.p_team_b_id);
  if (!teamA || !teamB || teamA === teamB) {
    return { error: "Select two distinct teams" };
  }

  const matchId = strOrNull(args.p_match_id);
  const ts = nowIso();
  const matchNumber = Math.max(1, Math.trunc(Number(args.p_match_number ?? 1) || 1));
  const title = strOrNull(args.p_title) ?? "League Match";
  const stage = strOrNull(args.p_stage) ?? "Group Stage";
  const venue = strOrNull(args.p_venue) ?? "TCL Ground, Alirajpur";
  const scheduledAt = strOrNull(args.p_scheduled_at);
  const oversLimit = Math.max(1, Math.min(50, Math.trunc(Number(args.p_overs_limit ?? 6) || 6)));

  if (!matchId) {
    const id = crypto.randomUUID();
    await writeRow("matches", id, {
      id,
      match_number: matchNumber,
      title,
      stage,
      venue,
      scheduled_at: scheduledAt,
      overs_limit: oversLimit,
      team_a_id: teamA,
      team_b_id: teamB,
      toss_winner_id: null,
      toss_decision: null,
      status: "scheduled",
      current_innings: 1,
      batting_first_team_id: null,
      winner_team_id: null,
      result_summary: null,
      man_of_the_match_player_id: null,
      is_broadcast_featured: false,
      team_a_xi: [],
      team_b_xi: [],
      created_at: ts,
      updated_at: ts,
    });
    return { success: true, match_id: id };
  }

  const cur = await readRow<Record<string, unknown>>("matches", matchId);
  if (!cur) return { error: "Match not found" };
  await patchRow("matches", matchId, {
    match_number: matchNumber,
    title,
    stage,
    venue,
    scheduled_at: scheduledAt,
    overs_limit: oversLimit,
    team_a_id: teamA,
    team_b_id: teamB,
    updated_at: ts,
  });
  return { success: true, match_id: matchId };
}

export async function scoringDeleteFixture(args: RpcArgs) {
  if (!(await isValidScorerSession(strOrNull(args.p_token)))) {
    return { error: "Scoring Admin authentication required" };
  }
  const matchId = strOrNull(args.p_match_id);
  if (!matchId) return { error: "Match ID is required" };

  const [innings, balls, logs] = await Promise.all([
    readCollection<Record<string, unknown>>("match_innings"),
    readCollection<Record<string, unknown>>("ball_events"),
    readCollection<Record<string, unknown>>("ball_audit_logs"),
  ]);

  await Promise.all([
    deleteRow("matches", matchId),
    ...innings.filter((i) => i.match_id === matchId).map((i) => deleteRow("match_innings", String(i.id))),
    ...balls.filter((b) => b.match_id === matchId).map((b) => deleteRow("ball_events", String(b.id))),
    ...logs.filter((l) => l.match_id === matchId).map((l) => deleteRow("ball_audit_logs", String(l.id))),
  ]);

  return { success: true };
}

export async function scoringSetBroadcastMatch(args: RpcArgs) {
  if (!(await isValidScorerSession(strOrNull(args.p_token)))) {
    return { error: "Scoring Admin authentication required" };
  }
  const matchId = strOrNull(args.p_match_id);
  const switchMode = args.p_switch_broadcast_mode !== false;
  const ts = nowIso();
  const matches = await readCollection<Record<string, unknown>>("matches");

  await Promise.all(
    matches
      .filter((m) => m.is_broadcast_featured && m.id !== matchId)
      .map((m) =>
        patchRow("matches", String(m.id), { is_broadcast_featured: false, updated_at: ts })
      )
  );
  if (matchId) {
    await patchRow("matches", matchId, { is_broadcast_featured: true, updated_at: ts });
  }
  if (switchMode) {
    await patchRow("broadcast_settings", "1", {
      broadcast_mode: "live_scoring",
      updated_at: ts,
    });
  }
  return { success: true };
}

export async function scoringStartMatchInnings(args: RpcArgs) {
  if (!(await isValidScorerSession(strOrNull(args.p_token)))) {
    return { error: "Scoring Admin authentication required" };
  }
  const matchId = strOrNull(args.p_match_id);
  const inningsNumber = Number(args.p_innings_number ?? 1);
  const battingTeamId = strOrNull(args.p_batting_team_id);
  const bowlingTeamId = strOrNull(args.p_bowling_team_id);
  if (!matchId || !battingTeamId || !bowlingTeamId) {
    return { error: "Match, batting team, and bowling team are required" };
  }

  const [match, allInnings] = await Promise.all([
    readRow<Record<string, unknown>>("matches", matchId),
    readCollection<Record<string, unknown>>("match_innings"),
  ]);
  if (!match) return { error: "Match not found" };

  let target: number | null = null;
  if (inningsNumber === 2) {
    const first = allInnings.find(
      (i) => i.match_id === matchId && Number(i.innings_number) === 1
    );
    if (first && first.total_runs !== undefined && first.total_runs !== null) {
      target = Number(first.total_runs) + 1;
    }
  }

  const ts = nowIso();
  const strikerId = strOrNull(args.p_striker_id);
  const nonStrikerId = strOrNull(args.p_non_striker_id);
  const bowlerId = strOrNull(args.p_bowler_id);

  await patchRow("matches", matchId, {
    status: "live",
    current_innings: inningsNumber,
    toss_winner_id: strOrNull(args.p_toss_winner_id) ?? match.toss_winner_id ?? null,
    toss_decision: strOrNull(args.p_toss_decision) ?? match.toss_decision ?? null,
    overs_limit:
      args.p_overs_limit !== undefined && args.p_overs_limit !== null
        ? Number(args.p_overs_limit)
        : match.overs_limit,
    batting_first_team_id:
      inningsNumber === 1
        ? battingTeamId
        : match.batting_first_team_id ?? bowlingTeamId,
    updated_at: ts,
  });

  const existingInn = allInnings.find(
    (i) => i.match_id === matchId && Number(i.innings_number) === inningsNumber
  );
  const inningsId = existingInn ? String(existingInn.id) : crypto.randomUUID();

  if (existingInn) {
    await patchRow("match_innings", inningsId, {
      batting_team_id: battingTeamId,
      bowling_team_id: bowlingTeamId,
      target_runs: target ?? existingInn.target_runs ?? null,
      striker_player_id: strikerId ?? existingInn.striker_player_id ?? null,
      non_striker_player_id: nonStrikerId ?? existingInn.non_striker_player_id ?? null,
      current_bowler_id: bowlerId ?? existingInn.current_bowler_id ?? null,
      is_completed: false,
      updated_at: ts,
    });
  } else {
    await writeRow("match_innings", inningsId, {
      id: inningsId,
      match_id: matchId,
      innings_number: inningsNumber,
      batting_team_id: battingTeamId,
      bowling_team_id: bowlingTeamId,
      total_runs: 0,
      wickets: 0,
      legal_balls: 0,
      extras_wides: 0,
      extras_noballs: 0,
      extras_byes: 0,
      extras_legbyes: 0,
      extras_penalty: 0,
      target_runs: target,
      striker_player_id: strikerId,
      non_striker_player_id: nonStrikerId,
      current_bowler_id: bowlerId,
      is_completed: false,
      is_free_hit: false,
      last_bowler_id: null,
      updated_at: ts,
    });
  }

  if (match.is_broadcast_featured && (strikerId || bowlerId)) {
    await patchRow("broadcast_settings", "1", {
      featured_player_id: strikerId ?? bowlerId,
      featured_player_role: strikerId ? "striker" : "bowler",
      featured_player_at: ts,
      updated_at: ts,
    });
  }

  return { success: true, innings_id: inningsId };
}

export async function scoringSetActivePlayers(args: RpcArgs) {
  const token = strOrNull(args.p_token);
  if (!(await isValidScorerSession(token))) {
    return { error: "Scoring Admin authentication required" };
  }
  const actor = (await isValidAdminSession(token)) ? "admin" : "scorer";
  const inningsId = strOrNull(args.p_innings_id);
  if (!inningsId) return { error: "Innings ID is required" };

  const inn = await readRow<Record<string, unknown>>("match_innings", inningsId);
  if (!inn) return { error: "Innings not found" };

  const [match, cfg, allBalls] = await Promise.all([
    readRow<Record<string, unknown>>("matches", String(inn.match_id)),
    getEffectiveTclCfg(),
    readCollection<Record<string, unknown>>("ball_events"),
  ]);

  const ballsPerOver = Math.max(1, Number(cfg.legal_balls_per_over ?? 6));
  const maxBowlerOvers = Math.max(1, Number(cfg.max_overs_per_bowler_per_match ?? 2));
  const strikerId = strOrNull(args.p_striker_id);
  const nonStrikerId = strOrNull(args.p_non_striker_id);
  const bowlerId = strOrNull(args.p_bowler_id);
  const swapStrike = Boolean(args.p_swap_strike);
  const ts = nowIso();

  if (bowlerId) {
    const legalBalls = Number(inn.legal_balls ?? 0);
    if (legalBalls % ballsPerOver === 0 && legalBalls > 0 && inn.last_bowler_id === bowlerId) {
      return { error: "Bowler cannot bowl two consecutive overs" };
    }
    const bowlerBalls = allBalls.filter(
      (b) =>
        b.match_id === inn.match_id &&
        b.bowler_id === bowlerId &&
        b.is_legal_delivery !== false
    ).length;
    if (bowlerBalls >= maxBowlerOvers * ballsPerOver) {
      return { error: `Bowler has reached maximum ${maxBowlerOvers} overs in this match` };
    }
  }

  if (swapStrike) {
    await patchRow("match_innings", inningsId, {
      striker_player_id: inn.non_striker_player_id ?? null,
      non_striker_player_id: inn.striker_player_id ?? null,
      updated_at: ts,
    });
  } else {
    const effStriker = strikerId ?? strOrNull(inn.striker_player_id);
    const effNonStriker = nonStrikerId ?? strOrNull(inn.non_striker_player_id);
    if (effStriker && effNonStriker && effStriker === effNonStriker) {
      return { error: "Striker and Non-Striker cannot be the same player" };
    }

    let newPlayer: string | null = null;
    let newRole: string | null = null;
    if (strikerId && strikerId !== inn.striker_player_id && strikerId !== inn.non_striker_player_id) {
      newPlayer = strikerId;
      newRole = "striker";
    } else if (
      nonStrikerId &&
      nonStrikerId !== inn.non_striker_player_id &&
      nonStrikerId !== inn.striker_player_id
    ) {
      newPlayer = nonStrikerId;
      newRole = "non_striker";
    } else if (bowlerId && bowlerId !== inn.current_bowler_id) {
      newPlayer = bowlerId;
      newRole = "bowler";
    }

    await patchRow("match_innings", inningsId, {
      striker_player_id: effStriker,
      non_striker_player_id: effNonStriker,
      current_bowler_id: bowlerId ?? inn.current_bowler_id ?? null,
      updated_at: ts,
    });

    if (newPlayer && match?.is_broadcast_featured) {
      await patchRow("broadcast_settings", "1", {
        featured_player_id: newPlayer,
        featured_player_role: newRole,
        featured_player_at: ts,
        updated_at: ts,
      });
    }
  }

  const logId = crypto.randomUUID();
  await writeRow("ball_audit_logs", logId, {
    id: logId,
    match_id: inn.match_id,
    innings_id: inningsId,
    ball_id: null,
    action: "correct_players",
    actor,
    before_snapshot: {
      striker_id: inn.striker_player_id ?? null,
      non_striker_id: inn.non_striker_player_id ?? null,
      bowler_id: inn.current_bowler_id ?? null,
    },
    after_snapshot: {
      striker_id: strikerId ?? inn.striker_player_id ?? null,
      non_striker_id: nonStrikerId ?? inn.non_striker_player_id ?? null,
      bowler_id: bowlerId ?? inn.current_bowler_id ?? null,
      swap: swapStrike,
    },
    note: null,
    created_at: ts,
  });

  return { success: true };
}

export async function scoringQuickAddPlayer(args: RpcArgs) {
  if (!(await isValidScorerSession(strOrNull(args.p_token)))) {
    return { error: "Scoring Admin authentication required" };
  }
  const name = strOrNull(args.p_name);
  const teamId = strOrNull(args.p_team_id);
  if (!name || !teamId) {
    return { error: "Player name and team are required" };
  }
  const id = crypto.randomUUID();
  await writeRow("players", id, {
    id,
    name,
    role: strOrNull(args.p_role) ?? "Batsman",
    category: "Squad Player",
    base_price: 100,
    photo_url: null,
    country: "India",
    batting_style: null,
    bowling_style: null,
    status: "sold",
    sold_to: teamId,
    sold_price: 100,
    queue_order: null,
    main_auction_done: true,
    auction_round: 1,
    stats: {},
    created_at: nowIso(),
  });
  return { success: true, player_id: id };
}

export async function scoringRecordBall(args: RpcArgs) {
  const token = strOrNull(args.p_token);
  if (!(await isValidScorerSession(token))) {
    return { error: "Scoring Admin authentication required" };
  }
  const actor = (await isValidAdminSession(token)) ? "admin" : "scorer";
  const inningsId = strOrNull(args.p_innings_id);
  if (!inningsId) return { error: "Innings ID is required" };

  const [inn, cfg, allBalls] = await Promise.all([
    readRow<Record<string, unknown>>("match_innings", inningsId),
    getEffectiveTclCfg(),
    readCollection<Record<string, unknown>>("ball_events"),
  ]);
  if (!inn) return { error: "Innings not found" };

  const match = await readRow<Record<string, unknown>>("matches", String(inn.match_id));
  const ballsPerOver = Math.max(1, Number(cfg.legal_balls_per_over ?? 6));
  const playersPerTeam = Math.max(2, Number(cfg.players_per_team ?? 8));
  const maxWickets = playersPerTeam - 1;
  const maxBowlerOvers = Math.max(1, Number(cfg.max_overs_per_bowler_per_match ?? 2));
  const oversLimit = Number(match?.overs_limit ?? cfg.overs_per_innings ?? 6);
  const curtainBatRuns = Math.max(1, Number(cfg.behind_curtain_bat_runs ?? 1));
  const curtainBatRotate = Boolean(cfg.behind_curtain_bat_rotate_strike ?? false);

  if (inn.is_completed) return { error: "Innings is already completed" };
  const curLegal = Number(inn.legal_balls ?? 0);
  const curWickets = Number(inn.wickets ?? 0);
  const curRuns = Number(inn.total_runs ?? 0);

  if (curLegal >= oversLimit * ballsPerOver) {
    return { error: `Innings cannot exceed ${oversLimit} overs` };
  }
  if (curWickets >= maxWickets) {
    return { error: `Team is already all out (${maxWickets} wickets)` };
  }

  const striker = strOrNull(inn.striker_player_id);
  const nonStriker = strOrNull(inn.non_striker_player_id);
  const bowler = strOrNull(inn.current_bowler_id);
  const prevFreeHit = Boolean(inn.is_free_hit);
  let lastOverBowler = strOrNull(inn.last_bowler_id);

  if (!striker || !bowler) {
    return { error: "Select active batsman and bowler before scoring" };
  }
  if (striker === nonStriker) {
    return { error: "Striker and Non-Striker cannot be the same player" };
  }

  if (curLegal % ballsPerOver === 0 && curLegal > 0 && lastOverBowler === bowler) {
    return { error: "Bowler cannot bowl two consecutive overs" };
  }

  const bowlerMatchBalls = allBalls.filter(
    (b) =>
      b.match_id === inn.match_id &&
      b.bowler_id === bowler &&
      b.is_legal_delivery !== false
  ).length;
  if (bowlerMatchBalls >= maxBowlerOvers * ballsPerOver) {
    return { error: `Bowler has reached maximum ${maxBowlerOvers} overs in this match` };
  }

  const isWicket = Boolean(args.p_is_wicket);
  const wicketType = strOrNull(args.p_wicket_type);
  const dismissedArg = strOrNull(args.p_dismissed_player_id);

  if (isWicket) {
    if ((wicketType ?? "").toLowerCase() === "lbw") {
      return { error: "LBW dismissal is not permitted in TCL" };
    }
    if (dismissedArg && dismissedArg !== striker && dismissedArg !== nonStriker) {
      return { error: "Dismissed batter must be Striker or Non-Striker" };
    }
  }

  let effExtra = strOrNull(args.p_extra_type);
  let effSpecial = strOrNull(args.p_special_rule);
  let effNbReason = strOrNull(args.p_no_ball_reason);
  let bat = Math.max(0, Math.trunc(Number(args.p_runs_bat ?? 0) || 0));
  let ext = Math.max(0, Math.trunc(Number(args.p_runs_extras ?? 0) || 0));

  if (effSpecial === "no_ball_running_line") {
    effExtra = "noball";
    effNbReason = "running_line_violation";
  } else if (effSpecial === "no_ball_third_bounce") {
    effExtra = "noball";
    effNbReason = "third_bounce";
  } else if (effSpecial === "no_ball_outside_pitch") {
    effExtra = "noball";
    effNbReason = "outside_pitch_area";
  }

  let isLegal: boolean;
  let runsCrossed = 0;

  if (effSpecial === "dead_ball") {
    effExtra = null;
    isLegal = false;
    bat = 0;
    ext = 0;
    runsCrossed = 0;
    if (isWicket && wicketType && ["bowled", "caught", "stumped", "hit_wicket"].includes(wicketType)) {
      return { error: `${wicketType} dismissal is not permitted on a Dead Ball` };
    }
  } else if (effExtra === "wide") {
    isLegal = false;
    bat = 0;
    ext = Math.max(1, ext);
    runsCrossed = ext - 1;
    if (isWicket && wicketType && ["bowled", "caught"].includes(wicketType)) {
      return { error: `${wicketType} dismissal is not permitted on a Wide delivery` };
    }
  } else if (effExtra === "noball") {
    isLegal = false;
    effNbReason = effNbReason ?? "front_foot";
    ext = Math.max(1, ext);
    if (effSpecial === "behind_curtain_bat") {
      bat = curtainBatRuns;
      runsCrossed = curtainBatRotate ? bat + (ext - 1) : 0;
    } else {
      runsCrossed = bat + (ext - 1);
    }
    if (isWicket && wicketType && ["bowled", "caught", "stumped", "hit_wicket"].includes(wicketType)) {
      return { error: `${wicketType} dismissal is not permitted on a No-Ball` };
    }
  } else if (effSpecial === "behind_curtain_bat") {
    if (effExtra && effExtra !== "noball") {
      return { error: "Behind Curtain – Bat cannot be credited to extras" };
    }
    effExtra = null;
    isLegal = true;
    bat = curtainBatRuns;
    ext = 0;
    runsCrossed = curtainBatRotate ? bat : 0;
  } else if (effSpecial === "behind_curtain_bye") {
    if (bat > 0) {
      return { error: "Behind Curtain – Bye cannot be credited to batter runs" };
    }
    effExtra = "bye";
    isLegal = true;
    bat = 0;
    ext = Math.max(1, ext);
    runsCrossed = ext;
  } else if (effExtra === "bye" || effExtra === "legbye") {
    isLegal = true;
    bat = 0;
    ext = Math.max(1, ext);
    runsCrossed = ext;
  } else if (effExtra === "penalty") {
    effSpecial = effSpecial ?? "penalty_runs";
    isLegal = false;
    bat = 0;
    ext = Math.max(1, ext);
    runsCrossed = 0;
  } else {
    isLegal = true;
    ext = 0;
    runsCrossed = bat;
  }

  if (prevFreeHit && isWicket && wicketType) {
    if (
      ["bowled", "caught", "hit_wicket"].includes(wicketType) ||
      (wicketType === "stumped" && effExtra !== "wide")
    ) {
      return { error: `${wicketType} dismissal is not permitted on a Free Hit` };
    }
  }

  let nextFreeHit = false;
  if (
    prevFreeHit &&
    (effExtra === "wide" || effExtra === "noball" || effSpecial === "dead_ball")
  ) {
    nextFreeHit = true;
  } else if (effExtra === "noball" && doesNoballTriggerFreeHit(cfg, effNbReason)) {
    nextFreeHit = true;
  }

  const maxSeq = allBalls
    .filter((b) => b.innings_id === inningsId)
    .reduce((m, b) => Math.max(m, Number(b.sequence_number ?? 0)), 0);
  const seq = maxSeq + 1;

  let newBalls: number;
  let overNum: number;
  let ballInOver: number;
  let overFinished = false;

  if (isLegal) {
    newBalls = curLegal + 1;
    overNum = Math.floor((newBalls - 1) / ballsPerOver);
    ballInOver = ((newBalls - 1) % ballsPerOver) + 1;
    overFinished = newBalls % ballsPerOver === 0;
  } else {
    newBalls = curLegal;
    overNum = Math.floor(curLegal / ballsPerOver);
    ballInOver = (curLegal % ballsPerOver) + 1;
  }

  const newTotal = curRuns + bat + ext;
  const newWickets = curWickets + (isWicket ? 1 : 0);

  let nextStriker: string | null = striker;
  let nextNonStriker: string | null = nonStriker;
  let nextBowler: string | null = bowler;
  let dismissed: string | null = null;
  const nextBatsmanId = strOrNull(args.p_next_batsman_id);

  if (isWicket) {
    dismissed = dismissedArg ?? striker;
    if (dismissed === nextStriker) nextStriker = nextBatsmanId;
    else if (dismissed === nextNonStriker) nextNonStriker = nextBatsmanId;
  }

  if (runsCrossed % 2 === 1) {
    const tmp = nextStriker;
    nextStriker = nextNonStriker;
    nextNonStriker = tmp;
  }

  if (overFinished) {
    const tmp = nextStriker;
    nextStriker = nextNonStriker;
    nextNonStriker = tmp;
    lastOverBowler = bowler;
    if (newBalls < oversLimit * ballsPerOver) {
      nextBowler = null;
    }
  }

  const strikeRotated = nextStriker !== striker;
  const targetRuns =
    inn.target_runs !== null && inn.target_runs !== undefined ? Number(inn.target_runs) : null;
  const inningsFinished =
    newBalls >= oversLimit * ballsPerOver ||
    newWickets >= maxWickets ||
    (targetRuns !== null && newTotal >= targetRuns);

  const ballId = crypto.randomUUID();
  const ts = nowIso();

  const ballRow: Record<string, unknown> = {
    id: ballId,
    match_id: inn.match_id,
    innings_id: inningsId,
    innings_number: inn.innings_number,
    sequence_number: seq,
    over_number: overNum,
    ball_in_over: ballInOver,
    striker_id: striker,
    non_striker_id: nonStriker,
    bowler_id: bowler,
    runs_bat: bat,
    runs_extras: ext,
    extra_type: effExtra,
    is_legal_delivery: isLegal,
    is_wicket: isWicket,
    wicket_type: wicketType,
    dismissed_player_id: dismissed,
    fielder_id: strOrNull(args.p_fielder_id),
    is_four: bat === 4 && effSpecial !== "behind_curtain_bat",
    is_six: bat === 6,
    commentary: strOrNull(args.p_commentary),
    shot_x: args.p_shot_x ?? null,
    shot_y: args.p_shot_y ?? null,
    shot_zone: strOrNull(args.p_shot_zone),
    special_rule: effSpecial,
    no_ball_reason: effNbReason,
    strike_rotated: strikeRotated,
    is_free_hit: prevFreeHit,
    next_is_free_hit: nextFreeHit,
    prev_striker_id: striker,
    prev_non_striker_id: nonStriker,
    prev_bowler_id: bowler,
    prev_is_free_hit: prevFreeHit,
    recorded_by: actor,
    created_at: ts,
    updated_at: ts,
  };

  const innPatch: Record<string, unknown> = {
    total_runs: newTotal,
    wickets: newWickets,
    legal_balls: newBalls,
    extras_wides: Number(inn.extras_wides ?? 0) + (effExtra === "wide" ? ext : 0),
    extras_noballs: Number(inn.extras_noballs ?? 0) + (effExtra === "noball" ? ext : 0),
    extras_byes: Number(inn.extras_byes ?? 0) + (effExtra === "bye" ? ext : 0),
    extras_legbyes: Number(inn.extras_legbyes ?? 0) + (effExtra === "legbye" ? ext : 0),
    extras_penalty: Number(inn.extras_penalty ?? 0) + (effExtra === "penalty" ? ext : 0),
    striker_player_id: nextStriker,
    non_striker_player_id: nextNonStriker,
    current_bowler_id: nextBowler,
    is_free_hit: nextFreeHit,
    last_bowler_id: lastOverBowler,
    is_completed: inningsFinished,
    updated_at: ts,
  };

  const logId = crypto.randomUUID();
  const auditRow = {
    id: logId,
    match_id: inn.match_id,
    innings_id: inningsId,
    ball_id: ballId,
    action: "record",
    actor,
    before_snapshot: null,
    after_snapshot: ballRow,
    note: null,
    created_at: ts,
  };

  const writes: Promise<void>[] = [
    writeRow("ball_events", ballId, ballRow),
    patchRow("match_innings", inningsId, innPatch),
    writeRow("ball_audit_logs", logId, auditRow),
  ];

  if (inningsFinished && Number(inn.innings_number) === 1 && match?.status === "live") {
    writes.push(
      patchRow("matches", String(inn.match_id), { status: "innings_break", updated_at: ts })
    );
  }
  if (isWicket && nextBatsmanId && match?.is_broadcast_featured) {
    writes.push(
      patchRow("broadcast_settings", "1", {
        featured_player_id: nextBatsmanId,
        featured_player_role: "batter",
        featured_player_at: ts,
        updated_at: ts,
      })
    );
  }

  await Promise.all(writes);

  return {
    success: true,
    ball_id: ballId,
    over_finished: overFinished,
    innings_finished: inningsFinished,
    is_free_hit: nextFreeHit,
  };
}

export async function scoringUndoLastBall(args: RpcArgs) {
  const token = strOrNull(args.p_token);
  if (!(await isValidScorerSession(token))) {
    return { error: "Scoring Admin authentication required" };
  }
  const actor = (await isValidAdminSession(token)) ? "admin" : "scorer";
  const inningsId = strOrNull(args.p_innings_id);
  if (!inningsId) return { error: "Innings ID is required" };

  const [inn, allBalls] = await Promise.all([
    readRow<Record<string, unknown>>("match_innings", inningsId),
    readCollection<Record<string, unknown>>("ball_events"),
  ]);
  if (!inn) return { error: "Innings not found" };

  const innBalls = allBalls
    .filter((b) => b.innings_id === inningsId)
    .sort((a, b) => Number(b.sequence_number ?? 0) - Number(a.sequence_number ?? 0));
  const last = innBalls[0];
  if (!last) return { error: "No balls to undo in this innings" };

  const ts = nowIso();
  const logId = crypto.randomUUID();
  await Promise.all([
    writeRow("ball_audit_logs", logId, {
      id: logId,
      match_id: inn.match_id,
      innings_id: inningsId,
      ball_id: last.id,
      action: "undo",
      actor,
      before_snapshot: last,
      after_snapshot: null,
      note: "Undid last delivery",
      created_at: ts,
    }),
    deleteRow("ball_events", String(last.id)),
    patchRow("match_innings", inningsId, {
      striker_player_id: last.prev_striker_id ?? inn.striker_player_id ?? null,
      non_striker_player_id: last.prev_non_striker_id ?? inn.non_striker_player_id ?? null,
      current_bowler_id: last.prev_bowler_id ?? inn.current_bowler_id ?? null,
      is_free_hit: Boolean(last.prev_is_free_hit),
      is_completed: false,
      updated_at: ts,
    }),
  ]);

  await recomputeInningsState(inningsId);
  return { success: true };
}

export async function scoringEditBall(args: RpcArgs) {
  const token = strOrNull(args.p_token);
  if (!(await isValidScorerSession(token))) {
    return { error: "Scoring Admin authentication required" };
  }
  const actor = (await isValidAdminSession(token)) ? "admin" : "scorer";
  const ballId = strOrNull(args.p_ball_id);
  if (!ballId) return { error: "Ball ID is required" };

  const [before, cfg] = await Promise.all([
    readRow<Record<string, unknown>>("ball_events", ballId),
    getEffectiveTclCfg(),
  ]);
  if (!before) return { error: "Delivery not found" };

  const payload = (args.p_payload as Record<string, unknown>) ?? {};
  let effExtra =
    "extra_type" in payload
      ? strOrNull(payload.extra_type)
      : strOrNull(before.extra_type);
  const effSpecial =
    "special_rule" in payload
      ? strOrNull(payload.special_rule)
      : strOrNull(before.special_rule);
  const effNbReason =
    "no_ball_reason" in payload
      ? strOrNull(payload.no_ball_reason)
      : strOrNull(before.no_ball_reason);

  let bat = Math.max(
    0,
    Math.trunc(Number("runs_bat" in payload ? payload.runs_bat : before.runs_bat) || 0)
  );
  let ext = Math.max(
    0,
    Math.trunc(Number("runs_extras" in payload ? payload.runs_extras : before.runs_extras) || 0)
  );
  const isWicket =
    "is_wicket" in payload ? Boolean(payload.is_wicket) : Boolean(before.is_wicket);
  const wicketType = isWicket
    ? strOrNull("wicket_type" in payload ? payload.wicket_type : before.wicket_type)
    : null;

  if (isWicket && (wicketType ?? "").toLowerCase() === "lbw") {
    return { error: "LBW dismissal is not permitted in TCL" };
  }

  let isLegal = true;
  if (effSpecial === "dead_ball") {
    effExtra = null;
    bat = 0;
    ext = 0;
    isLegal = false;
  } else if (effSpecial === "behind_curtain_bat") {
    effExtra = null;
    bat = Math.max(1, Number(cfg.behind_curtain_bat_runs ?? 1));
    ext = 0;
    isLegal = true;
  } else if (effSpecial === "behind_curtain_bye") {
    effExtra = "bye";
    bat = 0;
    ext = Math.max(1, ext);
    isLegal = true;
  } else if (effExtra && ["wide", "noball", "penalty"].includes(effExtra)) {
    ext = Math.max(1, ext);
    isLegal = false;
    if (effExtra === "wide" || effExtra === "penalty") bat = 0;
  } else if (effExtra && ["bye", "legbye"].includes(effExtra)) {
    ext = Math.max(1, ext);
    bat = 0;
    isLegal = true;
  } else {
    effExtra = null;
    ext = 0;
    isLegal = true;
  }

  const ts = nowIso();
  const patch: Record<string, unknown> = {
    runs_bat: bat,
    runs_extras: ext,
    extra_type: effExtra,
    special_rule: effSpecial,
    no_ball_reason: effNbReason,
    is_legal_delivery: isLegal,
    is_wicket: isWicket,
    wicket_type: wicketType,
    dismissed_player_id: !isWicket
      ? null
      : "dismissed_player_id" in payload
        ? strOrNull(payload.dismissed_player_id)
        : before.dismissed_player_id ?? null,
    fielder_id: !isWicket
      ? null
      : "fielder_id" in payload
        ? strOrNull(payload.fielder_id)
        : before.fielder_id ?? null,
    striker_id:
      "striker_id" in payload ? strOrNull(payload.striker_id) : before.striker_id ?? null,
    non_striker_id:
      "non_striker_id" in payload
        ? strOrNull(payload.non_striker_id)
        : before.non_striker_id ?? null,
    bowler_id: "bowler_id" in payload ? strOrNull(payload.bowler_id) : before.bowler_id ?? null,
    commentary:
      "commentary" in payload ? strOrNull(payload.commentary) : before.commentary ?? null,
    updated_at: ts,
  };

  await patchRow("ball_events", ballId, patch);
  await recomputeInningsState(String(before.innings_id));
  const after = (await readRow<Record<string, unknown>>("ball_events", ballId)) ?? {
    ...before,
    ...patch,
  };

  const logId = crypto.randomUUID();
  await writeRow("ball_audit_logs", logId, {
    id: logId,
    match_id: before.match_id,
    innings_id: before.innings_id,
    ball_id: ballId,
    action: "edit",
    actor,
    before_snapshot: before,
    after_snapshot: after,
    note: strOrNull(args.p_note),
    created_at: ts,
  });

  return { success: true };
}

export async function scoringGetAuditLogs(args: RpcArgs) {
  if (!(await isValidScorerSession(strOrNull(args.p_token)))) {
    return { error: "Scoring Admin authentication required" };
  }
  const inningsId = strOrNull(args.p_innings_id);
  const logs = await readCollection<Record<string, unknown>>("ball_audit_logs");
  const filtered = logs
    .filter((l) => l.innings_id === inningsId)
    .sort((a, b) => String(b.created_at ?? "").localeCompare(String(a.created_at ?? "")))
    .slice(0, 60);
  return { success: true, logs: filtered };
}

export async function scoringEndInnings(args: RpcArgs) {
  if (!(await isValidScorerSession(strOrNull(args.p_token)))) {
    return { error: "Scoring Admin authentication required" };
  }
  const inningsId = strOrNull(args.p_innings_id);
  if (!inningsId) return { error: "Innings ID is required" };
  const inn = await readRow<Record<string, unknown>>("match_innings", inningsId);
  if (!inn) return { error: "Innings not found" };
  const ts = nowIso();
  await patchRow("match_innings", inningsId, { is_completed: true, updated_at: ts });
  if (Number(inn.innings_number) === 1) {
    await patchRow("matches", String(inn.match_id), {
      status: "innings_break",
      updated_at: ts,
    });
  }
  return { success: true, first_innings_runs: Number(inn.total_runs ?? 0) };
}

export async function scoringCompleteMatch(args: RpcArgs) {
  if (!(await isValidScorerSession(strOrNull(args.p_token)))) {
    return { error: "Scoring Admin authentication required" };
  }
  const matchId = strOrNull(args.p_match_id);
  if (!matchId) return { error: "Match ID is required" };
  const [match, allInnings] = await Promise.all([
    readRow<Record<string, unknown>>("matches", matchId),
    readCollection<Record<string, unknown>>("match_innings"),
  ]);
  if (!match) return { error: "Match not found" };

  const ts = nowIso();
  await Promise.all([
    ...allInnings
      .filter((i) => i.match_id === matchId)
      .map((i) => patchRow("match_innings", String(i.id), { is_completed: true, updated_at: ts })),
    patchRow("matches", matchId, {
      status: "completed",
      winner_team_id: strOrNull(args.p_winner_team_id),
      result_summary: strOrNull(args.p_result_summary) ?? match.result_summary ?? null,
      man_of_the_match_player_id:
        strOrNull(args.p_man_of_match_id) ?? match.man_of_the_match_player_id ?? null,
      updated_at: ts,
    }),
  ]);
  return { success: true };
}

export async function scoringResetMatch(args: RpcArgs) {
  if (!(await isValidScorerSession(strOrNull(args.p_token)))) {
    return { error: "Scoring Admin authentication required" };
  }
  const matchId = strOrNull(args.p_match_id);
  if (!matchId) return { error: "Match ID is required" };

  const [innings, balls, logs] = await Promise.all([
    readCollection<Record<string, unknown>>("match_innings"),
    readCollection<Record<string, unknown>>("ball_events"),
    readCollection<Record<string, unknown>>("ball_audit_logs"),
  ]);

  await Promise.all([
    ...logs.filter((l) => l.match_id === matchId).map((l) => deleteRow("ball_audit_logs", String(l.id))),
    ...balls.filter((b) => b.match_id === matchId).map((b) => deleteRow("ball_events", String(b.id))),
    ...innings.filter((i) => i.match_id === matchId).map((i) => deleteRow("match_innings", String(i.id))),
    patchRow("matches", matchId, {
      status: "scheduled",
      current_innings: 1,
      toss_winner_id: null,
      toss_decision: null,
      batting_first_team_id: null,
      winner_team_id: null,
      result_summary: null,
      man_of_the_match_player_id: null,
      updated_at: nowIso(),
    }),
  ]);

  return { success: true };
}
