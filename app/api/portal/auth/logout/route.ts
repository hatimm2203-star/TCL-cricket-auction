import { NextRequest, NextResponse } from "next/server";
import { supabase } from "@/lib/supabase";
import { PORTAL_COOKIE_NAME } from "@/lib/portalAuth";

export async function POST(req: NextRequest) {
  const token = req.cookies.get(PORTAL_COOKIE_NAME)?.value ?? null;

  if (token) {
    try {
      await supabase.rpc("portal_logout", { p_session_token: token });
    } catch {
      // Clear cookie even if RPC fails
    }
  }

  const res = NextResponse.json({ ok: true });
  res.cookies.set(PORTAL_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: process.env.NODE_ENV === "production",
    maxAge: 0,
  });
  return res;
}
