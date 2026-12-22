"use server";

import { revalidatePath } from "next/cache";
import { getAdminContext } from "@/lib/auth";

export async function updateStudentAccess(
  studentId: string,
  eligible: boolean,
  accountStatus: string,
) {
  const context = await getAdminContext();
  if (!context) return { error: "Administrator access is required." };
  if (
    !/^[0-9a-f-]{36}$/i.test(studentId) ||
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
    console.error("Student access update failed.", error.message);
    return { error: "Student access could not be changed." };
  }
  revalidatePath("/admin/students");
  return { success: true };
}
