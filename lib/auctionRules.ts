import type { AuctionSettings, AuctionState, Player, RoundConfig, RoundRoleFilter, Team } from "@/types";

export interface RoundRuleMeta {
  round: 1 | 2 | 3 | 4 | 5;
  shortTitle: string;
  title: string;
  countLabel: string;
  rule: string;
  maxPerTeam?: number;
  roleFilter?: RoundRoleFilter;
}

export const DEFAULT_ROUND_CONFIGS: RoundConfig[] = [
  {
    round: 1,
    title: "Round 1 — Batters (Phase 1)",
    short_title: "R1 • Batters (P1)",
    role: "Batsman",
    player_count: 16,
    max_per_team: 0,
  },
  {
    round: 2,
    title: "Round 2 — All-rounders",
    short_title: "R2 • All-rounders",
    role: "All-rounder",
    player_count: 16,
    max_per_team: 2,
  },
  {
    round: 3,
    title: "Round 3 — Batters (Phase 2)",
    short_title: "R3 • Batters (P2)",
    role: "Batsman",
    player_count: 22,
    max_per_team: 0,
  },
  {
    round: 4,
    title: "Round 4 — Bowlers",
    short_title: "R4 • Bowlers",
    role: "Bowler",
    player_count: 10,
    max_per_team: 1,
  },
];

export function getEffectiveRoundConfigs(settings?: AuctionSettings | null): RoundConfig[] {
  const incoming = Array.isArray(settings?.round_configs) ? settings.round_configs : [];
  return DEFAULT_ROUND_CONFIGS.map((def) => {
    const found = incoming.find((item) => item.round === def.round);
    if (!found) return { ...def };
    return {
      round: def.round,
      title: found.title?.trim() || def.title,
      short_title: found.short_title?.trim() || def.short_title,
      role: found.role || def.role,
      player_count:
        typeof found.player_count === "number" && found.player_count >= 0
          ? found.player_count
          : def.player_count,
      max_per_team:
        typeof found.max_per_team === "number" && found.max_per_team >= 0
          ? found.max_per_team
          : def.max_per_team,
    };
  });
}

function buildRoundRuleText(cfg: RoundConfig): string {
  const roleLabel =
    cfg.role === "Any"
      ? "All Roles"
      : cfg.role === "Batsman"
        ? "Batters"
        : `${cfg.role}s`;
  const countPart =
    cfg.player_count > 0 ? `${cfg.player_count} ${roleLabel}` : `All ${roleLabel}`;
  const limitPart =
    cfg.max_per_team > 0
      ? `Max ${cfg.max_per_team} ${cfg.role === "Any" ? "player(s)" : `${cfg.role}${cfg.max_per_team > 1 ? "s" : ""}`} per team in this round; teams reaching the cap lock for Round ${cfg.round}.`
      : "Open bidding for all teams (subject to budget & squad limits).";
  return `${countPart}. ${limitPart} Unsold players move to Round 5.`;
}

export function getRoundMetas(settings?: AuctionSettings | null): RoundRuleMeta[] {
  const configs = getEffectiveRoundConfigs(settings);
  const minSquad = Math.max(8, settings?.min_players_per_team ?? 8);
  const rounds1To4: RoundRuleMeta[] = configs.map((cfg) => {
    const rolePlural =
      cfg.role === "Any"
        ? "Players"
        : cfg.role === "Batsman"
          ? "Batters"
          : `${cfg.role}s`;
    return {
      round: cfg.round,
      shortTitle: cfg.short_title,
      title: cfg.title,
      countLabel: cfg.player_count > 0 ? `${cfg.player_count} ${rolePlural}` : `All ${rolePlural}`,
      rule: buildRoundRuleText(cfg),
      maxPerTeam: cfg.max_per_team,
      roleFilter: cfg.role,
    };
  });

  return [
    ...rounds1To4,
    {
      round: 5,
      shortTitle: "R5 • Unsold",
      title: "Round 5 — Unsold Round (Final)",
      countLabel: "All Unsold",
      rule: `Open to all teams (budget & squad limits apply). Repeats with no cycle limit until all players are sold and every team has ${minSquad}+ players.`,
    },
  ];
}

export const TCL_ROUNDS: RoundRuleMeta[] = getRoundMetas(null);

export interface ActiveRoundInfo {
  roundNumber: number;
  displayRound: 1 | 2 | 3 | 4 | 5;
  cycle: number;
  isUnsoldRound: boolean;
  title: string;
  shortTitle: string;
  rule: string;
  maxPerTeam: number;
  roleFilter: RoundRoleFilter;
}

export function getActiveRoundInfo(
  auctionState: AuctionState | null,
  settings?: AuctionSettings | null
): ActiveRoundInfo {
  const metas = getRoundMetas(settings);
  const isUnsoldRound =
    Boolean(auctionState?.unsold_round_active) || (auctionState?.current_round ?? 1) >= 5;
  const rawRound = auctionState?.current_round ?? 1;

  if (isUnsoldRound) {
    const cycle = Math.max(1, rawRound - 4);
    const meta = metas[4];
    return {
      roundNumber: rawRound,
      displayRound: 5,
      cycle,
      isUnsoldRound: true,
      title: cycle > 1 ? `${meta.title} — Cycle ${cycle}` : meta.title,
      shortTitle: cycle > 1 ? `R5 • Unsold (C${cycle})` : meta.shortTitle,
      rule: meta.rule,
      maxPerTeam: 0,
      roleFilter: "Any",
    };
  }

  const clamped = Math.min(4, Math.max(1, rawRound)) as 1 | 2 | 3 | 4;
  const meta = metas[clamped - 1];
  return {
    roundNumber: clamped,
    displayRound: clamped,
    cycle: 1,
    isUnsoldRound: false,
    title: meta.title,
    shortTitle: meta.shortTitle,
    rule: meta.rule,
    maxPerTeam: meta.maxPerTeam ?? 0,
    roleFilter: meta.roleFilter ?? "Any",
  };
}

/**
 * Returns unsold players waiting in the active round/cycle queue, ordered by queue_order.
 */
export function getRoundRemainingPlayers(
  players: Player[],
  auctionState: AuctionState | null
): Player[] {
  const info = getActiveRoundInfo(auctionState);

  return players
    .filter((p) => {
      if (p.status !== "unsold" || Boolean(p.main_auction_done)) return false;
      if (info.isUnsoldRound) return true;
      return (p.auction_round ?? 1) === info.displayRound;
    })
    .sort(
      (a, b) =>
        (a.queue_order ?? Number.MAX_SAFE_INTEGER) -
        (b.queue_order ?? Number.MAX_SAFE_INTEGER)
    );
}

/**
 * Checks whether a team is restricted from bidding due to the active round's max_per_team rule.
 * Lifted automatically in Round 5 Unsold Round.
 */
export function getTeamRoundRestriction(
  teamId: string | undefined,
  currentPlayerRole: Player["role"] | undefined,
  allPlayers: Player[],
  auctionState: AuctionState | null,
  settings?: AuctionSettings | null
): { blocked: boolean; reason: string | null; count: number; limit: number | null; label: string | null } {
  const info = getActiveRoundInfo(auctionState, settings);
  if (!teamId || info.isUnsoldRound || info.maxPerTeam <= 0) {
    return { blocked: false, reason: null, count: 0, limit: null, label: null };
  }

  const limit = info.maxPerTeam;
  const roleFilter = info.roleFilter;

  if (roleFilter === "Any") {
    const count = allPlayers.filter(
      (p) =>
        p.sold_to === teamId &&
        p.status === "sold" &&
        p.auction_round === info.displayRound
    ).length;
    const blocked = count >= limit;
    return {
      blocked,
      reason: blocked ? `Round ${info.displayRound} limit reached (${count}/${limit} bought)` : null,
      count,
      limit,
      label: `R${info.displayRound} Buys: ${count}/${limit}`,
    };
  }

  const count = allPlayers.filter(
    (p) => p.sold_to === teamId && p.status === "sold" && p.role === roleFilter
  ).length;
  const blocked = count >= limit && currentPlayerRole === roleFilter;
  const rolePlural = roleFilter === "Batsman" ? "Batters" : `${roleFilter}s`;
  return {
    blocked,
    reason: blocked
      ? `Round ${info.displayRound} limit reached (${count}/${limit} ${rolePlural} bought)`
      : null,
    count,
    limit,
    label: `${rolePlural}: ${count}/${limit}`,
  };
}

/**
 * Validates whether the auction is allowed to be marked complete:
 * - All players must be sold (0 unsold / on_auction)
 * - Every team must have at least max(8, min_players_per_team) players
 */
export function checkAuctionCompletionReady(
  players: Player[],
  teams: Team[],
  minPlayersPerTeam?: number
): {
  ready: boolean;
  unsoldCount: number;
  underfilledTeams: Team[];
  minSquad: number;
  message: string | null;
} {
  const minSquad = Math.max(8, minPlayersPerTeam ?? 8);
  const unsoldCount = players.filter((p) => p.status !== "sold").length;
  const underfilledTeams = teams.filter(
    (team) =>
      players.filter((p) => p.sold_to === team.id && p.status === "sold").length < minSquad
  );

  if (unsoldCount > 0 && underfilledTeams.length > 0) {
    return {
      ready: false,
      unsoldCount,
      underfilledTeams,
      minSquad,
      message: `${unsoldCount} player(s) still unsold and ${underfilledTeams.length} team(s) have fewer than ${minSquad} players.`,
    };
  }
  if (unsoldCount > 0) {
    return {
      ready: false,
      unsoldCount,
      underfilledTeams,
      minSquad,
      message: `${unsoldCount} player(s) are still unsold. Unsold Round must continue until all players are sold.`,
    };
  }
  if (underfilledTeams.length > 0) {
    return {
      ready: false,
      unsoldCount,
      underfilledTeams,
      minSquad,
      message: `${underfilledTeams.length} team(s) still have fewer than ${minSquad} players.`,
    };
  }

  return {
    ready: true,
    unsoldCount: 0,
    underfilledTeams: [],
    minSquad,
    message: null,
  };
}
