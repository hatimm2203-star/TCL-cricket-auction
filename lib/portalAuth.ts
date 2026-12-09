import { cookies } from "next/headers";
import type { PortalRole, PortalSessionUser } from "@/types";

export const PORTAL_COOKIE_NAME = "tcl_portal_session";
export const PORTAL_COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24;

export function isAdminRole(role?: PortalRole | string | null): boolean {
  return role === "super_admin" || role === "admin";
}

export function isTeamPortalRole(role?: PortalRole | string | null): boolean {
  return (
    role === "team_owner" ||
    role === "captain" ||
    role === "coach" ||
    role === "player"
  );
}

export function getDefaultRouteForRole(user: PortalSessionUser): string {
  if (user.role === "super_admin" || user.role === "admin") {
    return "/auction/admin";
  }
  if (user.role === "player" && !user.isAuthorized) {
    return "/team/unauthorized";
  }
  if (isTeamPortalRole(user.role)) {
    return "/team";
  }
  return "/team/unauthorized";
}

export function canAdminAccessPath(user: PortalSessionUser, pathname: string): boolean {
  if (user.role === "super_admin") return true;
  if (user.role !== "admin") return false;
  const p = user.permissions || {};

  if (pathname.startsWith("/camera-studio")) return Boolean(p.cameras);
  if (pathname.startsWith("/broadcast") || pathname.startsWith("/api/broadcast-ai")) {
    return Boolean(p.broadcast);
  }
  if (pathname.startsWith("/scoring")) return Boolean(p.scoring);
  if (pathname.startsWith("/api/admin/team-portal")) return Boolean(p.team_access);
  if (
    pathname.startsWith("/admin") ||
    pathname.startsWith("/auction/admin") ||
    pathname.startsWith("/auction/auctioneer")
  ) {
    return Boolean(p.auction || p.team_access || p.cameras || p.broadcast || p.scoring);
  }
  return false;
}

export async function verifySessionTokenRemote(token: string): Promise<{
  valid: boolean;
  user?: PortalSessionUser;
}> {
  if (!token || token.trim().length === 0) return { valid: false };

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !supabaseAnonKey) return { valid: false };

  try {
    const res = await fetch(`${supabaseUrl}/rest/v1/rpc/portal_verify_session`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: supabaseAnonKey,
        Authorization: `Bearer ${supabaseAnonKey}`,
      },
      body: JSON.stringify({ p_session_token: token }),
      cache: "no-store",
    });
    if (!res.ok) return { valid: false };
    const data = (await res.json()) as { valid?: boolean; user?: PortalSessionUser };
    if (!data?.valid || !data?.user) return { valid: false };
    return { valid: true, user: data.user };
  } catch {
    return { valid: false };
  }
}

export async function getServerPortalSession(): Promise<{
  token: string | null;
  user: PortalSessionUser | null;
}> {
  const cookieStore = cookies();
  const token = cookieStore.get(PORTAL_COOKIE_NAME)?.value ?? null;
  if (!token) return { token: null, user: null };

  const verified = await verifySessionTokenRemote(token);
  if (!verified.valid || !verified.user) {
    return { token: null, user: null };
  }
  return { token, user: verified.user };
}
