import { NextRequest, NextResponse } from "next/server";
import { supabase } from "@/lib/supabase";
import {
  buildAiBroadcastSpecFromPlan,
  parsePromptDeterministically,
} from "@/lib/cricketAiEngine";
import type {
  AiQueryMetric,
  AiQueryPlan,
  AiQueryScope,
  AiWindowAccent,
  AiWindowLayout,
  BallEvent,
  CricketMatch,
  MatchInnings,
  Player,
  Team,
} from "@/types";

const ALLOWED_METRICS: ReadonlySet<AiQueryMetric> = new Set<AiQueryMetric>([
  "catches",
  "run_outs",
  "stumpings",
  "fielding_total",
  "runs",
  "sixes",
  "fours",
  "boundaries",
  "strike_rate",
  "batting_average",
  "highest_score",
  "fifties",
  "wickets",
  "economy",
  "best_bowling",
  "dot_balls",
  "maidens",
  "mvp",
  "matches_played",
  "team_points",
  "team_nrr",
  "team_boundaries",
  "shot_zones",
  "wagon_wheel",
  "manhattan_graph",
  "worm_graph",
  "player_comparison",
]);

const ALLOWED_SCOPES: ReadonlySet<AiQueryScope> = new Set<AiQueryScope>([
  "combined",
  "live_tournament",
  "career_historical",
  "featured_match",
]);

const ALLOWED_LAYOUTS: ReadonlySet<AiWindowLayout> = new Set<AiWindowLayout>([
  "leaderboard",
  "table",
  "comparison",
  "metric_cards",
]);

const ALLOWED_ACCENTS: ReadonlySet<AiWindowAccent> = new Set<AiWindowAccent>([
  "gold",
  "green",
  "sky",
  "purple",
  "red",
]);

function sanitizeAiPlan(
  raw: Record<string, unknown>,
  fallback: AiQueryPlan,
  teams: Team[],
  players: Player[]
): AiQueryPlan {
  const teamIds = new Set(teams.map((t) => t.id));
  const playerIds = new Set(players.map((p) => p.id));

  const metric =
    typeof raw.metric === "string" && ALLOWED_METRICS.has(raw.metric as AiQueryMetric)
      ? (raw.metric as AiQueryMetric)
      : fallback.metric;
  const scope =
    typeof raw.scope === "string" && ALLOWED_SCOPES.has(raw.scope as AiQueryScope)
      ? (raw.scope as AiQueryScope)
      : fallback.scope;
  const layout =
    typeof raw.layout === "string" && ALLOWED_LAYOUTS.has(raw.layout as AiWindowLayout)
      ? (raw.layout as AiWindowLayout)
      : fallback.layout;
  const accentColor =
    typeof raw.accentColor === "string" && ALLOWED_ACCENTS.has(raw.accentColor as AiWindowAccent)
      ? (raw.accentColor as AiWindowAccent)
      : fallback.accentColor;

  const limitNum = Number(raw.limit);
  const limit = Number.isFinite(limitNum) ? Math.max(1, Math.min(12, Math.round(limitNum))) : fallback.limit;

  const filterTeamId =
    typeof raw.filterTeamId === "string" && teamIds.has(raw.filterTeamId)
      ? raw.filterTeamId
      : fallback.filterTeamId;

  const filterRole =
    raw.filterRole === "Batsman" ||
    raw.filterRole === "Bowler" ||
    raw.filterRole === "All-rounder" ||
    raw.filterRole === "Wicket-keeper"
      ? raw.filterRole
      : fallback.filterRole;

  const rawPlayerIds = Array.isArray(raw.filterPlayerIds)
    ? raw.filterPlayerIds.filter((id): id is string => typeof id === "string" && playerIds.has(id))
    : [];

  return {
    metric,
    scope,
    layout,
    title:
      typeof raw.title === "string" && raw.title.trim()
        ? raw.title.trim().slice(0, 64)
        : fallback.title,
    subtitle:
      typeof raw.subtitle === "string" && raw.subtitle.trim()
        ? raw.subtitle.trim().slice(0, 88)
        : fallback.subtitle,
    badge:
      typeof raw.badge === "string" && raw.badge.trim()
        ? raw.badge.trim().slice(0, 28)
        : fallback.badge,
    accentColor,
    limit,
    filterTeamId,
    filterRole,
    filterPlayerIds: rawPlayerIds.length > 0 ? rawPlayerIds : fallback.filterPlayerIds,
    summaryNote:
      typeof raw.summaryNote === "string" && raw.summaryNote.trim()
        ? raw.summaryNote.trim().slice(0, 120)
        : fallback.summaryNote,
  };
}

async function tryPlanWithAiGateway(
  prompt: string,
  teams: Team[],
  players: Player[],
  fallback: AiQueryPlan
): Promise<AiQueryPlan | null> {
  const token = process.env.AI_GATEWAY_API_KEY || process.env.VERCEL_OIDC_TOKEN;
  if (!token) return null;

  const model = process.env.AI_GATEWAY_MODEL || "google/gemini-2.5-flash";
  const systemPrompt = [
    "You convert a cricket TV broadcast producer request into a strict JSON AiQueryPlan.",
    "Allowed metrics: catches, run_outs, stumpings, fielding_total, runs, sixes, fours, boundaries, strike_rate, batting_average, highest_score, fifties, wickets, economy, best_bowling, dot_balls, maidens, mvp, matches_played, team_points, team_nrr, shot_zones, wagon_wheel, manhattan_graph, worm_graph, player_comparison.",
    "Allowed scope: combined, live_tournament, career_historical, featured_match.",
    "Allowed layout: leaderboard, table, comparison, metric_cards.",
    "Allowed accentColor: gold, green, sky, purple, red.",
    `Teams JSON: ${JSON.stringify(teams.map((t) => ({ id: t.id, name: t.name })))}`,
    `Players sample/roster JSON: ${JSON.stringify(players.map((p) => ({ id: p.id, name: p.name, role: p.role })))}`,
    "Return ONLY valid JSON matching { metric, scope, layout, title, subtitle, badge, accentColor, limit, filterTeamId, filterRole, filterPlayerIds, summaryNote }. Keep title uppercase and punchy for TV.",
  ].join("\n");

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4000);

  try {
    const res = await fetch("https://ai-gateway.vercel.sh/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.1,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: prompt },
        ],
      }),
      signal: controller.signal,
    });

    if (!res.ok) return null;
    const json = (await res.json()) as {
      choices?: { message?: { content?: string } }[];
    };
    const content = json.choices?.[0]?.message?.content;
    if (!content) return null;
    const parsed = JSON.parse(content) as Record<string, unknown>;
    return sanitizeAiPlan(parsed, fallback, teams, players);
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      prompt?: string;
      sessionToken?: string;
    };

    const prompt = body.prompt?.trim() ?? "";
    const sessionToken = body.sessionToken?.trim() ?? "";

    if (!prompt) {
      return NextResponse.json({ error: "Please enter a prompt." }, { status: 400 });
    }

    const { data: sessionData, error: sessionErr } = await supabase.rpc(
      "verify_broadcast_session",
      { p_session_token: sessionToken }
    );

    if (sessionErr || !sessionData?.valid) {
      return NextResponse.json(
        { error: "Broadcast Control Room authentication required." },
        { status: 401 }
      );
    }

    const [
      { data: matchRows },
      { data: innRows },
      { data: ballRows },
      { data: playerRows },
      { data: teamRows },
    ] = await Promise.all([
      supabase.from("matches").select("*").order("match_number", { ascending: true }),
      supabase.from("match_innings").select("*").order("innings_number", { ascending: true }),
      supabase.from("ball_events").select("*").order("sequence_number", { ascending: true }),
      supabase.from("players").select("*").order("name", { ascending: true }),
      supabase.from("teams").select("*").order("name", { ascending: true }),
    ]);

    const matches = (matchRows ?? []) as CricketMatch[];
    const innings = (innRows ?? []) as MatchInnings[];
    const balls = (ballRows ?? []) as BallEvent[];
    const players = (playerRows ?? []) as Player[];
    const teams = (teamRows ?? []) as Team[];

    const fallbackPlan = parsePromptDeterministically(prompt, {
      teams,
      players,
      matches,
      balls,
    });

    const aiPlan = await tryPlanWithAiGateway(prompt, teams, players, fallbackPlan);
    const chosenPlan = aiPlan ?? fallbackPlan;
    const generatedBy = aiPlan ? "ai_gateway" : "smart_engine";

    const spec = buildAiBroadcastSpecFromPlan(
      chosenPlan,
      { matches, innings, balls, players, teams },
      prompt,
      generatedBy
    );

    return NextResponse.json({ spec, usedGateway: Boolean(aiPlan) });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to generate AI broadcast window." },
      { status: 500 }
    );
  }
}
