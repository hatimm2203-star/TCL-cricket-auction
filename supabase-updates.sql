-- ============================================================
-- 5-Round TCL Auction Support
-- ============================================================
alter table public.players
  add column if not exists auction_round integer;

alter table public.auction_settings
  add column if not exists round_configs jsonb not null default '[
    {"round": 1, "title": "Round 1 — Batters (Phase 1)", "short_title": "R1 • Batters (P1)", "role": "Batsman", "player_count": 16, "max_per_team": 0},
    {"round": 2, "title": "Round 2 — All-rounders", "short_title": "R2 • All-rounders", "role": "All-rounder", "player_count": 16, "max_per_team": 2},
    {"round": 3, "title": "Round 3 — Batters (Phase 2)", "short_title": "R3 • Batters (P2)", "role": "Batsman", "player_count": 22, "max_per_team": 0},
    {"round": 4, "title": "Round 4 — Bowlers", "short_title": "R4 • Bowlers", "role": "Bowler", "player_count": 10, "max_per_team": 1}
  ]'::jsonb;

-- ============================================================
-- Tiered bid increment settings:
--   default: +100 up to 1000, +200 from 1000..2000, +500 after 2000
-- ============================================================
alter table public.auction_settings
  add column if not exists bid_increment_threshold integer not null default 1000,
  add column if not exists high_bid_increment integer not null default 200,
  add column if not exists bid_increment_threshold_2 integer not null default 2000,
  add column if not exists high_bid_increment_2 integer not null default 500;

-- ============================================================
-- Non-destructive RPC for Team Management player release (70% refund)
-- Safe to run in Supabase SQL Editor; does NOT drop or clear tables.
-- ============================================================

create or replace function release_player_from_team(
  p_player_id uuid,
  p_team_id uuid
) returns jsonb as $$
declare
  v_player players%rowtype;
  v_team teams%rowtype;
  v_refund integer;
  v_next_queue integer;
begin
  select * into v_player from players where id = p_player_id for update;
  if not found then
    return jsonb_build_object('error', 'Player not found');
  end if;

  if v_player.status != 'sold' or v_player.sold_to is distinct from p_team_id then
    return jsonb_build_object('error', 'Player is not currently sold to this team');
  end if;

  select * into v_team from teams where id = p_team_id for update;
  if not found then
    return jsonb_build_object('error', 'Team not found');
  end if;

  v_refund := round(coalesce(v_player.sold_price, 0) * 0.70)::integer;

  select coalesce(max(queue_order), 0) + 1
    into v_next_queue
    from players
   where status = 'unsold';

  update players set
    status = 'unsold',
    sold_to = null,
    sold_price = null,
    main_auction_done = false,
    queue_order = v_next_queue
  where id = p_player_id;

  update teams set
    budget_remaining = v_team.budget_remaining + v_refund
  where id = p_team_id;

  return jsonb_build_object(
    'success', true,
    'refund', v_refund,
    'budget_remaining', v_team.budget_remaining + v_refund
  );
end;
$$ language plpgsql;

-- ============================================================
-- Live Broadcast Settings, Hashed Security & OBS Token Tables
-- ============================================================
create table if not exists public.broadcast_settings (
  id integer primary key default 1,
  broadcast_mode text not null default 'live_auction',
  overlay_theme text not null default 'broadcast_gold',
  show_player_card boolean not null default true,
  show_team_strip boolean not null default true,
  show_recent_bids boolean not null default true,
  show_timer boolean not null default true,
  show_round_banner boolean not null default true,
  show_sponsor boolean not null default true,
  sponsor_name text,
  sponsor_tagline text,
  sponsor_logo_url text,
  ticker_text text default 'TCL ALIRAJPUR • LIVE CRICKET AUCTION',
  standby_title text default 'LIVE AUCTION BROADCAST STARTING SOON',
  updated_at timestamptz not null default now()
);

create table if not exists public.broadcast_security (
  id integer primary key default 1,
  password_hash text,
  password_protection_enabled boolean not null default true,
  password_version integer not null default 1,
  password_updated_at timestamptz,
  obs_access_enabled boolean not null default false,
  obs_token_hash text,
  obs_token_hint text,
  obs_token_updated_at timestamptz,
  updated_at timestamptz not null default now()
);

create table if not exists public.broadcast_sessions (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique,
  scope text not null check (scope in ('admin', 'broadcast')),
  password_version integer not null default 1,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

alter table public.broadcast_settings enable row level security;
alter table public.broadcast_security enable row level security;
alter table public.broadcast_sessions enable row level security;

revoke all on public.broadcast_settings from anon, authenticated;
revoke all on public.broadcast_security from anon, authenticated;
revoke all on public.broadcast_sessions from anon, authenticated;
