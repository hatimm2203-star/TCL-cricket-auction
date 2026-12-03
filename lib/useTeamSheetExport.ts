"use client";

import { useState, useCallback } from "react";
import { toast } from "sonner";
import type { SavedTeamSheet } from "@/lib/savedTeams";
import {
  downloadTeamAuctionSheetPdf,
  downloadAllTeamAuctionSheetsPdf,
} from "@/lib/teamSheetPdf";

export function useTeamSheetExport(savedAt?: string | null) {
  const [downloadingTeamId, setDownloadingTeamId] = useState<string | null>(null);
  const [downloadingAll, setDownloadingAll] = useState(false);

  const exportTeamSheet = useCallback(
    async (teamSheet: SavedTeamSheet, teamIndex = 0, totalTeams = 1) => {
      if (downloadingTeamId || downloadingAll) return;
      setDownloadingTeamId(teamSheet.id);
      const toastId = toast.loading(`Preparing ${teamSheet.name} PDF sheet...`);
      try {
        await downloadTeamAuctionSheetPdf(teamSheet, {
          teamIndex,
          totalTeams,
          savedAt,
        });
        toast.success(`Downloaded ${teamSheet.name} auction sheet`, { id: toastId });
      } catch (err) {
        const message = err instanceof Error ? err.message : "Failed to generate PDF";
        toast.error(message, { id: toastId });
      } finally {
        setDownloadingTeamId(null);
      }
    },
    [downloadingTeamId, downloadingAll, savedAt]
  );

  const exportAllTeamSheets = useCallback(
    async (teamSheets: SavedTeamSheet[]) => {
      if (teamSheets.length === 0) {
        toast.error("No teams available to export");
        return;
      }
      if (downloadingTeamId || downloadingAll) return;
      setDownloadingAll(true);
      const toastId = toast.loading(
        `Generating PDF sheets for ${teamSheets.length} teams...`
      );
      try {
        await downloadAllTeamAuctionSheetsPdf(teamSheets, { savedAt });
        toast.success("Downloaded all team auction sheets (PDF)", { id: toastId });
      } catch (err) {
        const message = err instanceof Error ? err.message : "Failed to generate PDF";
        toast.error(message, { id: toastId });
      } finally {
        setDownloadingAll(false);
      }
    },
    [downloadingTeamId, downloadingAll, savedAt]
  );

  return {
    downloadingTeamId,
    downloadingAll,
    isExporting: downloadingAll || downloadingTeamId !== null,
    exportTeamSheet,
    exportAllTeamSheets,
  };
}
