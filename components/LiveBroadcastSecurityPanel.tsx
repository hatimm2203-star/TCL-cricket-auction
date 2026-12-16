"use client";

import { useCallback, useEffect, useState } from "react";
import clsx from "clsx";
import { toast } from "sonner";
import {
  Ban,
  Check,
  Copy,
  KeyRound,
  RefreshCw,
  Shield,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import { getSession } from "@/lib/session";
import type { BroadcastSecurityStatus } from "@/types";

export default function LiveBroadcastSecurityPanel() {
  const [status, setStatus] = useState<BroadcastSecurityStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordFeedback, setPasswordFeedback] = useState<{
    type: "error" | "success";
    message: string;
  } | null>(null);
  const [savingPassword, setSavingPassword] = useState(false);

  const [updatingToggles, setUpdatingToggles] = useState(false);
  const [obsBusy, setObsBusy] = useState(false);
  const [issuedObsUrl, setIssuedObsUrl] = useState<string | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);

  const fetchSecurityStatus = useCallback(async () => {
    const adminToken = getSession()?.adminToken;
    if (!adminToken) {
      setAuthError("Admin session token missing. Log out and sign back in as Admin.");
      setLoading(false);
      return;
    }

    const { data, error } = await supabase.rpc("get_broadcast_security_status", {
      p_admin_token: adminToken,
    });

    if (error || data?.error) {
      setAuthError(
        data?.error || error?.message || "Failed to load broadcast security settings"
      );
      setLoading(false);
      return;
    }

    setAuthError(null);
    setStatus(data as BroadcastSecurityStatus);
    setLoading(false);
  }, []);

  useEffect(() => {
    fetchSecurityStatus();
  }, [fetchSecurityStatus]);

  const handleToggleUpdate = async (
    nextProtection: boolean,
    nextObsEnabled: boolean
  ) => {
    const adminToken = getSession()?.adminToken;
    if (!adminToken || updatingToggles) return;
    setUpdatingToggles(true);
    try {
      const { data, error } = await supabase.rpc("update_broadcast_security_toggles", {
        p_admin_token: adminToken,
        p_password_protection_enabled: nextProtection,
        p_obs_access_enabled: nextObsEnabled,
      });

      if (error || data?.error) {
        toast.error(data?.error || error?.message || "Failed to update broadcast toggles");
        return;
      }

      toast.success("Broadcast security toggles saved");
      await fetchSecurityStatus();
    } finally {
      setUpdatingToggles(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordFeedback(null);

    const adminToken = getSession()?.adminToken;
    if (!adminToken) {
      setPasswordFeedback({
        type: "error",
        message: "Admin session expired. Sign back in as Admin.",
      });
      return;
    }

    if (status?.has_password && !currentPassword) {
      setPasswordFeedback({
        type: "error",
        message: "Please enter your current broadcast password.",
      });
      return;
    }

    if (newPassword.trim().length < 6) {
      setPasswordFeedback({
        type: "error",
        message: "New password must be at least 6 characters.",
      });
      return;
    }

    if (newPassword !== confirmPassword) {
      setPasswordFeedback({
        type: "error",
        message: "New password and confirmation do not match.",
      });
      return;
    }

    setSavingPassword(true);
    try {
      const { data, error } = await supabase.rpc("change_broadcast_password", {
        p_admin_token: adminToken,
        p_current_password: currentPassword,
        p_new_password: newPassword,
      });

      if (error || data?.error) {
        const msg = data?.error || error?.message || "Failed to update broadcast password";
        setPasswordFeedback({ type: "error", message: msg });
        toast.error(msg);
        return;
      }

      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      const successMsg = status?.has_password
        ? "Broadcast password changed successfully. Previous broadcast sessions were invalidated."
        : "Broadcast password created and saved securely.";
      setPasswordFeedback({ type: "success", message: successMsg });
      toast.success(successMsg);
      await fetchSecurityStatus();
    } finally {
      setSavingPassword(false);
    }
  };

  const handleRegenerateObsToken = async () => {
    const adminToken = getSession()?.adminToken;
    if (!adminToken || obsBusy) return;

    if (
      status?.has_obs_token &&
      !confirm(
        "Regenerating the OBS Overlay Access Token will immediately invalidate the previous OBS URL. Continue?"
      )
    ) {
      return;
    }

    setObsBusy(true);
    try {
      const { data, error } = await supabase.rpc("regenerate_obs_overlay_token", {
        p_admin_token: adminToken,
      });

      if (error || data?.error || !data?.token) {
        toast.error(
          data?.error || error?.message || "Failed to generate OBS overlay token"
        );
        return;
      }

      const origin = typeof window !== "undefined" ? window.location.origin : "";
      setIssuedObsUrl(`${origin}/live/final-output?token=${data.token}`);
      setCopiedUrl(false);
      toast.success("New OBS Broadcast Access Token issued — copy your URL now");
      await fetchSecurityStatus();
    } finally {
      setObsBusy(false);
    }
  };

  const handleRevokeObsAccess = async () => {
    const adminToken = getSession()?.adminToken;
    if (!adminToken || obsBusy) return;
    if (
      !confirm(
        "Revoke OBS Overlay Access immediately? Any connected OBS Browser Source will lose access."
      )
    ) {
      return;
    }

    setObsBusy(true);
    try {
      const { data, error } = await supabase.rpc("revoke_obs_overlay_token", {
        p_admin_token: adminToken,
      });

      if (error || data?.error) {
        toast.error(data?.error || error?.message || "Failed to revoke OBS access");
        return;
      }

      setIssuedObsUrl(null);
      toast.success("OBS Overlay Access revoked");
      await fetchSecurityStatus();
    } finally {
      setObsBusy(false);
    }
  };

  const handleCopyObsUrl = async () => {
    if (!issuedObsUrl) return;
    await navigator.clipboard.writeText(issuedObsUrl);
    setCopiedUrl(true);
    toast.success("OBS Overlay URL copied to clipboard");
    setTimeout(() => setCopiedUrl(false), 2500);
  };

  return (
    <section className="bg-surface-card border border-amber-400/50 border-t-4 border-t-amber-400 rounded-xl p-6 space-y-6 shadow-[0_4px_20px_rgba(245,158,11,0.08)]">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h3 className="font-display text-xl tracking-wider text-amber-600 flex items-center gap-2">
            <Shield size={20} className="text-amber-500" /> LIVE BROADCAST &amp; OBS SECURITY
          </h3>
          <p className="text-xs text-txt-secondary mt-1">
            Protect the Live Broadcast Control Room with a hashed password and manage separate revocable OBS Overlay access tokens.
          </p>
        </div>

        {status && (
          <div className="flex items-center gap-2 flex-wrap">
            <span
              className={clsx(
                "px-2.5 py-1 rounded-full text-xs font-semibold flex items-center gap-1",
                status.password_protection_enabled
                  ? "bg-accent-green/15 text-accent-green"
                  : "bg-yellow-500/15 text-yellow-400"
              )}
            >
              {status.password_protection_enabled ? (
                <ShieldCheck size={13} />
              ) : (
                <ShieldAlert size={13} />
              )}
              Protection: {status.password_protection_enabled ? "ON" : "OFF"}
            </span>
            <span
              className={clsx(
                "px-2.5 py-1 rounded-full text-xs font-semibold",
                status.obs_access_enabled && status.has_obs_token
                  ? "bg-accent-blue/15 text-accent-blue"
                  : "bg-accent-red/15 text-accent-red"
              )}
            >
              OBS Overlay:{" "}
              {status.obs_access_enabled && status.has_obs_token
                ? "Enabled"
                : "Disabled"}
            </span>
          </div>
        )}
      </div>

      {loading ? (
        <p className="text-xs text-txt-secondary font-mono">
          Loading broadcast security status...
        </p>
      ) : authError ? (
        <div className="rounded-lg bg-accent-red/10 border border-accent-red/40 p-4 text-xs text-red-300">
          {authError}
        </div>
      ) : status ? (
        <>
          {/* Broadcast Security Status Summary */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="rounded-lg bg-surface-secondary/60 border border-border p-3.5">
              <p className="text-[11px] uppercase tracking-wider text-txt-secondary">
                Broadcast Password
              </p>
              <p className="text-sm font-semibold text-txt-primary mt-1">
                {status.has_password ? "Configured (Hashed)" : "Not Set Yet"}
              </p>
              {status.password_updated_at && (
                <p className="text-[10px] text-txt-secondary mt-0.5">
                  Updated {new Date(status.password_updated_at).toLocaleString()}
                </p>
              )}
            </div>

            <div className="rounded-lg bg-surface-secondary/60 border border-border p-3.5">
              <p className="text-[11px] uppercase tracking-wider text-txt-secondary">
                Broadcast Password Protection
              </p>
              <div className="flex items-center justify-between mt-1.5">
                <span className="text-sm font-semibold">
                  {status.password_protection_enabled ? "ON" : "OFF"}
                </span>
                <button
                  type="button"
                  disabled={updatingToggles}
                  onClick={() =>
                    handleToggleUpdate(
                      !status.password_protection_enabled,
                      status.obs_access_enabled
                    )
                  }
                  className={clsx(
                    "w-11 h-6 rounded-full transition-colors relative disabled:opacity-50",
                    status.password_protection_enabled ? "bg-accent-green" : "bg-border"
                  )}
                >
                  <span
                    className={clsx(
                      "absolute top-0.5 w-5 h-5 rounded-full bg-white transition-transform",
                      status.password_protection_enabled
                        ? "left-[1.375rem]"
                        : "left-0.5"
                    )}
                  />
                </button>
              </div>
            </div>

            <div className="rounded-lg bg-surface-secondary/60 border border-border p-3.5">
              <p className="text-[11px] uppercase tracking-wider text-txt-secondary">
                OBS Overlay Access
              </p>
              <div className="flex items-center justify-between mt-1.5">
                <span className="text-sm font-semibold">
                  {status.obs_access_enabled ? "Enabled" : "Disabled"}
                </span>
                <button
                  type="button"
                  disabled={updatingToggles}
                  onClick={() =>
                    handleToggleUpdate(
                      status.password_protection_enabled,
                      !status.obs_access_enabled
                    )
                  }
                  className={clsx(
                    "w-11 h-6 rounded-full transition-colors relative disabled:opacity-50",
                    status.obs_access_enabled ? "bg-accent-blue" : "bg-border"
                  )}
                >
                  <span
                    className={clsx(
                      "absolute top-0.5 w-5 h-5 rounded-full bg-white transition-transform",
                      status.obs_access_enabled ? "left-[1.375rem]" : "left-0.5"
                    )}
                  />
                </button>
              </div>
              <p className="text-[10px] text-txt-secondary font-mono mt-1">
                {status.has_obs_token
                  ? `Token active (...${status.obs_token_hint ?? "****"})`
                  : "No active OBS token"}
              </p>
            </div>
          </div>

          {/* OBS Overlay Access Token Controls */}
          <div className="rounded-xl bg-surface-secondary/50 border border-border p-4 space-y-3">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div>
                <h4 className="font-display text-base tracking-wider text-txt-primary">
                  OBS OVERLAY ACCESS CONTROL
                </h4>
                <p className="text-xs text-txt-secondary">
                  Separate from the broadcast password. Copy the URL into OBS Browser Source; regenerate or revoke anytime.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={obsBusy}
                  onClick={handleRegenerateObsToken}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-accent-blue hover:bg-accent-blue/80 text-white text-xs font-semibold transition-colors disabled:opacity-50"
                >
                  <RefreshCw size={13} />
                  {status.has_obs_token
                    ? "Regenerate Overlay Access Token"
                    : "Generate Overlay Access Token"}
                </button>
                {status.has_obs_token && (
                  <button
                    type="button"
                    disabled={obsBusy}
                    onClick={handleRevokeObsAccess}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-accent-red/50 bg-accent-red/15 text-accent-red hover:bg-accent-red/25 text-xs font-semibold transition-colors disabled:opacity-50"
                  >
                    <Ban size={13} /> Revoke Overlay Access
                  </button>
                )}
              </div>
            </div>

            {issuedObsUrl && (
              <div className="rounded-lg bg-surface-primary border border-gold/40 p-3 space-y-2">
                <p className="text-[11px] font-semibold text-gold">
                  One-Link Final OBS Broadcast URL (Cameras + Overlay Combined, 1920×1080 — copy now):
                </p>
                <div className="flex items-center gap-2">
                  <input
                    readOnly
                    value={issuedObsUrl}
                    className="flex-1 px-3 py-1.5 bg-surface-secondary border border-border rounded text-xs font-mono text-txt-primary select-all"
                  />
                  <button
                    type="button"
                    onClick={handleCopyObsUrl}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-gold hover:bg-gold-dim text-surface-primary text-xs font-semibold transition-colors shrink-0"
                  >
                    {copiedUrl ? <Check size={13} /> : <Copy size={13} />}
                    {copiedUrl ? "Copied" : "Copy URL"}
                  </button>
                </div>
                <p className="text-[11px] text-txt-secondary">
                  Need overlay-only without cameras? Replace <code className="text-gold">/live/final-output</code> with <code className="text-gold">/overlay</code> using the same token.
                </p>
              </div>
            )}
          </div>

          {/* Change Broadcast Password Form */}
          <form
            onSubmit={handleChangePassword}
            className="pt-4 border-t border-border/60 space-y-4"
          >
            <div className="flex items-center gap-2">
              <KeyRound size={16} className="text-gold" />
              <h4 className="font-display text-lg tracking-wider">
                {status.has_password
                  ? "CHANGE BROADCAST PASSWORD"
                  : "SET BROADCAST PASSWORD"}
              </h4>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs text-txt-secondary mb-1">
                  Current Password
                </label>
                <input
                  type="password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  disabled={!status.has_password}
                  placeholder={
                    status.has_password
                      ? "Enter current password"
                      : "Initial setup (not required)"
                  }
                  className="w-full px-3 py-2 bg-surface-secondary border border-border rounded-lg text-sm font-mono text-txt-primary focus:outline-none focus:border-gold disabled:opacity-50"
                />
              </div>

              <div>
                <label className="block text-xs text-txt-secondary mb-1">
                  New Password *
                </label>
                <input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Min 6 characters"
                  required
                  className="w-full px-3 py-2 bg-surface-secondary border border-border rounded-lg text-sm font-mono text-txt-primary focus:outline-none focus:border-gold"
                />
              </div>

              <div>
                <label className="block text-xs text-txt-secondary mb-1">
                  Confirm New Password *
                </label>
                <input
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Confirm new password"
                  required
                  className="w-full px-3 py-2 bg-surface-secondary border border-border rounded-lg text-sm font-mono text-txt-primary focus:outline-none focus:border-gold"
                />
              </div>
            </div>

            {passwordFeedback && (
              <div
                className={clsx(
                  "rounded-lg px-3.5 py-2.5 text-xs border",
                  passwordFeedback.type === "error"
                    ? "bg-accent-red/10 border-accent-red/40 text-red-300"
                    : "bg-accent-green/10 border-accent-green/40 text-accent-green"
                )}
              >
                {passwordFeedback.message}
              </div>
            )}

            <button
              type="submit"
              disabled={savingPassword || !newPassword || !confirmPassword}
              className="px-5 py-2.5 bg-gold hover:bg-gold-dim text-surface-primary font-display tracking-wider rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {savingPassword
                ? "SAVING..."
                : status.has_password
                  ? "CHANGE PASSWORD"
                  : "SET BROADCAST PASSWORD"}
            </button>
          </form>
        </>
      ) : null}
    </section>
  );
}
