-- =============================================================================
-- TCL Team Portal & Role-Based Access Control (Additive Migration)
-- Executed on Supabase project qrkzabkialivypqaypiz without modifying or
-- deleting any existing auction/broadcast/camera/scoring tables.
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- See applied Supabase migrations:
--   1. add_team_portal_rbac_and_scouting_notes
--   2. refine_portal_login_and_data_rpc
--   3. fix_admin_list_portal_users_order_by
-- Tables added (all RLS-enabled & REVOKE ALL FROM anon, authenticated):
--   - public.portal_users
--   - public.portal_sessions
--   - public.team_scouting_notes (with team_scouting_notes_isolation_policy)
-- RPCs added:
--   - public._resolve_portal_session(p_session_token)
--   - public.portal_login(p_username, p_password)
--   - public.portal_verify_session(p_session_token)
--   - public.portal_logout(p_session_token)
--   - public._verify_team_admin_actor(p_session_token, p_admin_token)
--   - public.admin_list_portal_users(...)
--   - public.admin_create_portal_user(...)
--   - public.admin_update_portal_user(...)
--   - public.admin_delete_portal_user(...)
--   - public.team_get_portal_data(p_session_token, p_team_id_override)
--   - public.team_list_scouting_notes(p_session_token, p_target_team_id, p_owner_team_override)
--   - public.team_upsert_scouting_note(...)
--   - public.team_delete_scouting_note(p_session_token, p_note_id)
