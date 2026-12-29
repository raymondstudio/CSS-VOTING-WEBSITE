import { canPerformAdminAction } from "@/lib/admin-permissions";
import { getAdminContext } from "@/lib/auth";
import { isSameOriginRequest } from "@/lib/csrf";
import { authAliasForStudent, hashActivationCode } from "@/lib/student-auth";
import { createAdminClient } from "@/lib/supabase/admin";

const BATCH_SIZE = 20;
const EXPIRY_DAYS = 7;
const validPasswordPattern = /^[A-Za-z0-9._/-]{4,64}$/;

export async function POST(request: Request) {
  try {
    if (!isSameOriginRequest(request)) {
      return Response.json({ error: "Request origin is not allowed." }, { status: 403 });
    }

    const context = await getAdminContext();
    if (!context || !canPerformAdminAction(context.adminProfile, "manage_students")) {
      return Response.json({ error: "Student management permission is required." }, { status: 403 });
    }

    const { data: candidates, error: queryError } = await context.supabase
      .from("authorized_students")
      .select("id, matriculation_number, student_id_number")
      .is("auth_user_id", null)
      .eq("eligible", true)
      .eq("account_status", "verified")
      .not("student_id_number", "is", null)
      .order("matriculation_number")
      .limit(BATCH_SIZE);

    if (queryError) {
      console.error("Bulk provision candidate lookup failed.", queryError.message);
      return Response.json({ error: "Unable to load accounts pending activation." }, { status: 500 });
    }

    const batch = candidates ?? [];
    if (batch.length === 0) {
      return Response.json({
        processed: 0,
        provisioned: 0,
        failed: 0,
        remaining: 0,
        failures: [],
      });
    }

    const authAdmin = createAdminClient();
    const expiresAt = new Date(Date.now() + EXPIRY_DAYS * 24 * 60 * 60 * 1000).toISOString();

    let provisioned = 0;
    let failed = 0;
    const failures: { matriculation_number: string; reason: string }[] = [];

    for (const student of batch) {
      const initialPassword = (student.student_id_number ?? "").trim();
      if (!validPasswordPattern.test(initialPassword)) {
        failed += 1;
        failures.push({
          matriculation_number: student.matriculation_number,
          reason: "Student ID format is invalid (expected 4-64 letters, numbers, ., _, /, or -).",
        });
        continue;
      }

      const { data: createdUser, error: createError } = await authAdmin.auth.admin.createUser({
        email: authAliasForStudent(student.id),
        password: initialPassword,
        email_confirm: true,
      });

      if (createError || !createdUser.user) {
        failed += 1;
        failures.push({
          matriculation_number: student.matriculation_number,
          reason: createError?.message ?? "Auth account creation failed.",
        });
        continue;
      }

      const { error: linkError } = await context.supabase.rpc("provision_student_auth", {
        p_student_id: student.id,
        p_auth_user_id: createdUser.user.id,
        p_code_hash: hashActivationCode(initialPassword),
        p_expires_at: expiresAt,
      });

      if (linkError) {
        const { error: cleanupError } = await authAdmin.auth.admin.deleteUser(createdUser.user.id);
        if (cleanupError) {
          console.error("Orphaned Auth account cleanup failed.", cleanupError.message);
        }
        failed += 1;
        failures.push({
          matriculation_number: student.matriculation_number,
          reason: linkError.message,
        });
        continue;
      }

      provisioned += 1;
    }

    const { count: remainingCount } = await context.supabase
      .from("authorized_students")
      .select("id", { count: "exact", head: true })
      .is("auth_user_id", null)
      .eq("eligible", true)
      .eq("account_status", "verified")
      .not("student_id_number", "is", null);

    return Response.json({
      processed: batch.length,
      provisioned,
      failed,
      remaining: remainingCount ?? 0,
      failures,
    });
  } catch (error) {
    console.error(
      "Bulk student provisioning failed.",
      error instanceof Error ? error.message : "Unknown server error",
    );
    return Response.json({ error: "Bulk account activation is temporarily unavailable." }, { status: 500 });
  }
}
