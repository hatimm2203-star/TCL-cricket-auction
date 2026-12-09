import { NextRequest, NextResponse } from "next/server";
import { supabase } from "@/lib/supabase";
import { getServerPortalSession, isTeamPortalRole } from "@/lib/portalAuth";
import { buildTeamPortalDataset } from "@/lib/teamPortalAnalytics";
import type {
  BallEvent,
  CricketMatch,
  MatchInnings,
  Player,
  ScoutingNote,
  Team,
} from "@/types";

export async function GET(req: NextRequest) {
  const { token, user } = await getServerPortalSession();
  if (!token || !user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (user.role === "player" && !user.isAuthorized) {
    return NextResponse.json({ error: "Access denied" }, { status: 403 });
  }

  if (user.role === "admin") {
    return NextResponse.json(
      { error: "Admin accounts must use the Main Admin Portal" },
      { status: 403 }
    );
  }

  const requestedTeamId = req.nextUrl.searchParams.get("teamId");
  if (
    requestedTeamId &&
    isTeamPortalRole(user.role) &&
    requestedTeamId !== user.teamId
  ) {
    return NextResponse.json(
      { error: "Forbidden: cannot access another team's dashboard" },
      { status: 403 }
    );
  }

  const { data, error } = await supabase.rpc("team_get_portal_data", {
    p_session_token: token,
    p_team_id_override:
      user.role === "super_admin" && requestedTeamId ? requestedTeamId : null,
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const payload = data as {
    ok?: boolean;
    status?: number;
    error?: string;
    effectiveTeamId?: string | null;
    teams?: Team[];
    players?: Player[];
    matches?: CricketMatch[];
    innings?: MatchInnings[];
    balls?: BallEvent[];
    scoutingNotes?: ScoutingNote[];
  };

  if (!payload?.ok || !payload.effectiveTeamId) {
    return NextResponse.json(
      { error: payload?.error || "Unable to load team portal data" },
      { status: payload?.status || 403 }
    );
  }

  const teams = payload.teams ?? [];
  const players = payload.players ?? [];
  const matches = payload.matches ?? [];
  const innings = payload.innings ?? [];
  const balls = payload.balls ?? [];
  const scoutingNotes = payload.scoutingNotes ?? [];

  const analytics = buildTeamPortalDataset({
    targetTeamId: payload.effectiveTeamId,
    teams,
    players,
    matches,
    innings,
    balls,
  });

  return NextResponse.json({
    ok: true,
    user,
    effectiveTeamId: payload.effectiveTeamId,
    analytics,
    scoutingNotes,
  });
}
