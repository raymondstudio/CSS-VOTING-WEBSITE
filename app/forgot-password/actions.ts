"use server";

import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { normalizeMatriculationNumber } from "@/lib/matriculation";
import { getSiteUrl } from "@/lib/site-url";

const genericResponse =
  "If the account has a verified recovery email, password reset instructions will be sent.";

export async function requestStudentPasswordReset(matriculationNumber: string) {
  const matriculation = normalizeMatriculationNumber(matriculationNumber);
  if (!matriculation || matriculation.length > 64) {
    return { message: genericResponse };
  }

  try {
    const admin = createAdminClient();
    const { data: student, error: lookupError } = await admin
      .from("authorized_students")
      .select("auth_user_id, email_setup_required")
      .eq("matriculation_number", matriculation)
      .maybeSingle();

    if (lookupError) {
      console.error("Password recovery student lookup failed.", lookupError.message);
      return { message: genericResponse };
    }
    if (!student?.auth_user_id || student.email_setup_required) {
      return { message: genericResponse };
    }

    const { data: authRecord, error: authLookupError } = await admin.auth.admin.getUserById(
      student.auth_user_id,
    );
    if (authLookupError) {
      console.error("Password recovery Auth lookup failed.", authLookupError.message);
      return { message: genericResponse };
    }

    const email = authRecord.user.email;
    if (
      !email ||
      !authRecord.user.email_confirmed_at ||
      email.toLowerCase().endsWith("@login.invalid")
    ) {
      return { message: genericResponse };
    }

    const siteUrl = getSiteUrl();
    const redirectTo = new URL("/auth/callback?next=/reset-password", siteUrl).toString();
    const supabase = await createClient();
    const { error: resetError } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo,
    });
    if (resetError) {
      console.error("Student password reset email could not be sent.", resetError.message);
    }
  } catch (error) {
    console.error(
      "Student password recovery service failed.",
      error instanceof Error ? error.message : "Unknown server error",
    );
  }

  return { message: genericResponse };
}
