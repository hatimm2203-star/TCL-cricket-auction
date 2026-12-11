import { NextResponse } from "next/server";
import { upsertTeamActivityRecord } from "@/lib/teamActivity";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      teamId?: string;
      teamName?: string;
      currentTab?: string;
      currentView?: string;
      action?: string;
      detail?: string;
      online?: boolean;
      deviceLabel?: string;
    };

    if (!body?.teamId || !body?.teamName) {
      return NextResponse.json({ ok: false, error: "Missing team info" }, { status: 400 });
    }

    await upsertTeamActivityRecord({
      teamId: body.teamId,
      teamName: body.teamName,
      currentTab: body.currentTab || "My Team",
      currentView: body.currentView || "Team Portal",
      action: body.action,
      detail: body.detail,
      online: body.online,
      deviceLabel: body.deviceLabel,
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Failed to log activity" },
      { status: 500 }
    );
  }
}
