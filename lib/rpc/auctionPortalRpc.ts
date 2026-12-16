import crypto from "crypto";
import bcrypt from "bcryptjs";
import {
  addHoursIso,
  addSecondsIso,
  deleteRow,
  insertBroadcastSession,
  isValidAdminSession,
  nowIso,
  patchRow,
  randomTokenHex,
  readCollection,
  readRow,
  readSingleton,
  resolvePortalSession,
  sha256Hex,
  writeRow,
} from "@/lib/rpc/rtdbStore";

type RpcArgs = Record<string, unknown>;

function strOrNull(val: unknown): string | null {
  if (typeof val !== "string") return null;
  const trimmed = val.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function shuffleInPlace<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

// =========================================================================
// Auction RPCs
// =========================================================================

export async function getTeamMaxBid(args: RpcArgs) {
  const teamId = strOrNull(args.p_team_id);
  const [settings, team, players] = await Promise.all([
    readSingleton<Record<string, unknown>>("auction_settings"),
    teamId ? readRow<Record<string, unknown>>("teams", teamId) : Promise.resolve(null),
    readCollection<Record<string, unknown>>("players"),
  ]);
  if (!settings || !team) return 0;
  const squadCount = players.filter((p) => p.sold_to === teamId).length;
  const minPlayers = Number(settings.min_players_per_team ?? 8);
  const basePrice = Number(settings.default_base_price ?? 100);
  const remainingMandatory = Math.max(0, minPlayers - squadCount - 1);
  return Number(team.budget_remaining ?? 0) - remainingMandatory * basePrice;
}

export async function placeBid(args: RpcArgs) {
  const playerId = strOrNull(args.p_player_id);
  const teamId = strOrNull(args.p_team_id);
  const amount = Math.trunc(Number(args.p_amount ?? 0));
  if (!playerId || !teamId) return { error: "Player and team are required" };

  const [current, settings, team, player, players] = await Promise.all([
    readSingleton<Record<string, unknown>>("auction_state"),
    readSingleton<Record<string, unknown>>("auction_settings"),
    readRow<Record<string, unknown>>("teams", teamId),
    readRow<Record<string, unknown>>("players", playerId),
    readCollection<Record<string, unknown>>("players"),
  ]);

  if (!current || !settings || !team || !player) {
    return { error: "Auction state, team, or player not found" };
  }

  const squadCount = players.filter((p) => p.sold_to === teamId && p.status === "sold").length;
  const minPlayers = Number(settings.min_players_per_team ?? 8);
  const defaultBase = Number(settings.default_base_price ?? 100);
  const remainingMandatory = Math.max(0, minPlayers - squadCount - 1);
  const maxBid = Number(team.budget_remaining ?? 0) - remainingMandatory * defaultBase;

  if (current.status !== "live") return { error: "Auction is not live" };
  if (!current.current_player_id || current.current_player_id !== playerId) {
    return { error: "This player is not currently on auction" };
  }

  const currentRound = Number(current.current_round ?? 1);
  if (!current.unsold_round_active) {
    const configs = Array.isArray(settings.round_configs)
      ? (settings.round_configs as Record<string, unknown>[])
      : [];
    const roundCfg = configs.find((c) => Number(c.round) === currentRound);
    const roundRole = roundCfg
      ? String(roundCfg.role ?? "Any")
      : currentRound === 2
        ? "Bowler"
        : currentRound === 4
          ? "All-rounder"
          : "Any";
    const maxPerTeam = roundCfg
      ? Number(roundCfg.max_per_team ?? 0)
      : currentRound === 2
        ? 1
        : currentRound === 4
          ? 2
          : 0;

    if (maxPerTeam > 0) {
      if (roundRole === "Any") {
        const roleCount = players.filter(
          (p) => p.sold_to === teamId && p.status === "sold" && Number(p.auction_round) === currentRound
        ).length;
        if (roleCount >= maxPerTeam) {
          return {
            error: `Round ${currentRound} limit reached: max ${maxPerTeam} player(s) per team in this round`,
          };
        }
      } else if (player.role === roundRole) {
        const roleCount = players.filter(
          (p) => p.sold_to === teamId && p.status === "sold" && p.role === roundRole
        ).length;
        if (roleCount >= maxPerTeam) {
          return {
            error: `Round ${currentRound} limit reached: max ${maxPerTeam} ${roundRole}(s) per team in this round`,
          };
        }
      }
    }
  }

  if (current.current_highest_team_id && current.last_updated) {
    const msSince = Date.now() - Date.parse(String(current.last_updated));
    if (Number.isFinite(msSince) && msSince < 2000) {
      return { error: "Please wait 2 seconds after the previous bid" };
    }
  }

  const curHighest = Number(current.current_highest_bid ?? 0);
  if (!current.current_highest_team_id) {
    if (amount < curHighest) {
      return { error: `Bid must be at least ${curHighest}` };
    }
  } else {
    const t2 = Number(settings.bid_increment_threshold_2 ?? 0);
    const t1 = Number(settings.bid_increment_threshold ?? 0);
    const baseInc = Number(settings.bid_increment ?? 100);
    const hi1 = Number(settings.high_bid_increment ?? baseInc);
    const hi2 = Number(settings.high_bid_increment_2 ?? hi1);
    const inc = t2 > 0 && curHighest >= t2 ? hi2 : t1 > 0 && curHighest >= t1 ? hi1 : baseInc;
    if (amount < curHighest + inc) {
      return { error: `Bid must be at least ${curHighest + inc}` };
    }
  }

  if (squadCount >= Number(settings.max_players_per_team ?? 15)) {
    return { error: "Squad is full" };
  }
  if (amount > maxBid) {
    return {
      error: `Exceeds max bid. Reserve budget for ${remainingMandatory} more mandatory slots.`,
      max_bid: maxBid,
    };
  }
  if (amount > Number(team.budget_remaining ?? 0)) {
    return { error: "Insufficient budget" };
  }

  const bidId = crypto.randomUUID();
  const ts = nowIso();
  await Promise.all([
    writeRow("bids", bidId, {
      id: bidId,
      player_id: playerId,
      team_id: teamId,
      amount,
      created_at: ts,
    }),
    patchRow("auction_state", "1", {
      current_highest_bid: amount,
      current_highest_team_id: teamId,
      timer_expires_at: settings.timer_enabled
        ? addSecondsIso(Number(settings.timer_duration_seconds ?? 30))
        : null,
      last_updated: ts,
    }),
  ]);

  return { success: true, max_bid: maxBid };
}

export async function advanceAuctionRound() {
  const [current, players] = await Promise.all([
    readSingleton<Record<string, unknown>>("auction_state"),
    readCollection<Record<string, unknown>>("players"),
  ]);
  if (!current) return { error: "Auction state not found" };
  if (current.current_player_id) return { error: "Close the current player on the block first" };
  if (current.unsold_round_active) return { error: "Already in the Unsold Round" };
  const curRound = Number(current.current_round ?? 1);
  if (curRound >= 4) {
    return { error: "Rounds 1–4 are finished. Start Round 5 (Unsold Round)." };
  }
  const remaining = players.filter(
    (p) => p.status === "unsold" && !p.main_auction_done && Number(p.auction_round) === curRound
  ).length;
  if (remaining > 0) {
    return { error: `Finish all ${remaining} remaining player(s) in Round ${curRound} first.` };
  }
  const nextRound = curRound + 1;
  await patchRow("auction_state", "1", {
    current_round: nextRound,
    last_updated: nowIso(),
  });
  return { success: true, round: nextRound };
}

export async function startUnsoldRound() {
  const [current, players] = await Promise.all([
    readSingleton<Record<string, unknown>>("auction_state"),
    readCollection<Record<string, unknown>>("players"),
  ]);
  if (!current) return { error: "Auction state not found" };
  if (current.current_player_id) return { error: "Close current player first" };
  const curRound = Number(current.current_round ?? 1);

  if (!current.unsold_round_active) {
    if (curRound < 4) {
      return { error: "Complete Rounds 1–4 before starting Round 5 (Unsold Round)." };
    }
    const cycleRem = players.filter(
      (p) => p.status === "unsold" && !p.main_auction_done && Number(p.auction_round ?? 1) <= 4
    ).length;
    if (cycleRem > 0) {
      return { error: `Finish all ${cycleRem} remaining Round 4 player(s) before starting Round 5.` };
    }
  } else {
    const cycleRem = players.filter(
      (p) => p.status === "unsold" && !p.main_auction_done
    ).length;
    if (cycleRem > 0) {
      return {
        error: `Finish the remaining ${cycleRem} player(s) in the current Unsold Round cycle first.`,
      };
    }
  }

  const unsold = players.filter((p) => p.status === "unsold");
  if (unsold.length === 0) return { error: "No unsold players remaining" };

  const newRound = !current.unsold_round_active ? 5 : curRound + 1;
  const shuffled = shuffleInPlace(unsold);

  await Promise.all([
    ...shuffled.map((p, idx) =>
      patchRow("players", String(p.id), { queue_order: idx + 1, main_auction_done: false })
    ),
    patchRow("auction_state", "1", {
      current_round: newRound,
      unsold_round_active: true,
      last_updated: nowIso(),
    }),
  ]);

  return {
    success: true,
    round: newRound,
    cycle: newRound - 4,
    players_queued: unsold.length,
  };
}

export async function completeAuction() {
  const [current, settings, players, teams] = await Promise.all([
    readSingleton<Record<string, unknown>>("auction_state"),
    readSingleton<Record<string, unknown>>("auction_settings"),
    readCollection<Record<string, unknown>>("players"),
    readCollection<Record<string, unknown>>("teams"),
  ]);
  if (!current) return { error: "Auction state not found" };
  if (current.current_player_id) return { error: "Close the current player on the block first" };

  const unsoldCount = players.filter((p) => p.status !== "sold").length;
  if (unsoldCount > 0) {
    return { error: `Cannot complete auction: ${unsoldCount} player(s) are still unsold.` };
  }

  const minSquad = Math.max(8, Number(settings?.min_players_per_team ?? 8));
  const underfilled = teams.filter(
    (t) => players.filter((p) => p.sold_to === t.id && p.status === "sold").length < minSquad
  ).length;
  if (underfilled > 0) {
    return {
      error: `Cannot complete auction: ${underfilled} team(s) have fewer than ${minSquad} players.`,
    };
  }

  await patchRow("auction_state", "1", { status: "completed", last_updated: nowIso() });
  return { success: true };
}

export async function randomizeTclQueue() {
  const [state, settings, players] = await Promise.all([
    readSingleton<Record<string, unknown>>("auction_state"),
    readSingleton<Record<string, unknown>>("auction_settings"),
    readCollection<Record<string, unknown>>("players"),
  ]);
  if (!state) return { error: "Auction state not found" };

  if (state.unsold_round_active) {
    const pool = shuffleInPlace(
      players.filter((p) => p.status === "unsold" && !p.main_auction_done)
    );
    await Promise.all(
      pool.map((p, idx) => patchRow("players", String(p.id), { queue_order: idx + 1 }))
    );
    return { success: true, shuffled: pool.length, mode: "unsold_round" };
  }

  const curRound = Number(state.current_round ?? 1);
  if (state.status === "setup" && curRound === 1) {
    const configs = Array.isArray(settings?.round_configs)
      ? (settings.round_configs as Record<string, unknown>[])
      : [
          { round: 1, role: "Batsman", player_count: 21 },
          { round: 2, role: "Bowler", player_count: 0 },
          { round: 3, role: "Batsman", player_count: 16 },
          { round: 4, role: "All-rounder", player_count: 0 },
        ];

    const assigned = new Set<string>();
    let seq = 0;
    const updates: Promise<void>[] = [];

    for (let r = 1; r <= 4; r++) {
      const cfg = configs.find((c) => Number(c.round) === r);
      const role = String(cfg?.role ?? "Any");
      const limit = Number(cfg?.player_count ?? 0);
      const candidates = shuffleInPlace(
        players.filter(
          (p) =>
            p.status === "unsold" &&
            !assigned.has(String(p.id)) &&
            (role === "Any" || p.role === role)
        )
      );
      const picked = limit > 0 ? candidates.slice(0, limit) : candidates;
      for (let i = 0; i < picked.length; i++) {
        const p = picked[i];
        assigned.add(String(p.id));
        seq += 1;
        updates.push(
          patchRow("players", String(p.id), {
            auction_round: r,
            queue_order: seq,
            main_auction_done: false,
          })
        );
      }
    }

    const leftovers = shuffleInPlace(
      players.filter((p) => p.status === "unsold" && !assigned.has(String(p.id)))
    );
    for (const p of leftovers) {
      seq += 1;
      updates.push(
        patchRow("players", String(p.id), {
          auction_round: p.auction_round ?? 4,
          queue_order: seq,
          main_auction_done: false,
        })
      );
    }

    await Promise.all(updates);
    return { success: true, shuffled: seq, mode: "tcl_4_rounds" };
  }

  const roundPool = players.filter(
    (p) => p.status === "unsold" && !p.main_auction_done && Number(p.auction_round) === curRound
  );
  const minOrder = roundPool.reduce(
    (min, p) =>
      p.queue_order !== null && p.queue_order !== undefined
        ? Math.min(min, Number(p.queue_order))
        : min,
    Infinity
  );
  const offset = Number.isFinite(minOrder) ? minOrder - 1 : 0;
  const shuffled = shuffleInPlace(roundPool);
  await Promise.all(
    shuffled.map((p, idx) => patchRow("players", String(p.id), { queue_order: offset + idx + 1 }))
  );
  return { success: true, shuffled: shuffled.length, mode: "current_round" };
}

export async function releasePlayerFromTeam(args: RpcArgs) {
  const playerId = strOrNull(args.p_player_id);
  const teamId = strOrNull(args.p_team_id);
  if (!playerId || !teamId) return { error: "Player and team are required" };

  const [player, team] = await Promise.all([
    readRow<Record<string, unknown>>("players", playerId),
    readRow<Record<string, unknown>>("teams", teamId),
  ]);
  if (!player) return { error: "Player not found" };
  if (player.sold_to !== teamId) return { error: "Player does not belong to this team" };
  const soldPrice = Number(player.sold_price ?? 0);
  if (soldPrice <= 0) return { error: "Invalid player purchase price" };
  if (!team) return { error: "Team not found" };

  const refund = Math.floor(soldPrice * 0.7);
  const txId = crypto.randomUUID();
  await Promise.all([
    patchRow("teams", teamId, {
      budget_remaining: Number(team.budget_remaining ?? 0) + refund,
    }),
    patchRow("players", playerId, {
      status: "unsold",
      sold_to: null,
      sold_price: null,
    }),
    writeRow("admin_transactions", txId, {
      id: txId,
      action_type: "player_release",
      team_id: teamId,
      player_id: playerId,
      original_amount: soldPrice,
      amount_changed: refund,
      description: "Player released. 70% purchase-price refund; 30% forfeited.",
      performed_by: "Admin",
      created_at: nowIso(),
    }),
  ]);
  return {
    success: true,
    player_name: player.name,
    original_price: soldPrice,
    refund,
    forfeited: soldPrice - refund,
  };
}

export async function adminAddPlayerToTeam(args: RpcArgs) {
  const teamId = strOrNull(args.p_team_id);
  const playerId = strOrNull(args.p_player_id);
  const price = Math.trunc(Number(args.p_price ?? 0));
  if (price < 0) return { error: "Assigned price cannot be negative" };
  if (!teamId || !playerId) return { error: "Team and player are required" };

  const [team, player, settings, players] = await Promise.all([
    readRow<Record<string, unknown>>("teams", teamId),
    readRow<Record<string, unknown>>("players", playerId),
    readSingleton<Record<string, unknown>>("auction_settings"),
    readCollection<Record<string, unknown>>("players"),
  ]);
  if (!team) return { error: "Team not found" };
  if (!player) return { error: "Player not found" };
  if (player.status !== "unsold" || player.sold_to) {
    return { error: "Player is not available for assignment" };
  }
  const squadCount = players.filter((p) => p.sold_to === teamId).length;
  if (squadCount >= Number(settings?.max_players_per_team ?? 15)) {
    return { error: "Team has reached maximum squad size" };
  }
  const curBudget = Number(team.budget_remaining ?? 0);
  if (price > curBudget) return { error: "Insufficient team funds" };

  const newBudget = curBudget - price;
  const logId = crypto.randomUUID();
  await Promise.all([
    patchRow("teams", teamId, { budget_remaining: newBudget }),
    patchRow("players", playerId, { status: "sold", sold_to: teamId, sold_price: price }),
    writeRow("team_management_logs", logId, {
      id: logId,
      action: "player_added_manually",
      team_id: teamId,
      player_id: playerId,
      player_name: player.name,
      team_name: team.name,
      original_price: price,
      refund_amount: null,
      adjustment_amount: -price,
      details: { assigned_price: price, admin_action: "Player manually assigned to team" },
      created_at: nowIso(),
    }),
  ]);
  return {
    success: true,
    player: player.name,
    team: team.name,
    assigned_price: price,
    new_budget: newBudget,
  };
}

export async function adminAdjustTeamFunds(args: RpcArgs) {
  const teamId = strOrNull(args.p_team_id);
  const amount = Math.trunc(Number(args.p_amount ?? 0));
  const reason = strOrNull(args.p_reason);
  if (amount === 0) return { error: "Adjustment amount cannot be zero" };
  if (!reason) return { error: "Please provide a reason for the adjustment" };
  if (!teamId) return { error: "Team not found" };

  const team = await readRow<Record<string, unknown>>("teams", teamId);
  if (!team) return { error: "Team not found" };
  const prevBudget = Number(team.budget_remaining ?? 0);
  const newBudget = prevBudget + amount;
  if (newBudget < 0) return { error: "Adjustment would make team budget negative" };

  const logId = crypto.randomUUID();
  await Promise.all([
    patchRow("teams", teamId, { budget_remaining: newBudget }),
    writeRow("team_management_logs", logId, {
      id: logId,
      action: "funds_adjusted",
      team_id: teamId,
      player_id: null,
      player_name: null,
      team_name: team.name,
      original_price: null,
      refund_amount: null,
      adjustment_amount: amount,
      details: {
        reason,
        previous_budget: prevBudget,
        new_budget: newBudget,
        admin_action: "Manual team fund adjustment",
      },
      created_at: nowIso(),
    }),
  ]);
  return {
    success: true,
    team: team.name,
    previous_budget: prevBudget,
    adjustment: amount,
    new_budget: newBudget,
    reason,
  };
}

export async function adminRemovePlayer(args: RpcArgs) {
  const teamId = strOrNull(args.p_team_id);
  const playerId = strOrNull(args.p_player_id);
  if (!teamId || !playerId) return { error: "Team and player are required" };

  const [team, player, players] = await Promise.all([
    readRow<Record<string, unknown>>("teams", teamId),
    readRow<Record<string, unknown>>("players", playerId),
    readCollection<Record<string, unknown>>("players"),
  ]);
  if (!team) return { error: "Team not found" };
  if (!player) return { error: "Player not found" };
  if (player.sold_to !== teamId || player.status !== "sold") {
    return { error: "Player does not belong to this team" };
  }
  const soldPrice = Number(player.sold_price ?? 0);
  if (soldPrice <= 0) return { error: "Invalid player purchase price" };

  const refund = Math.floor(soldPrice * 0.7);
  const nextOrder =
    players.reduce((m, p) => Math.max(m, Number(p.queue_order ?? 0)), 0) + 1;
  const newBudget = Number(team.budget_remaining ?? 0) + refund;
  const logId = crypto.randomUUID();

  await Promise.all([
    patchRow("teams", teamId, { budget_remaining: newBudget }),
    patchRow("players", playerId, {
      status: "unsold",
      sold_to: null,
      sold_price: null,
      queue_order: nextOrder,
    }),
    writeRow("team_management_logs", logId, {
      id: logId,
      action: "player_removed",
      team_id: teamId,
      player_id: playerId,
      player_name: player.name,
      team_name: team.name,
      original_price: soldPrice,
      refund_amount: refund,
      adjustment_amount: null,
      details: {
        refund_percentage: 70,
        forfeited_amount: soldPrice - refund,
        admin_action: "Player removed from team",
      },
      created_at: nowIso(),
    }),
  ]);

  return {
    success: true,
    player: player.name,
    team: team.name,
    original_price: soldPrice,
    refund,
    new_budget: newBudget,
  };
}

// =========================================================================
// Portal & Scouting RPCs
// =========================================================================

async function verifyTeamAdminActor(sessionToken: string | null, adminToken: string | null) {
  if (sessionToken) {
    const user = await resolvePortalSession(sessionToken);
    if (user) {
      if (user.role === "super_admin") {
        return { ok: true, actor: user.username, is_super: true };
      }
      if (user.role === "admin" && user.permissions?.team_access) {
        return { ok: true, actor: user.username, is_super: false };
      }
      return { ok: false, error: "Forbidden: insufficient admin permissions" };
    }
  }
  if (adminToken && (await isValidAdminSession(adminToken))) {
    return { ok: true, actor: "admin_passcode", is_super: true };
  }
  return { ok: false, error: "Unauthorized: valid admin session required" };
}

export async function portalLogin(args: RpcArgs) {
  const normUser = (strOrNull(args.p_username) ?? "").toLowerCase();
  const pw = typeof args.p_password === "string" ? args.p_password : "";
  if (!normUser || !pw) {
    return {
      valid: false,
      reason: "invalid_credentials",
      error: "Username and password are required",
    };
  }
  const [users, teams, sec] = await Promise.all([
    readCollection<Record<string, unknown>>("portal_users"),
    readCollection<Record<string, unknown>>("teams"),
    readSingleton<Record<string, unknown>>("broadcast_security"),
  ]);
  const user = users.find((u) => String(u.username ?? "").toLowerCase() === normUser);
  if (!user || !user.password_hash || !bcrypt.compareSync(pw, String(user.password_hash))) {
    return {
      valid: false,
      reason: "invalid_credentials",
      error: "Invalid username or password",
    };
  }
  if (user.is_active === false) {
    return { valid: false, reason: "inactive", error: "This account has been deactivated" };
  }
  if (user.role === "player" && !user.is_authorized) {
    return {
      valid: false,
      reason: "unauthorized",
      error: "Player accounts do not have portal access unless explicitly authorised by an admin",
    };
  }
  if (["team_owner", "captain", "coach", "player"].includes(String(user.role)) && !user.team_id) {
    return {
      valid: false,
      reason: "unassigned",
      error: "No team is assigned to this account",
    };
  }

  const rawToken = randomTokenHex(24);
  const sessId = crypto.randomUUID();
  const ts = nowIso();
  await Promise.all([
    writeRow("portal_sessions", sessId, {
      id: sessId,
      user_id: user.id,
      token_hash: sha256Hex(rawToken),
      expires_at: addHoursIso(24),
      revoked: false,
      created_at: ts,
    }),
    patchRow("portal_users", String(user.id), { last_login_at: ts }),
  ]);

  const perms = (user.permissions as Record<string, boolean>) ?? {};
  let adminToken: string | null = null;
  let broadcastToken: string | null = null;
  let scoringToken: string | null = null;

  if (
    user.role === "super_admin" ||
    (user.role === "admin" && (perms.auction || perms.cameras || perms.team_access))
  ) {
    adminToken = randomTokenHex(24);
    await insertBroadcastSession({
      tokenHash: sha256Hex(adminToken),
      scope: "admin",
      passwordVersion: 1,
      ttlHours: 12,
    });
  }
  if (user.role === "super_admin" || (user.role === "admin" && perms.broadcast)) {
    broadcastToken = randomTokenHex(24);
    await insertBroadcastSession({
      tokenHash: sha256Hex(broadcastToken),
      scope: "broadcast",
      passwordVersion: Number(sec?.password_version ?? 1),
      ttlHours: 12,
    });
  }
  if (user.role === "super_admin" || (user.role === "admin" && perms.scoring)) {
    scoringToken = randomTokenHex(24);
    await insertBroadcastSession({
      tokenHash: sha256Hex(scoringToken),
      scope: user.role === "super_admin" ? "admin" : "scorer",
      passwordVersion: 1,
      ttlHours: 12,
    });
  }

  const team = user.team_id ? teams.find((t) => t.id === user.team_id) : null;
  return {
    valid: true,
    session_token: rawToken,
    user: {
      id: user.id,
      username: user.username,
      displayName: user.display_name,
      role: user.role,
      teamId: user.team_id ?? null,
      teamName: team?.name ?? null,
      permissions: perms,
      isAuthorized: Boolean(user.is_authorized),
    },
    legacy_tokens: { adminToken, broadcastToken, scoringToken },
  };
}

export async function portalLogout(args: RpcArgs) {
  const token = strOrNull(args.p_session_token);
  if (token) {
    const hash = sha256Hex(token);
    const sessions = await readCollection<Record<string, unknown>>("portal_sessions");
    await Promise.all(
      sessions
        .filter((s) => s.token_hash === hash)
        .map((s) => patchRow("portal_sessions", String(s.id), { revoked: true }))
    );
  }
  return { ok: true };
}

export async function portalVerifySession(args: RpcArgs) {
  const user = await resolvePortalSession(strOrNull(args.p_session_token));
  if (!user) return { valid: false };
  return {
    valid: true,
    user: {
      id: user.user_id,
      username: user.username,
      displayName: user.display_name,
      role: user.role,
      teamId: user.team_id,
      teamName: user.team_name,
      permissions: user.permissions,
      isAuthorized: user.is_authorized,
    },
  };
}

export async function adminListPortalUsers(args: RpcArgs) {
  const auth = await verifyTeamAdminActor(
    strOrNull(args.p_session_token),
    strOrNull(args.p_admin_token)
  );
  if (!auth.ok) return { ok: false, error: auth.error };
  const [users, teams] = await Promise.all([
    readCollection<Record<string, unknown>>("portal_users"),
    readCollection<Record<string, unknown>>("teams"),
  ]);
  const teamMap = new Map(teams.map((t) => [String(t.id), t]));
  const rows = [...users]
    .sort((a, b) => String(b.created_at ?? "").localeCompare(String(a.created_at ?? "")))
    .map((u) => {
      const t = u.team_id ? teamMap.get(String(u.team_id)) : undefined;
      return {
        id: u.id,
        username: u.username,
        displayName: u.display_name,
        role: u.role,
        teamId: u.team_id ?? null,
        teamName: t?.name ?? null,
        teamColor: t?.primary_color ?? null,
        permissions: u.permissions ?? {},
        isAuthorized: Boolean(u.is_authorized),
        isActive: u.is_active !== false,
        createdBy: u.created_by ?? null,
        lastLoginAt: u.last_login_at ?? null,
        createdAt: u.created_at ?? null,
      };
    });
  return { ok: true, users: rows };
}

export async function adminCreatePortalUser(args: RpcArgs) {
  const auth = await verifyTeamAdminActor(
    strOrNull(args.p_session_token),
    strOrNull(args.p_admin_token)
  );
  if (!auth.ok) return { ok: false, error: auth.error };

  const role = String(args.p_role ?? "");
  if (role === "super_admin" && !auth.is_super) {
    return { ok: false, error: "Only Super Admin can create Super Admin accounts" };
  }
  const normUser = (strOrNull(args.p_username) ?? "").toLowerCase();
  if (normUser.length < 3) {
    return { ok: false, error: "Username/email must be at least 3 characters" };
  }
  const pw = typeof args.p_password === "string" ? args.p_password : "";
  if (pw.length < 6) {
    return { ok: false, error: "Password must be at least 6 characters" };
  }
  if (!["super_admin", "admin", "team_owner", "captain", "coach", "player"].includes(role)) {
    return { ok: false, error: "Invalid role" };
  }
  const teamId = strOrNull(args.p_team_id);
  if (["team_owner", "captain", "coach", "player"].includes(role) && !teamId) {
    return { ok: false, error: "Team assignment is required for team and player roles" };
  }

  const users = await readCollection<Record<string, unknown>>("portal_users");
  if (users.some((u) => String(u.username ?? "").toLowerCase() === normUser)) {
    return { ok: false, error: "An account with this username already exists" };
  }

  const authorized =
    role === "player" ? Boolean(args.p_is_authorized ?? false) : Boolean(args.p_is_authorized ?? true);
  const perms =
    (args.p_permissions as Record<string, boolean> | undefined) ??
    (role === "super_admin"
      ? { auction: true, broadcast: true, cameras: true, scoring: true, team_access: true }
      : role === "admin"
        ? { auction: true, broadcast: true, cameras: true, scoring: true, team_access: false }
        : { auction: false, broadcast: false, cameras: false, scoring: false, team_access: false });

  const id = crypto.randomUUID();
  const ts = nowIso();
  await writeRow("portal_users", id, {
    id,
    username: normUser,
    display_name: strOrNull(args.p_display_name) ?? normUser,
    password_hash: bcrypt.hashSync(pw, 10),
    role,
    team_id: role === "super_admin" || role === "admin" ? null : teamId,
    permissions: perms,
    is_authorized: authorized,
    is_active: true,
    created_by: auth.actor,
    last_login_at: null,
    created_at: ts,
    updated_at: ts,
  });
  return { ok: true, id };
}

export async function adminUpdatePortalUser(args: RpcArgs) {
  const auth = await verifyTeamAdminActor(
    strOrNull(args.p_session_token),
    strOrNull(args.p_admin_token)
  );
  if (!auth.ok) return { ok: false, error: auth.error };

  const userId = strOrNull(args.p_user_id);
  if (!userId) return { ok: false, error: "User ID is required" };
  const existing = await readRow<Record<string, unknown>>("portal_users", userId);
  if (!existing) return { ok: false, error: "User not found" };

  const nextRole = strOrNull(args.p_role) ?? String(existing.role);
  if ((existing.role === "super_admin" || nextRole === "super_admin") && !auth.is_super) {
    return { ok: false, error: "Only Super Admin can modify Super Admin accounts" };
  }
  const newPw = typeof args.p_new_password === "string" ? args.p_new_password : "";
  if (newPw.length > 0 && newPw.length < 6) {
    return { ok: false, error: "Password must be at least 6 characters" };
  }

  const nextTeamId =
    nextRole === "super_admin" || nextRole === "admin"
      ? null
      : strOrNull(args.p_team_id) ?? strOrNull(existing.team_id);

  await patchRow("portal_users", userId, {
    display_name: strOrNull(args.p_display_name) ?? existing.display_name,
    role: nextRole,
    team_id: nextTeamId,
    permissions: args.p_permissions ?? existing.permissions,
    is_authorized:
      args.p_is_authorized !== undefined && args.p_is_authorized !== null
        ? Boolean(args.p_is_authorized)
        : existing.is_authorized,
    is_active:
      args.p_is_active !== undefined && args.p_is_active !== null
        ? Boolean(args.p_is_active)
        : existing.is_active,
    password_hash: newPw.length >= 6 ? bcrypt.hashSync(newPw, 10) : existing.password_hash,
    updated_at: nowIso(),
  });

  if (
    args.p_is_active === false ||
    args.p_is_authorized === false ||
    (args.p_role && args.p_role !== existing.role) ||
    (args.p_team_id && args.p_team_id !== existing.team_id) ||
    newPw.length >= 6
  ) {
    const sessions = await readCollection<Record<string, unknown>>("portal_sessions");
    await Promise.all(
      sessions
        .filter((s) => s.user_id === userId)
        .map((s) => patchRow("portal_sessions", String(s.id), { revoked: true }))
    );
  }
  return { ok: true };
}

export async function adminDeletePortalUser(args: RpcArgs) {
  const auth = await verifyTeamAdminActor(
    strOrNull(args.p_session_token),
    strOrNull(args.p_admin_token)
  );
  if (!auth.ok) return { ok: false, error: auth.error };
  const userId = strOrNull(args.p_user_id);
  if (!userId) return { ok: false, error: "User ID is required" };
  const target = await readRow<Record<string, unknown>>("portal_users", userId);
  if (!target) return { ok: false, error: "User not found" };
  if (target.role === "super_admin" && !auth.is_super) {
    return { ok: false, error: "Only Super Admin can delete a Super Admin account" };
  }
  await deleteRow("portal_users", userId);
  return { ok: true };
}

export async function teamGetPortalData(args: RpcArgs) {
  const user = await resolvePortalSession(strOrNull(args.p_session_token));
  if (!user) return { ok: false, status: 401, error: "Unauthorized" };

  const [teams, players, matches, innings, balls, notes] = await Promise.all([
    readCollection<Record<string, unknown>>("teams"),
    readCollection<Record<string, unknown>>("players"),
    readCollection<Record<string, unknown>>("matches"),
    readCollection<Record<string, unknown>>("match_innings"),
    readCollection<Record<string, unknown>>("ball_events"),
    readCollection<Record<string, unknown>>("team_scouting_notes"),
  ]);

  const sortedTeams = [...teams].sort((a, b) =>
    String(a.name ?? "").localeCompare(String(b.name ?? ""))
  );
  const override = strOrNull(args.p_team_id_override);
  let effectiveTeamId: string | null = null;
  if (user.role === "super_admin") {
    effectiveTeamId = override ?? (sortedTeams[0]?.id ? String(sortedTeams[0].id) : null);
  } else if (user.role === "admin") {
    return {
      ok: false,
      status: 403,
      error: "Admin role must use the Main Admin Portal unless Super Admin",
    };
  } else {
    if (override && override !== user.team_id) {
      return { ok: false, status: 403, error: "Forbidden: you can only access your own assigned team" };
    }
    effectiveTeamId = user.team_id;
  }

  const teamMap = new Map(sortedTeams.map((t) => [String(t.id), t]));
  const playerMap = new Map(players.map((p) => [String(p.id), p]));

  return {
    ok: true,
    status: 200,
    effectiveTeamId,
    teams: sortedTeams.map((t) => ({
      id: t.id,
      name: t.name,
      primary_color: t.primary_color,
      budget: t.budget,
      budget_remaining: t.budget_remaining,
      captain_name: t.captain_name,
      logo_url: t.logo_url,
      created_at: t.created_at,
    })),
    players: [...players].sort((a, b) => String(a.name ?? "").localeCompare(String(b.name ?? ""))),
    matches: [...matches].sort((a, b) => Number(a.match_number ?? 0) - Number(b.match_number ?? 0)),
    innings: [...innings].sort((a, b) => Number(a.innings_number ?? 0) - Number(b.innings_number ?? 0)),
    balls: [...balls].sort((a, b) => Number(a.sequence_number ?? 0) - Number(b.sequence_number ?? 0)),
    scoutingNotes: notes
      .filter((n) => n.owner_team_id === effectiveTeamId)
      .sort((a, b) => String(b.created_at ?? "").localeCompare(String(a.created_at ?? "")))
      .map((s) => ({
        id: s.id,
        ownerTeamId: s.owner_team_id,
        targetTeamId: s.target_team_id ?? null,
        targetTeamName: s.target_team_id ? teamMap.get(String(s.target_team_id))?.name ?? null : null,
        targetPlayerId: s.target_player_id ?? null,
        targetPlayerName: s.target_player_id
          ? playerMap.get(String(s.target_player_id))?.name ?? null
          : null,
        category: s.category,
        title: s.title,
        note: s.note,
        createdByName: s.created_by_name,
        createdAt: s.created_at,
        updatedAt: s.updated_at,
      })),
  };
}

export async function teamListScoutingNotes(args: RpcArgs) {
  const user = await resolvePortalSession(strOrNull(args.p_session_token));
  if (!user) return { ok: false, error: "Unauthorized" };
  const effectiveOwner =
    user.role === "super_admin"
      ? strOrNull(args.p_owner_team_override) ?? user.team_id
      : user.team_id;
  if (!effectiveOwner) return { ok: true, notes: [] };

  const targetTeamFilter = strOrNull(args.p_target_team_id);
  const [notes, teams, players] = await Promise.all([
    readCollection<Record<string, unknown>>("team_scouting_notes"),
    readCollection<Record<string, unknown>>("teams"),
    readCollection<Record<string, unknown>>("players"),
  ]);
  const teamMap = new Map(teams.map((t) => [String(t.id), t]));
  const playerMap = new Map(players.map((p) => [String(p.id), p]));

  const filtered = notes
    .filter(
      (s) =>
        s.owner_team_id === effectiveOwner &&
        (!targetTeamFilter || s.target_team_id === targetTeamFilter)
    )
    .sort((a, b) => String(b.created_at ?? "").localeCompare(String(a.created_at ?? "")))
    .map((s) => ({
      id: s.id,
      ownerTeamId: s.owner_team_id,
      targetTeamId: s.target_team_id ?? null,
      targetTeamName: s.target_team_id ? teamMap.get(String(s.target_team_id))?.name ?? null : null,
      targetPlayerId: s.target_player_id ?? null,
      targetPlayerName: s.target_player_id
        ? playerMap.get(String(s.target_player_id))?.name ?? null
        : null,
      category: s.category,
      title: s.title,
      note: s.note,
      createdByName: s.created_by_name,
      createdAt: s.created_at,
      updatedAt: s.updated_at,
    }));

  return { ok: true, notes: filtered };
}

export async function teamUpsertScoutingNote(args: RpcArgs) {
  const user = await resolvePortalSession(strOrNull(args.p_session_token));
  if (!user) return { ok: false, error: "Unauthorized" };
  if (user.role === "admin") {
    return {
      ok: false,
      error: "Use a team account or Super Admin to write team scouting notes",
    };
  }
  const effectiveOwner =
    user.role === "super_admin"
      ? strOrNull(args.p_owner_team_override) ?? user.team_id
      : user.team_id;
  if (!effectiveOwner) return { ok: false, error: "No team context assigned" };

  const title = strOrNull(args.p_title);
  const note = strOrNull(args.p_note);
  if (!title || !note) return { ok: false, error: "Title and note content are required" };

  const noteId = strOrNull(args.p_note_id);
  const ts = nowIso();
  const category = strOrNull(args.p_category) ?? "general";
  const targetTeamId = strOrNull(args.p_target_team_id);
  const targetPlayerId = strOrNull(args.p_target_player_id);

  if (noteId) {
    const existing = await readRow<Record<string, unknown>>("team_scouting_notes", noteId);
    if (!existing || existing.owner_team_id !== effectiveOwner) {
      return { ok: false, error: "Note not found for your team" };
    }
    await patchRow("team_scouting_notes", noteId, {
      target_team_id: targetTeamId,
      target_player_id: targetPlayerId,
      category,
      title,
      note,
      updated_at: ts,
    });
    return { ok: true, id: noteId };
  }

  const id = crypto.randomUUID();
  await writeRow("team_scouting_notes", id, {
    id,
    owner_team_id: effectiveOwner,
    target_team_id: targetTeamId,
    target_player_id: targetPlayerId,
    category,
    title,
    note,
    created_by_user_id: user.user_id,
    created_by_name: user.display_name,
    created_at: ts,
    updated_at: ts,
  });
  return { ok: true, id };
}

export async function teamDeleteScoutingNote(args: RpcArgs) {
  const user = await resolvePortalSession(strOrNull(args.p_session_token));
  if (!user) return { ok: false, error: "Unauthorized" };
  const noteId = strOrNull(args.p_note_id);
  if (!noteId) return { ok: false, error: "Note ID is required" };
  const existing = await readRow<Record<string, unknown>>("team_scouting_notes", noteId);
  if (!existing || (user.role !== "super_admin" && existing.owner_team_id !== user.team_id)) {
    return { ok: false, error: "Note not found or not owned by your team" };
  }
  await deleteRow("team_scouting_notes", noteId);
  return { ok: true, id: noteId };
}
