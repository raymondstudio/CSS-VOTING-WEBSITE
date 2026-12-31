"use server";

import { revalidatePath } from "next/cache";
import {
  ALL_ADMIN_PERMISSIONS,
  type AdminPermissions,
  type AdminRole,
} from "@/lib/admin-permissions";
import { getAdminContext } from "@/lib/auth";
import { getAdminActionErrorMessage, logServerError } from "@/lib/error-messages";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function sanitizePermissions(raw: Partial<AdminPermissions>): AdminPermissions {
  const clean = {} as AdminPermissions;
  for (const key of ALL_ADMIN_PERMISSIONS) {
    clean[key] = Boolean(raw[key]);
  }
  return clean;
}

export async function assignAdminRole(input: {
  userId: string;
  role: AdminRole;
  displayName?: string;
  permissions: Partial<AdminPermissions>;
}) {
  const context = await getAdminContext();
  if (!context || !context.adminProfile.isSuperAdmin) {
    return { error: "Only Main Administrators may assign or modify administrator roles." };
  }
  if (!uuidPattern.test(input.userId)) {
    return { error: "Enter a valid Supabase Auth user UUID." };
  }
  if (input.role !== "admin" && input.role !== "super_admin") {
    return { error: "Invalid administrator role." };
  }

  const { error } = await context.supabase.rpc("assign_admin_role", {
    p_user_id: input.userId,
    p_role: input.role,
    p_display_name: input.displayName?.trim() || null,
    p_permissions: sanitizePermissions(input.permissions),
  });
  if (error) {
    logServerError("admin.roles.assign", error, { targetUserId: input.userId, role: input.role });
    return { error: getAdminActionErrorMessage(error.message, "Administrator role could not be assigned.") };
  }

  revalidatePath("/admin/admins");
  revalidatePath("/admin/audit");
  return { success: true };
}

export async function revokeAdminRole(userId: string) {
  const context = await getAdminContext();
  if (!context || !context.adminProfile.isSuperAdmin) {
    return { error: "Only Main Administrators may revoke administrator roles." };
  }
  if (!uuidPattern.test(userId)) {
    return { error: "Invalid administrator user UUID." };
  }

  const { error } = await context.supabase.rpc("revoke_admin_role", {
    p_user_id: userId,
  });
  if (error) {
    logServerError("admin.roles.revoke", error, { targetUserId: userId });
    return { error: getAdminActionErrorMessage(error.message, "Administrator role could not be revoked.") };
  }

  revalidatePath("/admin/admins");
  revalidatePath("/admin/audit");
  return { success: true };
}
