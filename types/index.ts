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

export type UserRole = "admin" | "auctioneer" | "team" | "spectator" | "broadcast";

export interface SessionData {
  role: UserRole;
  teamId?: string;
  teamName?: string;
  adminToken?: string;
  broadcastToken?: string;
}

export type BroadcastMode =
  | "live_auction"
  | "standby"
  | "intermission"
  | "squad_showcase"
  | "round_summary";

export type OverlayTheme = "broadcast_gold" | "minimal_bar" | "full_card";

export interface BroadcastSettings {
  id: number;
  broadcast_mode: BroadcastMode;
  overlay_theme: OverlayTheme;
  show_player_card: boolean;
  show_team_strip: boolean;
  show_recent_bids: boolean;
  show_timer: boolean;
  show_round_banner: boolean;
  show_sponsor: boolean;
  sponsor_name: string | null;
  sponsor_tagline: string | null;
  sponsor_logo_url: string | null;
  ticker_text: string | null;
  standby_title: string | null;
  updated_at?: string;
}

export interface BroadcastSecurityStatus {
  has_password: boolean;
  password_protection_enabled: boolean;
  password_updated_at: string | null;
  obs_access_enabled: boolean;
  has_obs_token: boolean;
  obs_token_hint: string | null;
  obs_token_updated_at: string | null;
}

export type CameraSlotNumber = 1 | 2 | 3;
export type CameraResolution = "720p" | "1080p";
export type CameraFps = 24 | 30;
export type CameraFacingMode = "user" | "environment";
export type CameraNetworkQuality = "excellent" | "good" | "fair" | "poor" | "offline";

export type CameraLayoutId =
  | "cam1_full"
  | "cam2_full"
  | "cam3_full"
  | "split_1_2"
  | "split_1_3"
  | "split_2_3"
  | "grid_3"
  | "pip"
  | "main1_pip23"
  | "auction_plus_main";

export interface CameraSlotState {
  slot_number: CameraSlotNumber;
  camera_name: string;
  enabled: boolean;
  is_connected: boolean;
  device_label: string | null;
  facing_mode: CameraFacingMode;
  resolution: CameraResolution;
  fps: CameraFps;
  network_quality: CameraNetworkQuality;
  bitrate_kbps: number | null;
  packet_loss: number | null;
  rtt_ms: number | null;
  audio_muted: boolean;
  active_session_id: string | null;
  signal_key: string | null;
  last_heartbeat_at?: string | null;
  has_active_token?: boolean;
  token_hint?: string | null;
  token_expires_at?: string | null;
}

export interface CameraBroadcastConfig {
  main_slot: CameraSlotNumber;
  secondary_slot: CameraSlotNumber;
  third_slot: CameraSlotNumber;
  active_layout: CameraLayoutId;
  primary_mic_slot: CameraSlotNumber | null;
  obs_output_enabled?: boolean;
  has_obs_token?: boolean;
  obs_token_hint?: string | null;
  ice_servers_json?: RTCIceServer[] | null;
}
