import type { AuctionState, Player, Team } from "@/types";

export interface RoundRuleMeta {
  round: 1 | 2 | 3 | 4 | 5;
  shortTitle: string;
  title: string;
  countLabel: string;
  rule: string;
}

export const TCL_ROUNDS: RoundRuleMeta[] = [
  {
    round: 1,
    shortTitle: "R1 • Batters (P1)",
    title: "Round 1 — Batters (Phase 1)",
    countLabel: "16 Batters",
    rule: "First 16 batters. Open bidding for all teams (no category cap). Unsold players move to Round 5.",
  },
  {
    round: 2,
    shortTitle: "R2 • All-rounders",
    title: "Round 2 — All-rounders",
    countLabel: "16 All-rounders",
    rule: "Max 2 All-rounders per team in this round. Teams reaching 2 are locked for the rest of Round 2.",
  },
  {
    round: 3,
    shortTitle: "R3 • Batters (P2)",
    title: "Round 3 — Batters (Phase 2)",
    countLabel: "22 Batters",
    rule: "Remaining 22 batters. Open bidding for all teams (subject to budget & squad limits). Unsold move to Round 5.",
  },
  {
    round: 4,
    shortTitle: "R4 • Bowlers",
    title: "Round 4 — Bowlers",
    countLabel: "10 Bowlers",
    rule: "Max 1 Bowler per team in this round. Teams buying 1 are locked for the rest of Round 4.",
  },
  {
    round: 5,
    shortTitle: "R5 • Unsold",
    title: "Round 5 — Unsold Round (Final)",
    countLabel: "All Unsold",
    rule: "Open to all teams (budget & squad limits apply). Repeats with no cycle limit until all 64 players are sold and all 8 teams have 8+ players.",
  },
];

export interface ActiveRoundInfo {
  roundNumber: number;
  displayRound: 1 | 2 | 3 | 4 | 5;
  cycle: number;
  isUnsoldRound: boolean;
  title: string;
  shortTitle: string;
  rule: string;
}

export function getActiveRoundInfo(auctionState: AuctionState | null): ActiveRoundInfo {
  const isUnsoldRound = Boolean(auctionState?.unsold_round_active) || (auctionState?.current_round ?? 1) >= 5;
  const rawRound = auctionState?.current_round ?? 1;

  if (isUnsoldRound) {
    const cycle = Math.max(1, rawRound - 4);
    const meta = TCL_ROUNDS[4];
    return {
      roundNumber: rawRound,
      displayRound: 5,
      cycle,
      isUnsoldRound: true,
      title: cycle > 1 ? `${meta.title} — Cycle ${cycle}` : meta.title,
      shortTitle: cycle > 1 ? `R5 • Unsold (C${cycle})` : meta.shortTitle,
      rule: meta.rule,
    };
  }

  const clamped = Math.min(4, Math.max(1, rawRound)) as 1 | 2 | 3 | 4;
  const meta = TCL_ROUNDS[clamped - 1];
  return {
    roundNumber: clamped,
    displayRound: clamped,
    cycle: 1,
    isUnsoldRound: false,
    title: meta.title,
    shortTitle: meta.shortTitle,
    rule: meta.rule,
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
 * Checks whether a team is restricted from bidding due to Round 2 (max 2 All-rounders)
 * or Round 4 (max 1 Bowler) rules. Lifted in Round 5 Unsold Round.
 */
export function getTeamRoundRestriction(
  teamId: string | undefined,
  currentPlayerRole: Player["role"] | undefined,
  allPlayers: Player[],
  auctionState: AuctionState | null
): { blocked: boolean; reason: string | null; count: number; limit: number | null; label: string | null } {
  const info = getActiveRoundInfo(auctionState);
  if (!teamId || info.isUnsoldRound) {
    return { blocked: false, reason: null, count: 0, limit: null, label: null };
  }

  if (info.displayRound === 2) {
    const count = allPlayers.filter(
      (p) => p.sold_to === teamId && p.status === "sold" && p.role === "All-rounder"
    ).length;
    const blocked = count >= 2 && currentPlayerRole === "All-rounder";
    return {
      blocked,
      reason: blocked ? "Round 2 limit reached (2/2 All-rounders bought)" : null,
      count,
      limit: 2,
      label: `All-rounders: ${count}/2`,
    };
  }

  if (info.displayRound === 4) {
    const count = allPlayers.filter(
      (p) => p.sold_to === teamId && p.status === "sold" && p.role === "Bowler"
    ).length;
    const blocked = count >= 1 && currentPlayerRole === "Bowler";
    return {
      blocked,
      reason: blocked ? "Round 4 limit reached (1/1 Bowler bought)" : null,
      count,
      limit: 1,
      label: `Bowlers: ${count}/1`,
    };
  }

  return { blocked: false, reason: null, count: 0, limit: null, label: null };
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
