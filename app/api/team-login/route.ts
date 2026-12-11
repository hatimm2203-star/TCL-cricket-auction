import { NextResponse } from "next/server";
import { supabase } from "@/lib/supabase";
import { upsertTeamActivityRecord } from "@/lib/teamActivity";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      teamId?: string;
      passcode?: string;
      deviceLabel?: string;
    };

    const teamId = (body.teamId ?? "").trim();
    const passcode = (body.passcode ?? "").trim();

    if (!teamId || !passcode) {
      return NextResponse.json(
        { valid: false, error: "Select your team and enter passcode" },
        { status: 400 }
      );
    }

    const { data: team, error } = await supabase
      .from("teams")
      .select("id, name, primary_color, budget, budget_remaining, captain_name, logo_url, passcode")
      .eq("id", teamId)
      .maybeSingle();

    if (error || !team) {
      return NextResponse.json({ valid: false, error: "Team not found" }, { status: 404 });
    }

    if (team.passcode !== passcode) {
      return NextResponse.json({ valid: false, error: "Incorrect team passcode" }, { status: 401 });
    }

    await upsertTeamActivityRecord({
      teamId: team.id,
      teamName: team.name,
      currentTab: "My Team & Squad",
      currentView: "Signed in to Team Portal",
      action: "Signed in",
      detail: "Entered dedicated /team stats portal",
      online: true,
      deviceLabel: body.deviceLabel,
      resetSession: true,
    });

    const { passcode: _omitted, ...safeTeam } = team;
    void _omitted;

    return NextResponse.json({ valid: true, team: safeTeam });
  } catch (err) {
    return NextResponse.json(
      { valid: false, error: err instanceof Error ? err.message : "Login failed" },
      { status: 500 }
    );
  }
}
