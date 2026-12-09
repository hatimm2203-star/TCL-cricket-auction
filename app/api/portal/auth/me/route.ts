import { NextResponse } from "next/server";
import { getDefaultRouteForRole, getServerPortalSession } from "@/lib/portalAuth";

export async function GET() {
  const { user } = await getServerPortalSession();
  if (!user) {
    return NextResponse.json({ authenticated: false }, { status: 401 });
  }
  return NextResponse.json({
    authenticated: true,
    user,
    defaultRoute: getDefaultRouteForRole(user),
  });
}
