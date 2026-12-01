export interface Team {
  id: string;
  name: string;
  primary_color: string;
  budget: number;
  budget_remaining: number;
  captain_name: string | null;
  passcode: string;
  logo_url?: string | null;
  created_at?: string;
}

export interface Player {
  id: string;
  name: string;
  category?: string | null;
  role: "Batsman" | "Bowler" | "All-rounder" | "Wicket-keeper";
  base_price: number;
  photo_url?: string | null;
  country?: string | null;
  batting_style?: string | null;
  bowling_style?: string | null;
  stats?: Record<string, string | number | null> | null;
  status: "unsold" | "on_auction" | "sold";
  sold_to?: string | null;
  sold_price?: number | null;
  queue_order?: number | null;
  auction_round?: number | null;
  main_auction_done?: boolean | null;
  created_at?: string;
}

export interface Bid {
  id: string;
  player_id: string;
  team_id: string;
  amount: number;
  created_at: string;
  team?: Team;
}

export interface AuctionState {
  id: number;
  current_player_id?: string | null;
  status: "setup" | "live" | "paused" | "completed";
  current_highest_bid: number;
  current_highest_team_id?: string | null;
  timer_expires_at?: string | null;
  current_round: number;
  unsold_round_active?: boolean | null;
  last_updated: string;
}

export type RoundRoleFilter =
  | "Batsman"
  | "All-rounder"
  | "Bowler"
  | "Wicket-keeper"
  | "Any";

export interface RoundConfig {
  round: 1 | 2 | 3 | 4;
  title: string;
  short_title: string;
  role: RoundRoleFilter;
  player_count: number; // 0 = all remaining matching players
  max_per_team: number; // 0 = no limit per team in this round
}

export interface AuctionSettings {
  id: number;
  bid_increment: number;
  bid_increment_threshold?: number | null;
  high_bid_increment?: number | null;
  bid_increment_threshold_2?: number | null;
  high_bid_increment_2?: number | null;
  max_players_per_team: number;
  min_players_per_team: number;
  timer_enabled: boolean;
  timer_duration_seconds: number;
  default_team_budget: number;
  default_base_price: number;
  round_configs?: RoundConfig[] | null;
}

export type UserRole = "admin" | "auctioneer" | "team" | "spectator";

export interface SessionData {
  role: UserRole;
  teamId?: string;
  teamName?: string;
}
