import type {
  BallEvent,
  ExtraType,
  MatchInnings,
  TclNoBallReason,
  TclRuleConfig,
  TclSpecialRule,
  WicketType,
} from "@/types";

export const DEFAULT_TCL_RULE_CONFIG: TclRuleConfig = {
  format: "TCL_LOCAL_CRICKET",
  players_per_team: 8,
  overs_per_innings: 6,
  legal_balls_per_over: 6,
  max_overs_per_bowler_per_match: 2,
  lbw_enabled: false,
  wide_enabled: true,
  no_ball_enabled: true,
  free_hit_enabled: true,
  behind_keeper_curtain_rule: true,
  behind_curtain_bat_runs: 1,
  behind_curtain_bat_rotate_strike: false,
  behind_curtain_without_bat: "BYE",
  max_legal_bounces_before_batter: 2,
  third_bounce_is_no_ball: true,
  pitch_outside_area_is_no_ball: true,
  bowler_running_line_enabled: true,
  bowler_starting_behind_line_is_no_ball: true,
  bowling_restrictions: false,
  confirmed_admin_rules: {
    free_hit_no_ball_reasons: [
      "front_foot",
      "running_line_violation",
      "third_bounce",
      "outside_pitch_area",
      "illegal_action",
      "dangerous_delivery",
      "other",
    ],
    powerplay_applicable: null,
    min_overs_for_result: null,
    tie_breaker_procedure: null,
    running_line_interpretation: null,
    front_foot_rule_unchanged: true,
    behind_curtain_bye_no_run_policy: null,
  },
};

export const TCL_WICKET_TYPES: { id: WicketType; label: string }[] = [
  { id: "bowled", label: "Bowled" },
  { id: "caught", label: "Caught" },
  { id: "stumped", label: "Stumped" },
  { id: "run_out", label: "Run Out" },
  { id: "hit_wicket", label: "Hit Wicket" },
  { id: "hit_twice", label: "Hit the Ball Twice" },
  { id: "obstructing_field", label: "Obstructing the Field" },
  { id: "retired", label: "Retired Out" },
  { id: "timed_out", label: "Timed Out" },
];

export const TCL_NO_BALL_REASONS: { id: TclNoBallReason; label: string; shortLabel: string }[] = [
  { id: "running_line_violation", label: "No-Ball – Running Line Violation", shortLabel: "Running Line" },
  { id: "third_bounce", label: "No-Ball – Third Bounce", shortLabel: "3rd Bounce" },
  { id: "outside_pitch_area", label: "No-Ball – Outside Pitch Area", shortLabel: "Outside Pitch" },
  { id: "front_foot", label: "Front-Foot No-Ball", shortLabel: "Front Foot" },
  { id: "illegal_action", label: "Illegal Bowling Action", shortLabel: "Illegal Action" },
  { id: "dangerous_delivery", label: "Dangerous / High Full Toss", shortLabel: "Dangerous" },
  { id: "other", label: "Other No-Ball Offence", shortLabel: "Other" },
];

export function formatTclSpecialRuleLabel(
  specialRule?: TclSpecialRule | string | null,
  noBallReason?: TclNoBallReason | string | null
): string | null {
  if (specialRule === "behind_curtain_bat") return "BEHIND CURTAIN – BAT";
  if (specialRule === "behind_curtain_bye") return "BEHIND CURTAIN – BYE";
  if (specialRule === "no_ball_running_line" || noBallReason === "running_line_violation") {
    return "NO-BALL – RUNNING LINE VIOLATION";
  }
  if (specialRule === "no_ball_third_bounce" || noBallReason === "third_bounce") {
    return "NO-BALL – THIRD BOUNCE";
  }
  if (specialRule === "no_ball_outside_pitch" || noBallReason === "outside_pitch_area") {
    return "NO-BALL – OUTSIDE PITCH AREA";
  }
  if (specialRule === "penalty_runs") return "PENALTY RUNS";
  if (specialRule === "dead_ball") return "DEAD BALL";
  if (noBallReason) {
    const found = TCL_NO_BALL_REASONS.find((r) => r.id === noBallReason);
    return found ? found.label.toUpperCase() : null;
  }
  return null;
}

export function getPermittedDismissals(params: {
  extraType?: ExtraType | null;
  specialRule?: TclSpecialRule | null;
  isFreeHit?: boolean;
}): { allowed: WicketType[]; blockedReason: string | null } {
  const { extraType, specialRule, isFreeHit } = params;
  if (specialRule === "dead_ball") {
    return {
      allowed: ["run_out", "hit_twice", "obstructing_field", "retired", "timed_out"],
      blockedReason:
        "Dead Ball: only Run Out, Hit Ball Twice, Obstructing Field, Retired/Timed Out apply (0 runs, not counted in over).",
    };
  }
  if (extraType === "noball") {
    return {
      allowed: ["run_out", "hit_twice", "obstructing_field", "retired", "timed_out"],
      blockedReason: "No-Ball delivery: only Run Out, Hit Ball Twice, Obstructing Field, Retired/Timed Out apply.",
    };
  }
  if (isFreeHit) {
    return {
      allowed:
        extraType === "wide"
          ? ["run_out", "stumped", "hit_twice", "obstructing_field", "retired", "timed_out"]
          : ["run_out", "hit_twice", "obstructing_field", "retired", "timed_out"],
      blockedReason: "FREE HIT active: Bowled, Caught & Hit Wicket are disabled.",
    };
  }
  if (extraType === "wide") {
    return {
      allowed: ["stumped", "run_out", "hit_wicket", "hit_twice", "obstructing_field", "retired", "timed_out"],
      blockedReason: "Wide delivery: Bowled & Caught do not apply.",
    };
  }
  return {
    allowed: TCL_WICKET_TYPES.map((w) => w.id),
    blockedReason: null,
  };
}

export interface EvaluatedDeliveryOutcome {
  runsBat: number;
  runsExtras: number;
  extraType: ExtraType | null;
  specialRule: TclSpecialRule | null;
  noBallReason: TclNoBallReason | null;
  isLegalDelivery: boolean;
  runsForStrikeRotation: number;
  overFinished: boolean;
  strikeRotates: boolean;
  nextIsFreeHit: boolean;
}

export function doesNoBallTriggerFreeHit(
  config: TclRuleConfig,
  reason?: TclNoBallReason | string | null
): boolean {
  if (!config.free_hit_enabled) return false;
  const list = config.confirmed_admin_rules?.free_hit_no_ball_reasons;
  if (!Array.isArray(list)) return true;
  const eff = (reason || "front_foot") as TclNoBallReason;
  return list.includes(eff);
}

/**
 * Central deterministic TCL delivery calculator (Section 22 Rule Priority).
 */
export function evaluateDeliveryOutcome(params: {
  config: TclRuleConfig;
  runsBat?: number;
  runsExtras?: number;
  extraType?: ExtraType | null;
  specialRule?: TclSpecialRule | null;
  noBallReason?: TclNoBallReason | null;
  isFreeHit?: boolean;
  legalBallsSoFar?: number;
  oversLimit?: number;
}): EvaluatedDeliveryOutcome {
  const { config } = params;
  const ballsPerOver = Math.max(1, config.legal_balls_per_over || 6);
  let extraType: ExtraType | null = params.extraType ?? null;
  let specialRule: TclSpecialRule | null = params.specialRule ?? null;
  let noBallReason: TclNoBallReason | null = params.noBallReason ?? null;
  let runsBat = Math.max(0, params.runsBat ?? 0);
  let runsExtras = Math.max(0, params.runsExtras ?? 0);

  // 1. Identify special TCL No-Ball reasons
  if (specialRule === "no_ball_running_line") {
    extraType = "noball";
    noBallReason = "running_line_violation";
  } else if (specialRule === "no_ball_third_bounce") {
    extraType = "noball";
    noBallReason = "third_bounce";
  } else if (specialRule === "no_ball_outside_pitch") {
    extraType = "noball";
    noBallReason = "outside_pitch_area";
  }

  let isLegalDelivery = true;
  let runsForStrikeRotation = 0;

  // 2 & 3. Compute batter runs, extras & legality according to priority
  if (extraType === "wide") {
    isLegalDelivery = false;
    runsBat = 0;
    runsExtras = Math.max(1, runsExtras);
    runsForStrikeRotation = runsExtras - 1;
  } else if (extraType === "noball") {
    isLegalDelivery = false;
    noBallReason = noBallReason ?? "front_foot";
    runsExtras = Math.max(1, runsExtras);
    if (specialRule === "behind_curtain_bat") {
      runsBat = Math.max(1, config.behind_curtain_bat_runs);
      runsForStrikeRotation = config.behind_curtain_bat_rotate_strike
        ? runsBat + (runsExtras - 1)
        : 0;
    } else {
      runsForStrikeRotation = runsBat + (runsExtras - 1);
    }
  } else if (specialRule === "behind_curtain_bat") {
    extraType = null;
    isLegalDelivery = true;
    runsBat = Math.max(1, config.behind_curtain_bat_runs);
    runsExtras = 0;
    runsForStrikeRotation = config.behind_curtain_bat_rotate_strike ? runsBat : 0;
  } else if (specialRule === "behind_curtain_bye") {
    extraType = "bye";
    isLegalDelivery = true;
    runsBat = 0;
    runsExtras = Math.max(1, runsExtras);
    runsForStrikeRotation = runsExtras;
  } else if (extraType === "bye" || extraType === "legbye") {
    isLegalDelivery = true;
    runsBat = 0;
    runsExtras = Math.max(1, runsExtras);
    runsForStrikeRotation = runsExtras;
  } else if (extraType === "penalty") {
    specialRule = specialRule ?? "penalty_runs";
    isLegalDelivery = false;
    runsBat = 0;
    runsExtras = Math.max(1, runsExtras);
    runsForStrikeRotation = 0;
  } else if (specialRule === "dead_ball") {
    extraType = null;
    isLegalDelivery = false;
    runsBat = 0;
    runsExtras = 0;
    runsForStrikeRotation = 0;
  } else {
    extraType = null;
    isLegalDelivery = true;
    runsExtras = 0;
    runsForStrikeRotation = runsBat;
  }

  const legalBefore = params.legalBallsSoFar ?? 0;
  const newLegal = isLegalDelivery ? legalBefore + 1 : legalBefore;
  const overFinished = isLegalDelivery && newLegal % ballsPerOver === 0;

  let strikeRotates = runsForStrikeRotation % 2 === 1;
  if (overFinished) strikeRotates = !strikeRotates;

  let nextIsFreeHit = false;
  if (
    params.isFreeHit &&
    (extraType === "wide" || extraType === "noball" || specialRule === "dead_ball")
  ) {
    nextIsFreeHit = true;
  } else if (extraType === "noball" && doesNoBallTriggerFreeHit(config, noBallReason)) {
    nextIsFreeHit = true;
  }

  return {
    runsBat,
    runsExtras,
    extraType,
    specialRule,
    noBallReason,
    isLegalDelivery,
    runsForStrikeRotation,
    overFinished,
    strikeRotates,
    nextIsFreeHit,
  };
}

export interface BowlerQuotaStatus {
  matchLegalBalls: number;
  maxBallsAllowed: number;
  oversText: string;
  atMaxQuota: boolean;
  isConsecutiveOver: boolean;
  blockedReason: string | null;
}

export function getBowlerMatchQuota(
  bowlerId: string,
  matchBalls: BallEvent[],
  activeInnings: MatchInnings | undefined,
  config: TclRuleConfig
): BowlerQuotaStatus {
  const ballsPerOver = Math.max(1, config.legal_balls_per_over || 6);
  const maxBallsAllowed = Math.max(1, config.max_overs_per_bowler_per_match || 2) * ballsPerOver;

  const matchLegalBalls = matchBalls.filter(
    (b) => b.bowler_id === bowlerId && b.is_legal_delivery
  ).length;

  const atMaxQuota = matchLegalBalls >= maxBallsAllowed;
  const isStartOfNewOver =
    Boolean(activeInnings) &&
    (activeInnings?.legal_balls ?? 0) > 0 &&
    (activeInnings?.legal_balls ?? 0) % ballsPerOver === 0;
  const isConsecutiveOver = Boolean(
    isStartOfNewOver && activeInnings?.last_bowler_id === bowlerId
  );

  const oversText = `${Math.floor(matchLegalBalls / ballsPerOver)}.${matchLegalBalls % ballsPerOver}/${config.max_overs_per_bowler_per_match}.0`;

  const blockedReason = atMaxQuota
    ? `Max ${config.max_overs_per_bowler_per_match} ov bowled`
    : isConsecutiveOver
      ? "Bowled previous over"
      : null;

  return {
    matchLegalBalls,
    maxBallsAllowed,
    oversText,
    atMaxQuota,
    isConsecutiveOver,
    blockedReason,
  };
}
