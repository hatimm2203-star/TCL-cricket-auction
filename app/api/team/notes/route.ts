import { NextRequest, NextResponse } from "next/server";
import { supabase } from "@/lib/supabase";
import { getServerPortalSession, isTeamPortalRole } from "@/lib/portalAuth";

export async function GET(req: NextRequest) {
  const { token, user } = await getServerPortalSession();
  if (!token || !user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (user.role === "admin" || (user.role === "player" && !user.isAuthorized)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const ownerOverride = req.nextUrl.searchParams.get("ownerTeamId");
  if (ownerOverride && isTeamPortalRole(user.role) && ownerOverride !== user.teamId) {
    return NextResponse.json(
      { error: "Forbidden: cannot read another team's private scouting notes" },
      { status: 403 }
    );
  }

  const targetTeamId = req.nextUrl.searchParams.get("targetTeamId");

  const { data, error } = await supabase.rpc("team_list_scouting_notes", {
    p_session_token: token,
    p_target_team_id: targetTeamId || null,
    p_owner_team_override:
      user.role === "super_admin" && ownerOverride ? ownerOverride : null,
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  const result = data as { ok?: boolean; error?: string; notes?: unknown[] };
  if (!result?.ok) {
    return NextResponse.json({ error: result?.error || "Forbidden" }, { status: 403 });
  }
  return NextResponse.json({ ok: true, notes: result.notes ?? [] });
}

export async function POST(req: NextRequest) {
  const { token, user } = await getServerPortalSession();
  if (!token || !user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (user.role === "admin" || (user.role === "player" && !user.isAuthorized)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = (await req.json().catch(() => ({}))) as {
    id?: string | null;
    title?: string;
    note?: string;
    category?: string;
    targetTeamId?: string | null;
    targetPlayerId?: string | null;
    ownerTeamId?: string | null;
  };

  // Enforce strict isolation: a team role cannot spoof ownerTeamId
  if (
    body.ownerTeamId &&
    isTeamPortalRole(user.role) &&
    body.ownerTeamId !== user.teamId
  ) {
    return NextResponse.json(
      { error: "Forbidden: cannot modify another team's private notes" },
      { status: 403 }
    );
  }

  const { data, error } = await supabase.rpc("team_upsert_scouting_note", {
    p_session_token: token,
    p_title: body.title ?? "",
    p_note: body.note ?? "",
    p_category: body.category ?? "general",
    p_target_team_id: body.targetTeamId || null,
    p_target_player_id: body.targetPlayerId || null,
    p_note_id: body.id || null,
    p_owner_team_override:
      user.role === "super_admin" && body.ownerTeamId ? body.ownerTeamId : null,
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const result = data as { ok?: boolean; error?: string; id?: string };
  if (!result?.ok) {
    return NextResponse.json(
      { error: result?.error || "Unable to save note" },
      { status: 400 }
    );
  }

  return NextResponse.json({ ok: true, id: result.id });
}

export async function DELETE(req: NextRequest) {
  const { token, user } = await getServerPortalSession();
  if (!token || !user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (user.role === "admin" || (user.role === "player" && !user.isAuthorized)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const id = req.nextUrl.searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "Note id is required" }, { status: 400 });
  }

  const { data, error } = await supabase.rpc("team_delete_scouting_note", {
    p_session_token: token,
    p_note_id: id,
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const result = data as { ok?: boolean; error?: string };
  if (!result?.ok) {
    return NextResponse.json({ error: result?.error || "Not found" }, { status: 403 });
  }

  return NextResponse.json({ ok: true });
}
