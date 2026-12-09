import { NextRequest, NextResponse } from "next/server";
import { supabase } from "@/lib/supabase";
import { getServerPortalSession, isTeamPortalRole } from "@/lib/portalAuth";

async function resolveAdminActor(req: NextRequest) {
  const { token, user } = await getServerPortalSession();
  // Defense-in-depth: block team users explicitly even before RPC
  if (user && isTeamPortalRole(user.role)) {
    return { ok: false as const, status: 403, error: "Forbidden: team accounts cannot access admin APIs" };
  }

  const adminHeader = req.headers.get("x-tcl-admin-token") || null;

  if (user) {
    if (user.role === "super_admin") {
      return { ok: true as const, sessionToken: token, adminToken: adminHeader };
    }
    if (user.role === "admin" && user.permissions?.team_access) {
      return { ok: true as const, sessionToken: token, adminToken: adminHeader };
    }
    if (!adminHeader) {
      return { ok: false as const, status: 403, error: "Forbidden: insufficient admin permissions" };
    }
  }

  if (adminHeader) {
    return { ok: true as const, sessionToken: null, adminToken: adminHeader };
  }

  return { ok: false as const, status: 401, error: "Unauthorized" };
}

export async function GET(req: NextRequest) {
  const auth = await resolveAdminActor(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { data, error } = await supabase.rpc("admin_list_portal_users", {
    p_session_token: auth.sessionToken,
    p_admin_token: auth.adminToken,
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const result = data as { ok?: boolean; error?: string; users?: unknown[] };
  if (!result?.ok) {
    return NextResponse.json({ error: result?.error || "Forbidden" }, { status: 403 });
  }

  return NextResponse.json({ ok: true, users: result.users ?? [] });
}

export async function POST(req: NextRequest) {
  const auth = await resolveAdminActor(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const body = (await req.json().catch(() => ({}))) as {
    username?: string;
    displayName?: string;
    password?: string;
    role?: string;
    teamId?: string | null;
    permissions?: Record<string, boolean>;
    isAuthorized?: boolean;
  };

  const { data, error } = await supabase.rpc("admin_create_portal_user", {
    p_username: body.username ?? "",
    p_display_name: body.displayName ?? "",
    p_password: body.password ?? "",
    p_role: body.role ?? "",
    p_team_id: body.teamId || null,
    p_permissions: body.permissions ?? null,
    p_is_authorized:
      typeof body.isAuthorized === "boolean" ? body.isAuthorized : null,
    p_session_token: auth.sessionToken,
    p_admin_token: auth.adminToken,
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const result = data as { ok?: boolean; error?: string; id?: string };
  if (!result?.ok) {
    return NextResponse.json({ error: result?.error || "Failed to create user" }, { status: 400 });
  }

  return NextResponse.json({ ok: true, id: result.id });
}

export async function PATCH(req: NextRequest) {
  const auth = await resolveAdminActor(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const body = (await req.json().catch(() => ({}))) as {
    id?: string;
    displayName?: string;
    role?: string;
    teamId?: string | null;
    permissions?: Record<string, boolean>;
    isAuthorized?: boolean;
    isActive?: boolean;
    newPassword?: string;
  };

  if (!body.id) {
    return NextResponse.json({ error: "User id is required" }, { status: 400 });
  }

  const { data, error } = await supabase.rpc("admin_update_portal_user", {
    p_user_id: body.id,
    p_display_name: body.displayName ?? null,
    p_role: body.role ?? null,
    p_team_id: body.teamId ?? null,
    p_permissions: body.permissions ?? null,
    p_is_authorized:
      typeof body.isAuthorized === "boolean" ? body.isAuthorized : null,
    p_is_active: typeof body.isActive === "boolean" ? body.isActive : null,
    p_new_password: body.newPassword ?? null,
    p_session_token: auth.sessionToken,
    p_admin_token: auth.adminToken,
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const result = data as { ok?: boolean; error?: string };
  if (!result?.ok) {
    return NextResponse.json({ error: result?.error || "Failed to update user" }, { status: 400 });
  }

  return NextResponse.json({ ok: true });
}

export async function DELETE(req: NextRequest) {
  const auth = await resolveAdminActor(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const id = req.nextUrl.searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "User id is required" }, { status: 400 });
  }

  const { data, error } = await supabase.rpc("admin_delete_portal_user", {
    p_user_id: id,
    p_session_token: auth.sessionToken,
    p_admin_token: auth.adminToken,
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const result = data as { ok?: boolean; error?: string };
  if (!result?.ok) {
    return NextResponse.json({ error: result?.error || "Failed to delete user" }, { status: 400 });
  }

  return NextResponse.json({ ok: true });
}
