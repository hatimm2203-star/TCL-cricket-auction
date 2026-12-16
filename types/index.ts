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

export type UserRole = "admin" | "auctioneer" | "team" | "spectator" | "broadcast" | "scorer";

export interface SessionData {
  role: UserRole;
  teamId?: string;
  teamName?: string;
  adminToken?: string;
  broadcastToken?: string;
  scoringToken?: string;
  scoringRole?: "admin" | "scorer";
}

export type ScoringBroadcastMode =
  | "live_scoring"
  | "match_scorecard"
  | "batting_stats"
  | "bowling_stats"
  | "commentary_feed"
  | "points_table"
  | "most_runs"
  | "most_wickets"
  | "mvp_leaderboard"
  | "leaderboards"
  | "player_card"
  | "player_records"
  | "match_results"
  | "historical_stats"
  | "match_summary"
  | "wagon_wheel"
  | "manhattan_graph"
  | "worm_graph"
  | "knockout_banner"
  | "ai_custom";

export type BroadcastMode =
  | ScoringBroadcastMode
  | "live_auction"
  | "standby"
  | "intermission"
  | "squad_showcase"
  | "round_summary";

export type MatchStatus = "scheduled" | "live" | "innings_break" | "completed" | "abandoned";
export type TossDecision = "bat" | "bowl";
export type ExtraType = "wide" | "noball" | "bye" | "legbye" | "penalty";
export type WicketType =
  | "bowled"
  | "caught"
  | "stumped"
  | "run_out"
  | "hit_wicket"
  | "hit_twice"
  | "obstructing_field"
  | "retired"
  | "timed_out";

export type TclSpecialRule =
  | "behind_curtain_bat"
  | "behind_curtain_bye"
  | "no_ball_running_line"
  | "no_ball_third_bounce"
  | "no_ball_outside_pitch"
  | "penalty_runs"
  | "dead_ball";

export type TclNoBallReason =
  | "front_foot"
  | "running_line_violation"
  | "third_bounce"
  | "outside_pitch_area"
  | "illegal_action"
  | "dangerous_delivery"
  | "other";

export interface TclAdminConfirmations {
  free_hit_no_ball_reasons: TclNoBallReason[];
  powerplay_applicable: boolean | null;
  min_overs_for_result: number | null;
  tie_breaker_procedure: string | null;
  running_line_interpretation: string | null;
  front_foot_rule_unchanged: boolean | null;
  behind_curtain_bye_no_run_policy: string | null;
}

export interface TclRuleConfig {
  format: "TCL_LOCAL_CRICKET";
  players_per_team: number;
  overs_per_innings: number;
  legal_balls_per_over: number;
  max_overs_per_bowler_per_match: number;
  lbw_enabled: false;
  wide_enabled: boolean;
  no_ball_enabled: boolean;
  free_hit_enabled: boolean;
  behind_keeper_curtain_rule: boolean;
  behind_curtain_bat_runs: number;
  behind_curtain_bat_rotate_strike: boolean;
  behind_curtain_without_bat: "BYE";
  max_legal_bounces_before_batter: number;
  third_bounce_is_no_ball: boolean;
  pitch_outside_area_is_no_ball: boolean;
  bowler_running_line_enabled: boolean;
  bowler_starting_behind_line_is_no_ball: boolean;
  bowling_restrictions: boolean;
  confirmed_admin_rules?: TclAdminConfirmations;
}

export interface BallAuditLog {
  id: string;
  match_id: string;
  innings_id: string;
  ball_id?: string | null;
  action: "record" | "edit" | "undo" | "correct_players";
  actor?: string | null;
  before_snapshot?: Record<string, unknown> | null;
  after_snapshot?: Record<string, unknown> | null;
  note?: string | null;
  created_at: string;
}

export interface CricketMatch {
  id: string;
  match_number: number;
  title: string;
  stage: string;
  venue: string;
  scheduled_at?: string | null;
  overs_limit: number;
  team_a_id: string;
  team_b_id: string;
  toss_winner_id?: string | null;
  toss_decision?: TossDecision | null;
  status: MatchStatus;
  current_innings: 1 | 2;
  batting_first_team_id?: string | null;
  winner_team_id?: string | null;
  result_summary?: string | null;
  man_of_the_match_player_id?: string | null;
  is_broadcast_featured: boolean;
  team_a_xi?: string[] | null;
  team_b_xi?: string[] | null;
  created_at?: string;
  updated_at?: string;
}

export interface MatchInnings {
  id: string;
  match_id: string;
  innings_number: 1 | 2;
  batting_team_id: string;
  bowling_team_id: string;
  total_runs: number;
  wickets: number;
  legal_balls: number;
  extras_wides: number;
  extras_noballs: number;
  extras_byes: number;
  extras_legbyes: number;
  extras_penalty: number;
  target_runs?: number | null;
  striker_player_id?: string | null;
  non_striker_player_id?: string | null;
  current_bowler_id?: string | null;
  is_free_hit?: boolean;
  last_bowler_id?: string | null;
  is_completed: boolean;
  updated_at?: string;
}

export interface BallEvent {
  id: string;
  match_id: string;
  innings_id: string;
  innings_number: 1 | 2;
  sequence_number: number;
  over_number: number;
  ball_in_over: number;
  striker_id?: string | null;
  non_striker_id?: string | null;
  bowler_id?: string | null;
  runs_bat: number;
  runs_extras: number;
  extra_type?: ExtraType | null;
  is_legal_delivery: boolean;
  is_wicket: boolean;
  wicket_type?: WicketType | null;
  dismissed_player_id?: string | null;
  fielder_id?: string | null;
  is_four: boolean;
  is_six: boolean;
  commentary?: string | null;
  shot_x?: number | null;
  shot_y?: number | null;
  shot_zone?: string | null;
  special_rule?: TclSpecialRule | string | null;
  no_ball_reason?: TclNoBallReason | string | null;
  strike_rotated?: boolean;
  is_free_hit?: boolean;
  next_is_free_hit?: boolean;
  recorded_by?: string | null;
  created_at?: string;
  updated_at?: string;
}

export type OverlayTheme = "broadcast_gold" | "minimal_bar" | "full_card";

export type AiWindowLayout = "leaderboard" | "table" | "comparison" | "metric_cards";
export type AiWindowAccent = "gold" | "green" | "sky" | "purple" | "red";

export type AiQueryMetric =
  | "catches"
  | "run_outs"
  | "stumpings"
  | "fielding_total"
  | "runs"
  | "sixes"
  | "fours"
  | "boundaries"
  | "strike_rate"
  | "batting_average"
  | "highest_score"
  | "fifties"
  | "wickets"
  | "economy"
  | "best_bowling"
  | "dot_balls"
  | "maidens"
  | "mvp"
  | "matches_played"
  | "team_points"
  | "team_nrr"
  | "team_boundaries"
  | "shot_zones"
  | "wagon_wheel"
  | "manhattan_graph"
  | "worm_graph"
  | "player_comparison";

export type AiQueryScope =
  | "combined"
  | "live_tournament"
  | "career_historical"
  | "featured_match";

export interface AiQueryPlan {
  metric: AiQueryMetric;
  scope: AiQueryScope;
  layout: AiWindowLayout;
  title: string;
  subtitle?: string;
  badge?: string;
  accentColor: AiWindowAccent;
  limit: number;
  filterTeamId?: string | null;
  filterRole?: Player["role"] | null;
  filterPlayerIds?: string[];
  summaryNote?: string;
}

export interface AiWindowColumn {
  key: string;
  label: string;
  align?: "left" | "right" | "center";
  highlight?: boolean;
}

export interface AiWindowRow {
  id: string;
  name: string;
  subtitle?: string;
  photoUrl?: string | null;
  primaryValue: string;
  primaryLabel?: string;
  secondaryText?: string;
  cells: Record<string, string | number | null>;
}

export interface AiBroadcastSpec {
  id: string;
  prompt: string;
  title: string;
  subtitle?: string;
  badge?: string;
  accentColor?: AiWindowAccent;
  layout: AiWindowLayout;
  columns: AiWindowColumn[];
  rows: AiWindowRow[];
  summaryNote?: string;
  queryPlan?: AiQueryPlan;
  generatedBy: "ai_gateway" | "smart_engine";
  generatedAt: string;
}

export type GroundDisplayMode =
  | "stadium_scorecard"
  | "full_batting"
  | "full_bowling"
  | "points_table"
  | "match_summary";

export interface BroadcastSettings {
  id: number;
  broadcast_mode: BroadcastMode;
  overlay_theme: OverlayTheme;
  show_player_card: boolean;
  show_incoming_player_card?: boolean;
  featured_player_id?: string | null;
  featured_player_role?: string | null;
  featured_player_at?: string | null;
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
  ai_window_spec?: AiBroadcastSpec | null;
  ai_saved_windows?: AiBroadcastSpec[] | null;
  ground_width?: number | null;
  ground_height?: number | null;
  ground_mode?: GroundDisplayMode | null;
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

export type CameraSlotNumber = 1 | 2 | 3 | 4 | 5 | 6;
export type CameraResolution = "360p" | "480p" | "720p" | "1080p" | "max";
export type CameraFps = 24 | 30 | 60;
export type CameraFacingMode = "user" | "environment";
export type CameraNetworkQuality = "excellent" | "good" | "fair" | "poor" | "offline";

export type CameraLayoutId =
  | "cam1_full"
  | "cam2_full"
  | "cam3_full"
  | "cam4_full"
  | "cam5_full"
  | "split_1_2"
  | "split_1_3"
  | "split_2_3"
  | "grid_3"
  | "grid_4"
  | "grid_5"
  | "pip"
  | "main1_pip23"
  | "main1_pip4"
  | "auction_plus_main";

export interface CameraSlotState {
  slot_number: CameraSlotNumber;
  camera_name: string;
  device_kind?: "camera" | "audio_only";
  enabled: boolean;
  is_connected: boolean;
  device_label: string | null;
  facing_mode: CameraFacingMode;
  resolution: CameraResolution;
  fps: CameraFps;
  zoom_level?: number;
  max_zoom?: number;
  hardware_max_zoom?: number;
  night_boost?: boolean;
  torch_enabled?: boolean;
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
  fourth_slot?: CameraSlotNumber;
  fifth_slot?: CameraSlotNumber;
  active_layout: CameraLayoutId;
  primary_mic_slot: CameraSlotNumber | null;
  obs_output_enabled?: boolean;
  has_obs_token?: boolean;
  obs_token_hint?: string | null;
  ice_servers_json?: RTCIceServer[] | null;
}
