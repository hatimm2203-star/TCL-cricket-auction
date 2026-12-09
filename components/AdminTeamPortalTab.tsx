"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  KeyRound,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UserPlus,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { getSession } from "@/lib/session";
import type {
  AdminPermissions,
  PortalRole,
  PortalUserRecord,
  Team,
} from "@/types";

interface AdminTeamPortalTabProps {
  teams: Team[];
}

const ROLE_OPTIONS: { value: PortalRole; label: string; teamRequired: boolean }[] = [
  { value: "team_owner", label: "Team Owner", teamRequired: true },
  { value: "captain", label: "Captain", teamRequired: true },
  { value: "coach", label: "Coach", teamRequired: true },
  { value: "player", label: "Player (Restricted)", teamRequired: true },
  { value: "admin", label: "Admin (Permissioned)", teamRequired: false },
  { value: "super_admin", label: "Super Admin", teamRequired: false },
];

export default function AdminTeamPortalTab({ teams }: AdminTeamPortalTabProps) {
  const [users, setUsers] = useState<PortalUserRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);

  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<PortalRole>("team_owner");
  const [teamId, setTeamId] = useState(teams[0]?.id ?? "");
  const [isAuthorized, setIsAuthorized] = useState(true);
  const [permissions, setPermissions] = useState<AdminPermissions>({
    auction: true,
    broadcast: false,
    cameras: false,
    scoring: false,
    team_access: false,
  });

  const [resetUserId, setResetUserId] = useState<string | null>(null);
  const [resetPassword, setResetPassword] = useState("");

  useEffect(() => {
    if (!teamId && teams.length > 0) {
      setTeamId(teams[0].id);
    }
  }, [teamId, teams]);

  const buildHeaders = useCallback((): HeadersInit => {
    const session = getSession();
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (session?.adminToken) {
      headers["x-tcl-admin-token"] = session.adminToken;
    }
    return headers;
  }, []);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/team-portal/users", {
        headers: buildHeaders(),
        cache: "no-store",
      });
      const body = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        users?: PortalUserRecord[];
        error?: string;
      };
      if (!res.ok || !body.ok) {
        toast.error(body.error || "Unable to load Team Portal accounts");
        return;
      }
      setUsers(body.users ?? []);
    } catch {
      toast.error("Network error loading portal accounts");
    } finally {
      setLoading(false);
    }
  }, [buildHeaders]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const roleMeta = ROLE_OPTIONS.find((r) => r.value === role);

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      const res = await fetch("/api/admin/team-portal/users", {
        method: "POST",
        headers: buildHeaders(),
        body: JSON.stringify({
          username,
          displayName: displayName || username,
          password,
          role,
          teamId: roleMeta?.teamRequired ? teamId : null,
          permissions: role === "admin" ? permissions : undefined,
          isAuthorized: role === "player" ? isAuthorized : true,
        }),
      });
      const body = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
      };
      if (!res.ok || !body.ok) {
        toast.error(body.error || "Failed to create portal account");
        return;
      }
      toast.success(`Created ${role.replace("_", " ")} account "${username}"`);
      setUsername("");
      setDisplayName("");
      setPassword("");
      await loadUsers();
    } finally {
      setCreating(false);
    }
  };

  const handlePatchUser = async (
    id: string,
    patch: Partial<{
      isActive: boolean;
      isAuthorized: boolean;
      newPassword: string;
    }>
  ) => {
    const res = await fetch("/api/admin/team-portal/users", {
      method: "PATCH",
      headers: buildHeaders(),
      body: JSON.stringify({ id, ...patch }),
    });
    const body = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      error?: string;
    };
    if (!res.ok || !body.ok) {
      toast.error(body.error || "Update failed");
      return;
    }
    toast.success("Account updated");
    setResetUserId(null);
    setResetPassword("");
    await loadUsers();
  };

  const handleDeleteUser = async (id: string, uname: string) => {
    if (!confirm(`Delete portal account "${uname}"?`)) return;
    const res = await fetch(
      `/api/admin/team-portal/users?id=${encodeURIComponent(id)}`,
      {
        method: "DELETE",
        headers: buildHeaders(),
      }
    );
    const body = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      error?: string;
    };
    if (!res.ok || !body.ok) {
      toast.error(body.error || "Delete failed");
      return;
    }
    toast.success(`Deleted "${uname}"`);
    await loadUsers();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl tracking-wider text-gold flex items-center gap-2">
            <ShieldCheck size={24} /> TEAM PORTAL ACCESS &amp; RBAC ACCOUNTS
          </h2>
          <p className="text-xs text-txt-secondary mt-1">
            Provision separate logins for Team Owners, Captains, Coaches, Admins, and authorised Players for{" "}
            <span className="font-mono text-gold">/team</span>.
          </p>
        </div>
        <button
          type="button"
          onClick={loadUsers}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border bg-surface-card hover:border-gold/50 text-xs font-medium text-txt-secondary hover:text-txt-primary"
        >
          <RefreshCw size={14} /> Refresh Accounts
        </button>
      </div>

      {/* Create Portal User Form */}
      <form
        onSubmit={handleCreateUser}
        className="rounded-2xl border border-border bg-surface-card p-6 space-y-4"
      >
        <div className="flex items-center gap-2 text-sm font-semibold text-txt-primary">
          <UserPlus size={16} className="text-gold" /> Create Portal Account
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label className="block text-xs text-txt-secondary mb-1">
              Username / Email *
            </label>
            <input
              type="text"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="e.g. captain@fakhriclub.tcl"
              className="w-full px-3 py-2 rounded-lg bg-surface-secondary border border-border text-sm text-txt-primary outline-none focus:border-gold"
            />
          </div>

          <div>
            <label className="block text-xs text-txt-secondary mb-1">
              Display Name
            </label>
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="e.g. Fakhri Captain"
              className="w-full px-3 py-2 rounded-lg bg-surface-secondary border border-border text-sm text-txt-primary outline-none focus:border-gold"
            />
          </div>

          <div>
            <label className="block text-xs text-txt-secondary mb-1">
              Password (min 6 chars) *
            </label>
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Set login password"
              className="w-full px-3 py-2 rounded-lg bg-surface-secondary border border-border text-sm text-txt-primary outline-none focus:border-gold"
            />
          </div>

          <div>
            <label className="block text-xs text-txt-secondary mb-1">Role *</label>
            <select
              value={role}
              onChange={(e) => {
                const nextRole = e.target.value as PortalRole;
                setRole(nextRole);
                setIsAuthorized(nextRole !== "player");
              }}
              className="w-full px-3 py-2 rounded-lg bg-surface-secondary border border-border text-sm text-txt-primary outline-none focus:border-gold"
            >
              {ROLE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {roleMeta?.teamRequired && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-center">
            <div>
              <label className="block text-xs text-txt-secondary mb-1">
                Assigned Team *
              </label>
              <select
                value={teamId}
                onChange={(e) => setTeamId(e.target.value)}
                required
                className="w-full px-3 py-2 rounded-lg bg-surface-secondary border border-border text-sm text-txt-primary outline-none focus:border-gold"
              >
                {teams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>

            {role === "player" && (
              <label className="flex items-center gap-2 text-xs text-txt-secondary pt-4 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isAuthorized}
                  onChange={(e) => setIsAuthorized(e.target.checked)}
                  className="rounded border-border accent-gold"
                />
                <span>
                  Explicitly authorise this Player for Team Portal access (default: denied)
                </span>
              </label>
            )}
          </div>
        )}

        {role === "admin" && (
          <div className="p-3.5 rounded-xl bg-surface-secondary border border-border space-y-2">
            <div className="text-xs font-semibold text-txt-secondary">
              Admin Module Permissions
            </div>
            <div className="flex flex-wrap gap-4 text-xs text-txt-primary">
              {(
                [
                  ["auction", "Auction Admin"],
                  ["broadcast", "Live Broadcast"],
                  ["cameras", "Camera Studio"],
                  ["scoring", "Scoring Admin"],
                  ["team_access", "Manage Team Accounts"],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(permissions[key])}
                    onChange={(e) =>
                      setPermissions((prev) => ({
                        ...prev,
                        [key]: e.target.checked,
                      }))
                    }
                    className="accent-gold"
                  />
                  {label}
                </label>
              ))}
            </div>
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={creating}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-gold hover:bg-gold/90 text-surface-primary font-display tracking-wider text-sm cursor-pointer disabled:opacity-50"
          >
            <Plus size={15} /> {creating ? "CREATING..." : "CREATE ACCOUNT"}
          </button>
        </div>
      </form>

      {/* Accounts Table */}
      <div className="rounded-2xl border border-border bg-surface-card overflow-hidden">
        <div className="px-6 py-4 border-b border-border flex items-center justify-between">
          <h3 className="font-semibold text-sm text-txt-primary">
            Provisioned Portal Accounts ({users.length})
          </h3>
        </div>

        {loading ? (
          <div className="p-8 text-center text-sm text-txt-secondary">
            Loading accounts...
          </div>
        ) : users.length === 0 ? (
          <div className="p-8 text-center text-sm text-txt-secondary">
            No portal accounts created yet. Create a Super Admin or Team account above.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-border text-xs uppercase tracking-wider text-txt-secondary bg-surface-secondary/50">
                  <th className="py-3 px-4">User</th>
                  <th className="py-3 px-3">Role</th>
                  <th className="py-3 px-3">Team</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {users.map((u) => (
                  <tr key={u.id} className="hover:bg-surface-secondary/30">
                    <td className="py-3 px-4">
                      <div className="font-semibold text-txt-primary">
                        {u.displayName}
                      </div>
                      <div className="text-xs font-mono text-txt-secondary">
                        {u.username}
                      </div>
                    </td>
                    <td className="py-3 px-3 text-xs font-semibold uppercase text-gold">
                      {u.role.replace("_", " ")}
                    </td>
                    <td className="py-3 px-3 text-xs text-txt-primary">
                      {u.teamName || "All / Admin"}
                    </td>
                    <td className="py-3 px-3 text-xs space-x-1.5">
                      {u.isActive ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-accent-green/15 text-accent-green">
                          <CheckCircle2 size={11} /> Active
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-500/15 text-red-400">
                          <XCircle size={11} /> Inactive
                        </span>
                      )}
                      {u.role === "player" && (
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-full ${
                            u.isAuthorized
                              ? "bg-blue-500/15 text-blue-300"
                              : "bg-yellow-500/15 text-yellow-300"
                          }`}
                        >
                          {u.isAuthorized ? "Authorised" : "Blocked"}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right space-x-2">
                      {u.role === "player" && (
                        <button
                          type="button"
                          onClick={() =>
                            handlePatchUser(u.id, { isAuthorized: !u.isAuthorized })
                          }
                          className="px-2.5 py-1 rounded border border-border text-xs hover:border-gold text-txt-secondary hover:text-txt-primary"
                        >
                          {u.isAuthorized ? "Revoke Access" : "Authorise Player"}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handlePatchUser(u.id, { isActive: !u.isActive })}
                        className="px-2.5 py-1 rounded border border-border text-xs hover:border-gold text-txt-secondary hover:text-txt-primary"
                      >
                        {u.isActive ? "Deactivate" : "Activate"}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setResetUserId(resetUserId === u.id ? null : u.id);
                          setResetPassword("");
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-border text-xs hover:border-gold text-txt-secondary hover:text-txt-primary"
                      >
                        <KeyRound size={12} /> Password
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteUser(u.id, u.username)}
                        className="p-1.5 rounded text-txt-secondary hover:text-red-400"
                        title="Delete user"
                      >
                        <Trash2 size={14} />
                      </button>

                      {resetUserId === u.id && (
                        <div className="mt-2 flex items-center justify-end gap-2">
                          <input
                            type="password"
                            minLength={6}
                            value={resetPassword}
                            onChange={(e) => setResetPassword(e.target.value)}
                            placeholder="New password (6+ chars)"
                            className="px-2.5 py-1 rounded bg-surface-secondary border border-border text-xs text-txt-primary"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              handlePatchUser(u.id, { newPassword: resetPassword })
                            }
                            className="px-2.5 py-1 rounded bg-gold text-surface-primary text-xs font-semibold"
                          >
                            Save
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
