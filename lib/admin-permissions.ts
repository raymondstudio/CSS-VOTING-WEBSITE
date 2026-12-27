export type AdminPermission =
  | "manage_students"
  | "manage_elections"
  | "manage_positions"
  | "manage_candidates"
  | "manage_announcements"
  | "view_audit_logs"
  | "view_results";

export type AdminRole = "admin" | "super_admin";

export type AdminPermissions = Record<AdminPermission, boolean>;

export const ADMIN_PERMISSION_LABELS: Record<AdminPermission, { label: string; description: string }> = {
  manage_students: {
    label: "Manage students",
    description: "Add, edit, import, activate, deactivate, and safely remove eligible students.",
  },
  manage_elections: {
    label: "Manage elections",
    description: "Create, edit, publish, pause, resume, close, hide, and archive elections.",
  },
  manage_positions: {
    label: "Manage positions",
    description: "Create, edit, reorder, and activate or deactivate election positions.",
  },
  manage_candidates: {
    label: "Manage candidates",
    description: "Add, edit, assign, disqualify, and reinstate candidates.",
  },
  manage_announcements: {
    label: "Manage announcements",
    description: "Publish and update student-facing election announcements.",
  },
  view_audit_logs: {
    label: "View audit logs",
    description: "Inspect read-only administrative and election security audit history.",
  },
  view_results: {
    label: "View results",
    description: "View election result breakdowns and approved correction records.",
  },
};

export const ALL_ADMIN_PERMISSIONS: AdminPermission[] = Object.keys(
  ADMIN_PERMISSION_LABELS,
) as AdminPermission[];

export const DEFAULT_REGULAR_ADMIN_PERMISSIONS: AdminPermissions = {
  manage_students: true,
  manage_elections: true,
  manage_positions: true,
  manage_candidates: true,
  manage_announcements: true,
  view_audit_logs: false,
  view_results: true,
};

export function normalizePermissions(raw: unknown): AdminPermissions {
  const input = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : {};
  return {
    manage_students: Boolean(input.manage_students),
    manage_elections: Boolean(input.manage_elections),
    manage_positions: Boolean(input.manage_positions),
    manage_candidates: Boolean(input.manage_candidates),
    manage_announcements: Boolean(input.manage_announcements),
    view_audit_logs: Boolean(input.view_audit_logs),
    view_results: Boolean(input.view_results),
  };
}

export function canPerformAdminAction(
  profile: { role: AdminRole; permissions: AdminPermissions; isSuperAdmin: boolean } | null | undefined,
  permission: AdminPermission,
): boolean {
  if (!profile) return false;
  if (profile.isSuperAdmin || profile.role === "super_admin") return true;
  return Boolean(profile.permissions[permission]);
}
