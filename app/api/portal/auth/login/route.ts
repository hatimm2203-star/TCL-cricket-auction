import { NextRequest, NextResponse } from "next/server";
import { supabase } from "@/lib/supabase";
import {
  getDefaultRouteForRole,
  PORTAL_COOKIE_MAX_AGE_SECONDS,
  PORTAL_COOKIE_NAME,
} from "@/lib/portalAuth";
import type { PortalSessionUser } from "@/types";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => ({}))) as {
      username?: string;
      password?: string;
    };

    const username = typeof body.username === "string" ? body.username.trim() : "";
    const password = typeof body.password === "string" ? body.password : "";

    if (!username || !password) {
      return NextResponse.json(
        { error: "Username and password are required" },
        { status: 400 }
      );
    }

    const { data, error } = await supabase.rpc("portal_login", {
      p_username: username,
      p_password: password,
    });

    if (error) {
      return NextResponse.json(
        { error: error.message || "Authentication error" },
        { status: 500 }
      );
    }

    const result = data as {
      valid?: boolean;
      reason?: string;
      error?: string;
      session_token?: string;
      user?: PortalSessionUser;
      legacy_tokens?: {
        adminToken?: string | null;
        broadcastToken?: string | null;
        scoringToken?: string | null;
      };
    };

    if (!result?.valid || !result.session_token || !result.user) {
      const status =
        result?.reason === "unauthorized" || result?.reason === "inactive" ? 403 : 401;
      return NextResponse.json(
        {
          error: result?.error || "Invalid username or password",
          reason: result?.reason || "invalid_credentials",
        },
        { status }
      );
    }

    const redirectTo = getDefaultRouteForRole(result.user);
    const isAdmin = result.user.role === "super_admin" || result.user.role === "admin";

    const res = NextResponse.json({
      ok: true,
      user: result.user,
      redirectTo,
      legacyTokens: isAdmin ? result.legacy_tokens ?? null : null,
    });

    res.cookies.set(PORTAL_COOKIE_NAME, result.session_token, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      secure: process.env.NODE_ENV === "production",
      maxAge: PORTAL_COOKIE_MAX_AGE_SECONDS,
    });

    return res;
  } catch {
    return NextResponse.json(
      { error: "Failed to process login request" },
      { status: 500 }
    );
  }
}
