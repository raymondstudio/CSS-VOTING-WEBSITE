import "server-only";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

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
  return context;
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
