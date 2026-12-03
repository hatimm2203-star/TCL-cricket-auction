import { supabase } from "@/lib/supabase";
import type { Player, Team } from "@/types";

export const SAVED_AUCTION_SHEETS_KEY = "saved_auction_sheets";

export interface SavedTeamSheetPlayer {
  id: string;
  name: string;
  role: Player["role"];
  category?: string | null;
  base_price: number;
  sold_price: number;
  photo_url?: string | null;
  auction_round?: number | null;
  stats?: Record<string, string | number | null> | null;
}

export interface SavedTeamSheet {
  id: string;
  name: string;
  primary_color: string;
  budget: number;
  budget_remaining: number;
  captain_name: string | null;
  logo_url?: string | null;
  spent: number;
  players: SavedTeamSheetPlayer[];
}

export interface SavedAuctionSnapshot {
  savedAt: string;
  seasonLabel: string;
  auctionStatus: string;
  totalPlayersSold: number;
  teams: SavedTeamSheet[];
}

export function buildTeamSheetData(team: Team, allPlayers: Player[]): SavedTeamSheet {
  const squad = allPlayers
    .filter((p) => p.sold_to === team.id && p.status === "sold")
    .sort((a, b) => (b.sold_price ?? 0) - (a.sold_price ?? 0) || a.name.localeCompare(b.name))
    .map((p) => ({
      id: p.id,
      name: p.name,
      role: p.role,
      category: p.category ?? null,
      base_price: p.base_price ?? 0,
      sold_price: p.sold_price ?? 0,
      photo_url: p.photo_url ?? null,
      auction_round: p.auction_round ?? null,
      stats: p.stats ?? null,
    }));

  const spent = squad.reduce((sum, p) => sum + p.sold_price, 0);

  return {
    id: team.id,
    name: team.name,
    primary_color: team.primary_color,
    budget: team.budget,
    budget_remaining: team.budget_remaining,
    captain_name: team.captain_name ?? null,
    logo_url: team.logo_url ?? null,
    spent,
    players: squad,
  };
}

export function buildSavedAuctionSnapshot(
  teams: Team[],
  players: Player[],
  auctionStatus = "completed"
): SavedAuctionSnapshot {
  const sortedTeams = [...teams].sort((a, b) => a.name.localeCompare(b.name));
  const sheets = sortedTeams.map((team) => buildTeamSheetData(team, players));
  const totalPlayersSold = sheets.reduce((sum, t) => sum + t.players.length, 0);

  return {
    savedAt: new Date().toISOString(),
    seasonLabel: "TCL Alirajpur • Season 2026",
    auctionStatus,
    totalPlayersSold,
    teams: sheets,
  };
}

export async function saveAuctionSnapshotToDb(
  teams: Team[],
  players: Player[],
  auctionStatus = "completed"
): Promise<{ snapshot?: SavedAuctionSnapshot; error?: string }> {
  const snapshot = buildSavedAuctionSnapshot(teams, players, auctionStatus);
  const { error } = await supabase
    .from("app_config")
    .upsert(
      { key: SAVED_AUCTION_SHEETS_KEY, value: JSON.stringify(snapshot) },
      { onConflict: "key" }
    );

  if (error) {
    return { error: error.message };
  }
  return { snapshot };
}

export async function fetchSavedAuctionSnapshot(): Promise<SavedAuctionSnapshot | null> {
  const { data, error } = await supabase
    .from("app_config")
    .select("value")
    .eq("key", SAVED_AUCTION_SHEETS_KEY)
    .maybeSingle();

  if (error || !data?.value) return null;
  try {
    const parsed = JSON.parse(data.value) as SavedAuctionSnapshot;
    if (!parsed || !Array.isArray(parsed.teams)) return null;
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Returns live team sheets when players are currently assigned, or falls back to
 * the saved post-auction snapshot (for example after a reset).
 */
export function resolveTeamSheetSources(
  liveTeams: Team[],
  livePlayers: Player[],
  savedSnapshot: SavedAuctionSnapshot | null
): SavedTeamSheet[] {
  const liveSheets = [...liveTeams]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((t) => buildTeamSheetData(t, livePlayers));

  const liveSoldCount = liveSheets.reduce((sum, t) => sum + t.players.length, 0);
  if (liveSoldCount > 0) {
    return liveSheets;
  }
  if (savedSnapshot?.teams?.length) {
    return savedSnapshot.teams;
  }
  return liveSheets;
}
