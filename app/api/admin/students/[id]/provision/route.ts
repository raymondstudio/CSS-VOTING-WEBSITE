import { canPerformAdminAction } from "@/lib/admin-permissions";
import { getAdminContext } from "@/lib/auth";
import { isSameOriginRequest } from "@/lib/csrf";
import { authAliasForStudent, hashActivationCode } from "@/lib/student-auth";
import { createAdminClient } from "@/lib/supabase/admin";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    if (!isSameOriginRequest(request)) {
      return Response.json({ error: "Request origin is not allowed." }, { status: 403 });
    }

    const context = await getAdminContext();
    if (!context || !canPerformAdminAction(context.adminProfile, "manage_students")) {
      return Response.json({ error: "Student management permission is required." }, { status: 403 });
    }

    const { id } = await params;
    if (!uuidPattern.test(id)) {
      return Response.json({ error: "Student record was not found." }, { status: 404 });
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return Response.json({ error: "Student ID is required." }, { status: 400 });
    }
    const initialPassword =
      typeof body === "object" && body !== null && "studentId" in body &&
      typeof body.studentId === "string"
        ? body.studentId.trim()
        : "";
    if (!/^[A-Za-z0-9._/-]{4,64}$/.test(initialPassword)) {
      return Response.json({ error: "Enter a valid Student ID to continue." }, { status: 400 });
    }

    const { data: student, error: studentError } = await context.supabase
      .from("authorized_students")
      .select("id, auth_user_id, eligible, account_status")
      .eq("id", id)
      .maybeSingle();
    if (studentError) {
      console.error("Student account provisioning lookup failed.", studentError.message);
      return Response.json({ error: "Student account could not be provisioned." }, { status: 500 });
    }
    if (!student) return Response.json({ error: "Student record was not found." }, { status: 404 });
    if (!student.eligible || student.account_status !== "verified") {
      return Response.json({ error: "Only an eligible, verified student can be provisioned." }, { status: 409 });
    }
    if (student.auth_user_id) {
      return Response.json({ error: "This student already has an Auth account. Use the trusted account-recovery process." }, { status: 409 });
    }

    const authAdmin = createAdminClient();
    const { data: createdUser, error: createError } = await authAdmin.auth.admin.createUser({
      email: authAliasForStudent(student.id),
      password: initialPassword,
      email_confirm: true,
    });
    if (createError || !createdUser.user) {
      if (createError) console.error("Student Auth account creation failed.", createError.message);
      return Response.json({ error: "Student account could not be provisioned." }, { status: 500 });
    }

    const expiresInDays = 7;
    const { error: linkError } = await context.supabase.rpc("provision_student_auth", {
      p_student_id: student.id,
      p_auth_user_id: createdUser.user.id,
      p_code_hash: hashActivationCode(initialPassword),
      p_expires_at: new Date(Date.now() + expiresInDays * 24 * 60 * 60 * 1000).toISOString(),
    });

    if (linkError) {
      const { error: cleanupError } = await authAdmin.auth.admin.deleteUser(createdUser.user.id);
      if (cleanupError) {
        console.error("Orphaned Auth account cleanup failed.", cleanupError.message);
      }
      console.error("Student Auth account could not be linked.", linkError.message);
      return Response.json({ error: "Student account could not be linked. Contact the system administrator." }, { status: 500 });
    }

    return Response.json({ success: true, expiresInHours: expiresInDays * 24 });
  } catch (error) {
    console.error("Student provisioning failed.", error instanceof Error ? error.message : "Unknown server error");
    return Response.json({ error: "Student account provisioning is temporarily unavailable." }, { status: 500 });
  }
}
