import * as authCam from "@/lib/rpc/authBroadcastCamera";
import * as scoring from "@/lib/rpc/scoringRpc";
import * as auctionPortal from "@/lib/rpc/auctionPortalRpc";

type RpcArgs = Record<string, unknown>;
type RpcHandler = (args: RpcArgs) => Promise<unknown>;

const RPC_REGISTRY: Record<string, RpcHandler> = {
  // Auth & Security
  verify_admin_login: authCam.verifyAdminLogin,
  verify_scoring_login: authCam.verifyScoringLogin,
  verify_scoring_session: authCam.verifyScoringSession,
  get_broadcast_gate_status: authCam.getBroadcastGateStatus,
  verify_broadcast_password: authCam.verifyBroadcastPassword,
  verify_broadcast_session: authCam.verifyBroadcastSession,
  get_broadcast_control_settings: authCam.getBroadcastControlSettings,
  get_broadcast_security_status: authCam.getBroadcastSecurityStatus,
  update_broadcast_security_toggles: authCam.updateBroadcastSecurityToggles,
  change_broadcast_password: authCam.changeBroadcastPassword,
  regenerate_obs_overlay_token: authCam.regenerateObsOverlayToken,
  revoke_obs_overlay_token: authCam.revokeObsOverlayToken,
  get_obs_overlay_payload: authCam.getObsOverlayPayload,
  update_broadcast_settings: authCam.updateBroadcastSettings,
  get_ground_display_settings: authCam.getGroundDisplaySettings,
  get_tcl_rule_config: authCam.getTclRuleConfig,
  update_tcl_rule_config: authCam.updateTclRuleConfig,
  update_scorer_passcode: authCam.updateScorerPasscode,

  // Camera Studio & OBS Multi-Cam
  get_camera_studio_state: authCam.getCameraStudioState,
  get_live_camera_control_state: authCam.getLiveCameraControlState,
  get_obs_camera_output_state: authCam.getObsCameraOutputState,
  get_obs_final_output_state: authCam.getObsFinalOutputState,
  issue_camera_qr_token: authCam.issueCameraQrToken,
  revoke_camera_slot_session: authCam.revokeCameraSlotSession,
  validate_camera_connect_token: authCam.validateCameraConnectToken,
  claim_camera_slot: authCam.claimCameraSlot,
  heartbeat_camera_slot: authCam.heartbeatCameraSlot,
  release_camera_slot: authCam.releaseCameraSlot,
  update_camera_slot_settings: authCam.updateCameraSlotSettings,
  update_camera_assignments: authCam.updateCameraAssignments,
  update_camera_ice_config: authCam.updateCameraIceConfig,
  regenerate_obs_camera_token: authCam.regenerateObsCameraToken,
  revoke_obs_camera_token: authCam.revokeObsCameraToken,
  update_live_camera_control: authCam.updateLiveCameraControl,

  // TCL Cricket Scoring Engine
  scoring_upsert_fixture: scoring.scoringUpsertFixture,
  scoring_delete_fixture: scoring.scoringDeleteFixture,
  scoring_set_broadcast_match: scoring.scoringSetBroadcastMatch,
  scoring_start_match_innings: scoring.scoringStartMatchInnings,
  scoring_set_active_players: scoring.scoringSetActivePlayers,
  scoring_quick_add_player: scoring.scoringQuickAddPlayer,
  scoring_record_ball: scoring.scoringRecordBall,
  scoring_undo_last_ball: scoring.scoringUndoLastBall,
  scoring_edit_ball: scoring.scoringEditBall,
  scoring_get_audit_logs: scoring.scoringGetAuditLogs,
  scoring_end_innings: scoring.scoringEndInnings,
  scoring_complete_match: scoring.scoringCompleteMatch,
  scoring_reset_match: scoring.scoringResetMatch,

  // Auction & Team Management
  get_team_max_bid: auctionPortal.getTeamMaxBid,
  place_bid: auctionPortal.placeBid,
  advance_auction_round: auctionPortal.advanceAuctionRound,
  start_unsold_round: auctionPortal.startUnsoldRound,
  complete_auction: auctionPortal.completeAuction,
  randomize_tcl_queue: auctionPortal.randomizeTclQueue,
  release_player_from_team: auctionPortal.releasePlayerFromTeam,
  admin_add_player_to_team: auctionPortal.adminAddPlayerToTeam,
  admin_adjust_team_funds: auctionPortal.adminAdjustTeamFunds,
  admin_remove_player: auctionPortal.adminRemovePlayer,

  // Portal & Scouting
  portal_login: auctionPortal.portalLogin,
  portal_logout: auctionPortal.portalLogout,
  portal_verify_session: auctionPortal.portalVerifySession,
  admin_list_portal_users: auctionPortal.adminListPortalUsers,
  admin_create_portal_user: auctionPortal.adminCreatePortalUser,
  admin_update_portal_user: auctionPortal.adminUpdatePortalUser,
  admin_delete_portal_user: auctionPortal.adminDeletePortalUser,
  team_get_portal_data: auctionPortal.teamGetPortalData,
  team_list_scouting_notes: auctionPortal.teamListScoutingNotes,
  team_upsert_scouting_note: auctionPortal.teamUpsertScoutingNote,
  team_delete_scouting_note: auctionPortal.teamDeleteScoutingNote,
};

export async function executeFirebaseRpc(
  name: string,
  args: RpcArgs = {}
): Promise<{ data: unknown; error: { message: string } | null }> {
  const handler = RPC_REGISTRY[name];
  if (!handler) {
    return { data: null, error: { message: `Unknown RPC function: ${name}` } };
  }
  try {
    const data = await handler(args ?? {});
    return { data, error: null };
  } catch (err) {
    return {
      data: null,
      error: { message: err instanceof Error ? err.message : `RPC ${name} failed` },
    };
  }
}
