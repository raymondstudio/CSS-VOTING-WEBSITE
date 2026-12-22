"use server";

import { cookies } from "next/headers";
import { getCurrentStudent } from "@/lib/auth";
import { hashActivationCode } from "@/lib/student-auth";

export async function setStudentPassword(password: string, confirmation: string) {
  if (password.length < 12 || password.length > 128) {
    return { error: "Choose a password between 12 and 128 characters." };
  }
  if (password !== confirmation) {
    return { error: "The passwords do not match." };
  }

  const context = await getCurrentStudent();
  if (!context) return { error: "Sign in again to continue." };
  if (!context.student.password_setup_required) {
    return { destination: "/portal" };
  }

  const cookieStore = await cookies();
  const activationHash = cookieStore.get("student-activation-code-hash")?.value;
  if (activationHash && hashActivationCode(password) === activationHash) {
    return { error: "Your new password must be different from the one-time activation code." };
  }

  const { error: passwordError } = await context.supabase.auth.updateUser({ password });
  if (passwordError) {
    return { error: "The password could not be updated. Choose a stronger password and try again." };
  }

  const { error: setupError } = await context.supabase.rpc("complete_student_password_setup");
  if (setupError) {
    console.error("Student password setup completion failed.", setupError.message);
    return { error: "Password changed, but account activation needs to be retried. Please submit again." };
  }

  cookieStore.set("student-activation-code-hash", "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  return { destination: "/portal" };
}
