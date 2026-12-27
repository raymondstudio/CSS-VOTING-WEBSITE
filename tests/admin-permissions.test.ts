import assert from "node:assert/strict";
import test from "node:test";
import {
  canPerformAdminAction,
  DEFAULT_REGULAR_ADMIN_PERMISSIONS,
  normalizePermissions,
} from "../lib/admin-permissions";

test("super_admin can perform every admin action regardless of permissions JSON", () => {
  const superAdmin = {
    role: "super_admin" as const,
    isSuperAdmin: true,
    permissions: normalizePermissions({}),
  };
  assert.equal(canPerformAdminAction(superAdmin, "manage_students"), true);
  assert.equal(canPerformAdminAction(superAdmin, "manage_elections"), true);
  assert.equal(canPerformAdminAction(superAdmin, "manage_positions"), true);
  assert.equal(canPerformAdminAction(superAdmin, "manage_candidates"), true);
  assert.equal(canPerformAdminAction(superAdmin, "manage_announcements"), true);
  assert.equal(canPerformAdminAction(superAdmin, "view_audit_logs"), true);
  assert.equal(canPerformAdminAction(superAdmin, "view_results"), true);
});

test("regular admin is restricted strictly to granted permissions", () => {
  const regularAdmin = {
    role: "admin" as const,
    isSuperAdmin: false,
    permissions: DEFAULT_REGULAR_ADMIN_PERMISSIONS,
  };
  assert.equal(canPerformAdminAction(regularAdmin, "manage_students"), true);
  assert.equal(canPerformAdminAction(regularAdmin, "view_audit_logs"), false);
});

test("unauthenticated or missing profile is denied all admin actions", () => {
  assert.equal(canPerformAdminAction(null, "manage_students"), false);
  assert.equal(canPerformAdminAction(undefined, "view_results"), false);
});

test("normalizePermissions strips unknown privilege-escalation flags", () => {
  const normalized = normalizePermissions({
    manage_students: true,
    is_super_admin: true,
    manage_admins: true,
    approve_corrections: true,
  });
  assert.equal("is_super_admin" in normalized, false);
  assert.equal("manage_admins" in normalized, false);
  assert.equal("approve_corrections" in normalized, false);
  assert.equal(normalized.manage_students, true);
  assert.equal(normalized.view_audit_logs, false);
});
