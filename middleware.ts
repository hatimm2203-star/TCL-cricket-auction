import { NextRequest, NextResponse } from "next/server";
import {
  canAdminAccessPath,
  isTeamPortalRole,
  PORTAL_COOKIE_NAME,
  verifySessionTokenRemote,
} from "@/lib/portalAuth";

const ADMIN_ROUTE_PREFIXES = [
  "/admin",
  "/auction/admin",
  "/auction/auctioneer",
  "/broadcast",
  "/camera-studio",
  "/scoring",
];

const ADMIN_API_PREFIXES = ["/api/admin", "/api/broadcast-ai"];

function isAdminPath(pathname: string): boolean {
  return ADMIN_ROUTE_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

function isAdminApiPath(pathname: string): boolean {
  return ADMIN_API_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

export async function middleware(req: NextRequest) {
  const { pathname, searchParams } = req.nextUrl;

  // Never interfere with static internals or OBS/Camera Connect public token endpoints
  if (
    pathname.startsWith("/_next") ||
    pathname.startsWith("/api/portal/auth") ||
    pathname.startsWith("/overlay") ||
    pathname.startsWith("/live/") ||
    pathname.startsWith("/camera/connect")
  ) {
    return NextResponse.next();
  }

  const token = req.cookies.get(PORTAL_COOKIE_NAME)?.value ?? null;
  const session = token ? await verifySessionTokenRemote(token) : { valid: false };
  const user = session.valid ? session.user : null;

  // 1. Protect Team Portal APIs (/api/team/*)
  if (pathname.startsWith("/api/team")) {
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (user.role === "player" && !user.isAuthorized) {
      return NextResponse.json({ error: "Access denied" }, { status: 403 });
    }
    if (user.role === "admin") {
      return NextResponse.json(
        { error: "Admin accounts use Main Admin Portal" },
        { status: 403 }
      );
    }
    // Enforce team isolation for any ?teamId= parameter
    const requestedTeamId = searchParams.get("teamId");
    if (
      requestedTeamId &&
      isTeamPortalRole(user.role) &&
      requestedTeamId !== user.teamId
    ) {
      return NextResponse.json(
        { error: "Forbidden: cross-team access is blocked" },
        { status: 403 }
      );
    }
    return NextResponse.next();
  }

  // 2. Protect Team Portal pages (/team, /team/*)
  if (pathname === "/team" || pathname.startsWith("/team/")) {
    if (pathname === "/team/login" || pathname === "/team/unauthorized") {
      // If already signed in and visiting /team/login, redirect to their portal
      if (pathname === "/team/login" && user) {
        if (user.role === "super_admin" || user.role === "admin") {
          return NextResponse.redirect(new URL("/auction/admin", req.url));
        }
        if (user.role === "player" && !user.isAuthorized) {
          return NextResponse.redirect(new URL("/team/unauthorized", req.url));
        }
        return NextResponse.redirect(new URL("/team", req.url));
      }
      return NextResponse.next();
    }

    if (!user) {
      const loginUrl = new URL("/team/login", req.url);
      loginUrl.searchParams.set("next", pathname);
      return NextResponse.redirect(loginUrl);
    }

    if (user.role === "player" && !user.isAuthorized) {
      return NextResponse.redirect(new URL("/team/unauthorized", req.url));
    }

    if (user.role === "admin") {
      return NextResponse.redirect(new URL("/auction/admin", req.url));
    }

    // Strip/reject cross-team URL query tampering for team accounts
    const requestedTeamId = searchParams.get("teamId");
    if (
      requestedTeamId &&
      isTeamPortalRole(user.role) &&
      requestedTeamId !== user.teamId
    ) {
      return NextResponse.redirect(new URL("/team", req.url));
    }

    return NextResponse.next();
  }

  // 3. Strictly block logged-in Team accounts from accessing Admin URLs or Admin APIs
  if (user && isTeamPortalRole(user.role)) {
    if (isAdminApiPath(pathname)) {
      return NextResponse.json(
        { error: "Forbidden: team accounts cannot access admin APIs" },
        { status: 403 }
      );
    }
    if (isAdminPath(pathname)) {
      const dest =
        user.role === "player" && !user.isAuthorized
          ? "/team/unauthorized"
          : "/team";
      return NextResponse.redirect(new URL(dest, req.url));
    }
  }

  // 4. For logged-in Admin accounts, enforce granular admin permissions
  if (user && user.role === "admin") {
    if (isAdminApiPath(pathname) && !canAdminAccessPath(user, pathname)) {
      return NextResponse.json(
        { error: "Forbidden: missing required admin permission" },
        { status: 403 }
      );
    }
    if (isAdminPath(pathname) && !canAdminAccessPath(user, pathname)) {
      return NextResponse.redirect(new URL("/auction/admin", req.url));
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/team/:path*",
    "/api/team/:path*",
    "/api/admin/:path*",
    "/api/broadcast-ai",
    "/admin/:path*",
    "/auction/admin/:path*",
    "/auction/auctioneer/:path*",
    "/broadcast/:path*",
    "/camera-studio/:path*",
    "/scoring/:path*",
  ],
};
