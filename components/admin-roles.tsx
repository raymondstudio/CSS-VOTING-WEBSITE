"use client";

import { type FormEvent, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Shield, Trash2 } from "lucide-react";
import { assignAdminRole, revokeAdminRole } from "@/app/admin/admins/actions";
import {
  ADMIN_PERMISSION_LABELS,
  ALL_ADMIN_PERMISSIONS,
  DEFAULT_REGULAR_ADMIN_PERMISSIONS,
  normalizePermissions,
  type AdminPermissions,
  type AdminRole,
} from "@/lib/admin-permissions";

type AdminAccount = {
  user_id: string;
  email: string | null;
  display_name: string | null;
  role: string;
  permissions: unknown;
  created_at: string;
  updated_at: string;
};

export function AdminRoles({
  accounts,
  currentUserId,
}: {
  accounts: AdminAccount[];
  currentUserId: string;
}) {
  const router = useRouter();
  const [userId, setUserId] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [role, setRole] = useState<AdminRole>("admin");
  const [permissions, setPermissions] = useState<AdminPermissions>(DEFAULT_REGULAR_ADMIN_PERMISSIONS);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [pending, startTransition] = useTransition();

  function loadForEdit(account: AdminAccount) {
    setUserId(account.user_id);
    setDisplayName(account.display_name ?? "");
    setRole(account.role === "super_admin" ? "super_admin" : "admin");
    setPermissions(normalizePermissions(account.permissions));
    setError("");
    setMessage("");
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");
    startTransition(async () => {
      const result = await assignAdminRole({
        userId: userId.trim(),
        role,
        displayName,
        permissions,
      });
      if (result.error) {
        setError(result.error);
        return;
      }
      setMessage("Administrator role and permissions saved.");
      setUserId("");
      setDisplayName("");
      setRole("admin");
      setPermissions(DEFAULT_REGULAR_ADMIN_PERMISSIONS);
      router.refresh();
    });
  }

  function handleRevoke(account: AdminAccount) {
    if (
      !window.confirm(
        `Revoke administrator access for ${account.email ?? account.user_id}?`,
      )
    ) {
      return;
    }
    setError("");
    setMessage("");
    startTransition(async () => {
      const result = await revokeAdminRole(account.user_id);
      if (result.error) {
        setError(result.error);
        return;
      }
      setMessage("Administrator role revoked.");
      router.refresh();
    });
  }

  return (
    <div className="mt-8 space-y-6">
      {error && <p role="alert" className="border-l-2 border-red bg-white px-5 py-4 text-sm text-navy">{error}</p>}
      {message && <p role="status" className="border-l-2 border-[#4f9a72] bg-white px-5 py-4 text-sm text-navy">{message}</p>}

      <section className="border border-navy/10 bg-white p-6">
        <h2 className="text-xl font-semibold text-navy">Assign or update administrator role</h2>
        <p className="mt-2 text-sm leading-6 text-navy/55">
          Only Main Administrators can assign roles, grant regular-admin permissions, or revoke access. Regular administrators cannot promote themselves or alter Main Administrator privileges.
        </p>

        <form onSubmit={submit} className="mt-5 space-y-5">
          <div className="grid gap-4 md:grid-cols-3">
            <label>
              <span className="mb-1.5 block text-xs font-bold uppercase text-navy/50">Auth User UUID *</span>
              <input
                required
                value={userId}
                onChange={(e) => setUserId(e.target.value)}
                placeholder="00000000-0000-0000-0000-000000000000"
                className="h-11 w-full border border-navy/15 px-3 font-mono text-sm"
              />
            </label>
            <label>
              <span className="mb-1.5 block text-xs font-bold uppercase text-navy/50">Display name (optional)</span>
              <input
                maxLength={120}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="e.g. Returning Officer"
                className="h-11 w-full border border-navy/15 px-3 text-sm"
              />
            </label>
            <label>
              <span className="mb-1.5 block text-xs font-bold uppercase text-navy/50">Role</span>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as AdminRole)}
                className="h-11 w-full border border-navy/15 bg-white px-3 text-sm"
              >
                <option value="admin">Regular Admin</option>
                <option value="super_admin">Main Admin (Super Admin)</option>
              </select>
            </label>
          </div>

          {role === "admin" && (
            <div className="border border-navy/10 bg-ivory p-4">
              <p className="text-xs font-bold uppercase tracking-wide text-navy/55">
                Regular administrator permissions
              </p>
              <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {ALL_ADMIN_PERMISSIONS.map((perm) => (
                  <label key={perm} className="flex items-start gap-2.5 text-sm text-navy">
                    <input
                      type="checkbox"
                      checked={permissions[perm]}
                      onChange={(e) =>
                        setPermissions((prev) => ({ ...prev, [perm]: e.target.checked }))
                      }
                      className="mt-1"
                    />
                    <span>
                      <span className="block font-semibold">{ADMIN_PERMISSION_LABELS[perm].label}</span>
                      <span className="block text-xs text-navy/50">{ADMIN_PERMISSION_LABELS[perm].description}</span>
                    </span>
                  </label>
                ))}
              </div>
            </div>
          )}

          <button disabled={pending} className="action-primary h-11 px-5 text-sm font-bold disabled:opacity-50">
            {pending ? "Saving…" : "Save role assignment"}
          </button>
        </form>
      </section>

      <section className="border border-navy/10 bg-white">
        <div className="border-b border-navy/10 p-6">
          <h2 className="text-xl font-semibold text-navy">Configured administrators</h2>
          <p className="mt-1 text-sm text-navy/50">
            At least one Main Administrator must always remain active to prevent lockout.
          </p>
        </div>
        <div className="divide-y divide-navy/8">
          {accounts.map((account) => {
            const perms = normalizePermissions(account.permissions);
            const isSuper = account.role === "super_admin";
            return (
              <article key={account.user_id} className="flex flex-col gap-4 p-6 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Shield className={`size-4 ${isSuper ? "text-gold" : "text-cobalt"}`} />
                    <p className="font-semibold text-navy">
                      {account.display_name || account.email || account.user_id}
                    </p>
                    <span className={`px-2.5 py-0.5 text-xs font-bold ${isSuper ? "bg-gold-soft text-navy" : "bg-ivory text-cobalt"}`}>
                      {isSuper ? "Main Admin" : "Regular Admin"}
                    </span>
                    {account.user_id === currentUserId && (
                      <span className="text-xs text-navy/45">(you)</span>
                    )}
                  </div>
                  <p className="mt-1 font-mono text-xs text-navy/45">
                    {account.email ? `${account.email} · ` : ""}{account.user_id}
                  </p>
                  {!isSuper && (
                    <p className="mt-2 text-xs text-navy/55">
                      Permissions:{" "}
                      {ALL_ADMIN_PERMISSIONS.filter((p) => perms[p])
                        .map((p) => ADMIN_PERMISSION_LABELS[p].label)
                        .join(", ") || "None"}
                    </p>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    onClick={() => loadForEdit(account)}
                    className="h-9 border border-navy/15 px-3 text-xs font-bold text-navy hover:border-cobalt"
                  >
                    Edit role
                  </button>
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => handleRevoke(account)}
                    title="Revoke access"
                    className="inline-flex h-9 items-center gap-1.5 border border-red/25 px-3 text-xs font-bold text-red hover:bg-red/5 disabled:opacity-40"
                  >
                    <Trash2 className="size-3.5" /> Revoke
                  </button>
                </div>
              </article>
            );
          })}
          {!accounts.length && (
            <p className="p-6 text-sm text-navy/50">No administrator accounts returned.</p>
          )}
        </div>
      </section>
    </div>
  );
}
