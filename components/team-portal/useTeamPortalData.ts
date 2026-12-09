"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { PortalSessionUser, ScoutingNote } from "@/types";
import type { TeamStrengthSummary, MatchupRow } from "@/lib/teamPortalAnalytics";

export interface TeamPortalPayload {
  user: PortalSessionUser;
  effectiveTeamId: string;
  analytics: {
    myTeam: TeamStrengthSummary | null;
    opponents: TeamStrengthSummary[];
    pointsTable: {
      teamId: string;
      teamName: string;
      primaryColor: string;
      played: number;
      won: number;
      lost: number;
      tiedOrNr: number;
      points: number;
      nrr: number;
    }[];
    matchups: MatchupRow[];
    tournamentBallCount: number;
    tournamentMatchCount: number;
  };
  scoutingNotes: ScoutingNote[];
}

export function useTeamPortalData(selectedTeamOverride?: string | null) {
  const router = useRouter();
  const [data, setData] = useState<TeamPortalPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = selectedTeamOverride
        ? `?teamId=${encodeURIComponent(selectedTeamOverride)}`
        : "";
      const res = await fetch(`/api/team/overview${qs}`, {
        cache: "no-store",
      });

      if (res.status === 401) {
        router.replace("/team/login");
        return;
      }
      if (res.status === 403) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        if (body.error?.toLowerCase().includes("admin")) {
          router.replace("/auction/admin");
        } else {
          router.replace("/team/unauthorized");
        }
        return;
      }
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        setError(body.error || "Unable to load team portal data");
        return;
      }

      const payload = (await res.json()) as TeamPortalPayload;
      setData(payload);
    } catch {
      setError("Network error while loading team portal");
    } finally {
      setLoading(false);
    }
  }, [router, selectedTeamOverride]);

  useEffect(() => {
    load();
  }, [load]);

  return { data, loading, error, reload: load };
}
