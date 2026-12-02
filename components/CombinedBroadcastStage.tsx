"use client";

import CameraStageView from "@/components/CameraStageView";
import BroadcastOverlayView from "@/components/BroadcastOverlayView";
import type { AuctionOutcome } from "@/components/AuctionOutcomeOverlay";
import type {
  AuctionSettings,
  AuctionState,
  Bid,
  BroadcastSettings,
  CameraBroadcastConfig,
  CameraSlotNumber,
  CameraSlotState,
  Player,
  Team,
} from "@/types";

interface CombinedBroadcastStageProps {
  broadcastSettings: BroadcastSettings;
  auctionState: AuctionState | null;
  auctionSettings: AuctionSettings | null;
  currentPlayer: Player | null;
  bids: Bid[];
  teams: Team[];
  allPlayers: Player[];
  outcome: AuctionOutcome | null;
  cameraSlots: CameraSlotState[];
  cameraConfig: CameraBroadcastConfig | null;
  streams: Partial<Record<CameraSlotNumber, MediaStream>>;
  forceMuteAll?: boolean;
  showCameraLabels?: boolean;
  transparentOffline?: boolean;
  overlayOnly?: boolean;
}

export default function CombinedBroadcastStage({
  broadcastSettings,
  auctionState,
  auctionSettings,
  currentPlayer,
  bids,
  teams,
  allPlayers,
  outcome,
  cameraSlots,
  cameraConfig,
  streams,
  forceMuteAll = true,
  showCameraLabels = false,
  transparentOffline = false,
  overlayOnly = false,
}: CombinedBroadcastStageProps) {
  return (
    <div
      className="relative w-full h-full overflow-hidden"
      style={{ backgroundColor: "rgba(0, 0, 0, 0)" }}
    >
      {/* Layer 1 (Bottom): Active WebRTC Camera / Layout */}
      {!overlayOnly && cameraConfig && (
        <div className="absolute inset-0 z-0">
          <CameraStageView
            slots={cameraSlots}
            config={cameraConfig}
            streams={streams}
            forceMuteAll={forceMuteAll}
            showLabels={showCameraLabels}
            transparentOffline={transparentOffline}
          />
        </div>
      )}

      {/* Layer 2 (Top): TCL Auction Graphics & SOLD/UNSOLD Directly Overlaid */}
      <div className="absolute inset-0 z-10 pointer-events-none">
        <BroadcastOverlayView
          broadcastSettings={broadcastSettings}
          auctionState={auctionState}
          auctionSettings={auctionSettings}
          currentPlayer={currentPlayer}
          bids={bids}
          teams={teams}
          allPlayers={allPlayers}
          outcome={outcome}
        />
      </div>
    </div>
  );
}
