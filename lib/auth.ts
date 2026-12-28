import "server-only";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import {
  type AdminPermission,
  type AdminPermissions,
  type AdminRole,
  canPerformAdminAction,
  DEFAULT_REGULAR_ADMIN_PERMISSIONS,
  normalizePermissions,
} from "@/lib/admin-permissions";

export type AdminProfile = {
  userId: string;
  role: AdminRole;
  displayName: string | null;
  permissions: AdminPermissions;
  isSuperAdmin: boolean;
};

export async function getCurrentUserContext() {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return null;
  return { supabase, user };
}

export async function getCurrentStudent() {
  const context = await getCurrentUserContext();
  if (!context) return null;

  const { data: student, error } = await context.supabase
    .from("authorized_students")
    .select("id, full_name, matriculation_number, eligible, account_status, password_setup_required, email_setup_required")
    .eq("auth_user_id", context.user.id)
    .maybeSingle();

  if (error) {
    throw new Error(`Unable to load the authenticated student record: ${error.message}`);
  }
  if (!student) return null;

  return { ...context, student };
}

export async function getAdminContext() {
  const context = await getCurrentUserContext();
  if (!context) return null;

  const { data: isAdmin, error } = await context.supabase.rpc("is_admin");
  if (error) throw new Error(`Unable to verify administrator access: ${error.message}`);
  if (!isAdmin) return null;

  const studentContext = await getCurrentStudent();
  if (
    studentContext &&
    (studentContext.student.password_setup_required ||
      studentContext.student.email_setup_required)
  ) {
    return null;
  }

  let profile: AdminProfile = {
    userId: context.user.id,
    role: "admin",
    displayName: null,
    permissions: DEFAULT_REGULAR_ADMIN_PERMISSIONS,
    isSuperAdmin: false,
  };

  const { data: profileRows, error: profileError } = await context.supabase.rpc("get_admin_profile");
  if (profileError) {
    console.error("Admin profile lookup failed; falling back to default regular admin permissions.", profileError.message);
  } else if (Array.isArray(profileRows) && profileRows[0]) {
    const row = profileRows[0] as {
      user_id: string;
      role: string;
      display_name: string | null;
      permissions: unknown;
      is_super_admin: boolean;
    };
    const role: AdminRole = row.role === "super_admin" ? "super_admin" : "admin";
    profile = {
      userId: row.user_id,
      role,
      displayName: row.display_name,
      permissions: normalizePermissions(row.permissions),
      isSuperAdmin: Boolean(row.is_super_admin) || role === "super_admin",
    };
  }

  return { ...context, adminProfile: profile };
}

export async function requireStudent(
  options: { allowPasswordSetup?: boolean; allowEmailSetup?: boolean } = {},
) {
  const context = await getCurrentStudent();
  if (!context) redirect("/login");
  if (context.student.password_setup_required && !options.allowPasswordSetup) {
    redirect("/portal/setup-password");
  }
  if (context.student.email_setup_required && !options.allowEmailSetup) {
    redirect("/portal/setup-email");
  }
  return context;
}

export async function requireAdmin() {
  const context = await getAdminContext();
  if (!context) redirect("/admin-login");
  return context;
}

export async function requireAdminPermission(permission: AdminPermission) {
  const context = await requireAdmin();
  if (!canPerformAdminAction(context.adminProfile, permission)) {
    redirect("/admin");
  }
  return context;
}

export async function requireSuperAdmin() {
  const context = await requireAdmin();
  if (!context.adminProfile.isSuperAdmin) {
    redirect("/admin");
  }
  return context;
}
