"use server";

import { revalidatePath } from "next/cache";
import { canPerformAdminAction } from "@/lib/admin-permissions";
import { getAdminContext } from "@/lib/auth";
import { normalizeMatriculationNumber } from "@/lib/matriculation";
import { normalizeIdentifier } from "@/lib/roster-import";
import { getAdminActionErrorMessage, logServerError } from "@/lib/error-messages";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type SingleStudentInput = {
  id?: string;
  fullName: string;
  matriculationNumber: string;
  studentIdNumber?: string;
  department?: string;
  level?: string;
  eligible: boolean;
  accountStatus: string;
};

export async function saveSingleStudent(input: SingleStudentInput) {
  const context = await getAdminContext();
  if (!context || !canPerformAdminAction(context.adminProfile, "manage_students")) {
    return { error: "Student management permission is required." };
  }

  if (input.id && !uuidPattern.test(input.id)) {
    return { error: "Invalid student identifier." };
  }
  const fullName = input.fullName.trim();
  const matriculation = normalizeMatriculationNumber(input.matriculationNumber);
  const studentIdNumber = input.studentIdNumber ? normalizeIdentifier(input.studentIdNumber) : null;
  const department = input.department?.trim() || null;
  const level = input.level?.trim() || null;

  if (!fullName || fullName.length > 200) {
    return { error: "Full name is required (max 200 characters)." };
  }
  if (!matriculation || matriculation.length > 64) {
    return { error: "Matriculation number is required (max 64 characters)." };
  }
  if (studentIdNumber && studentIdNumber.length > 64) {
    return { error: "Student ID must be 64 characters or fewer." };
  }
  if (!["verified", "suspended", "disabled"].includes(input.accountStatus)) {
    return { error: "Invalid account status." };
  }

  const { data, error } = await context.supabase.rpc("upsert_single_student", {
    p_student_uuid: input.id ?? null,
    p_full_name: fullName,
    p_matriculation_number: matriculation,
    p_student_id_number: studentIdNumber,
    p_department: department,
    p_level: level,
    p_eligible: Boolean(input.eligible),
    p_account_status: input.accountStatus,
  });

  if (error) {
    logServerError("admin.students.save", error, { studentId: input.id ?? "new" });
    return { error: getAdminActionErrorMessage(error.message, "Student record could not be saved. Verify the details and try again.") };
  }

  revalidatePath("/admin/students");
  revalidatePath("/admin");
  return { success: true, studentId: data as string };
}

export async function updateStudentAccess(
  studentId: string,
  eligible: boolean,
  accountStatus: string,
) {
  const context = await getAdminContext();
  if (!context || !canPerformAdminAction(context.adminProfile, "manage_students")) {
    return { error: "Student management permission is required." };
  }
  if (
    !uuidPattern.test(studentId) ||
    typeof eligible !== "boolean" ||
    !["verified", "suspended", "disabled"].includes(accountStatus)
  ) {
    return { error: "Student access values are invalid." };
  }

  const { error } = await context.supabase.rpc("set_student_access", {
    p_student_id: studentId,
    p_eligible: eligible,
    p_account_status: accountStatus,
  });
  if (error) {
    logServerError("admin.students.access", error, { studentId, eligible, accountStatus });
    return { error: getAdminActionErrorMessage(error.message, "Student access could not be changed. Try again.") };
  }
  revalidatePath("/admin/students");
  revalidatePath("/admin");
  revalidatePath("/portal");
  revalidatePath("/portal/ballot");
  return { success: true };
}

export async function removeStudentRecord(studentId: string) {
  const context = await getAdminContext();
  if (!context || !canPerformAdminAction(context.adminProfile, "manage_students")) {
    return { error: "Student management permission is required." };
  }
  if (!uuidPattern.test(studentId)) {
    return { error: "Invalid student identifier." };
  }

  const { error } = await context.supabase.rpc("delete_authorized_student", {
    p_student_id: studentId,
  });
  if (error) {
    logServerError("admin.students.remove", error, { studentId });
    return { error: getAdminActionErrorMessage(error.message, "Student record could not be removed. They may have existing ballot history.") };
  }

  revalidatePath("/admin/students");
  revalidatePath("/admin");
  return { success: true };
}
