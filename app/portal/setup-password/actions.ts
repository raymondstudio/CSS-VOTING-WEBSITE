"use server";

import { cookies } from "next/headers";
import { getCurrentStudent } from "@/lib/auth";
import {
  getPasswordUpdateErrorMessage,
  getSafeAuthErrorDetails,
} from "@/lib/auth-error-messages";
import { hashActivationCode } from "@/lib/student-auth";

type StudentContext = NonNullable<Awaited<ReturnType<typeof getCurrentStudent>>>;
type CookieStore = Awaited<ReturnType<typeof cookies>>;

async function completePasswordSetup(
  context: StudentContext,
  cookieStore: CookieStore,
) {
  const { error } = await context.supabase.rpc("complete_student_password_setup");
  if (error) {
    console.error(
      "Student password setup completion failed.",
      getSafeAuthErrorDetails(error),
    );
    return { error: "Your password was saved, but account activation needs to be retried. Submit again to retry." };
  }

  cookieStore.set("student-activation-code-hash", "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  return { destination: "/portal/setup-email" };
}

export async function setStudentPassword(
  password: string,
  confirmation: string,
) {
  if (password.length < 12 || password.length > 128) {
    return { error: "Choose a password between 12 and 128 characters." };
  }
  if (password !== confirmation) {
    return { error: "The passwords do not match." };
  }

  const context = await getCurrentStudent();
  if (!context) return { error: "Sign in again to continue." };
  if (!context.student.password_setup_required) {
    return {
      destination: context.student.email_setup_required
        ? "/portal/setup-email"
        : "/portal",
    };
  }

  const cookieStore = await cookies();
  const activationHash = cookieStore.get("student-activation-code-hash")?.value;
  if (!activationHash) {
    return { error: "Your first-time sign-in expired. Sign in again with your matriculation number and Student ID." };
  }
  if (hashActivationCode(password) === activationHash) {
    return { error: "Your new password must be different from the one-time activation code." };
  }

  const { error: passwordError } = await context.supabase.auth.updateUser({
    password,
  });
  if (passwordError) {
    if (passwordError.code === "same_password") {
      return completePasswordSetup(context, cookieStore);
    }

    const details = getSafeAuthErrorDetails(passwordError);
    console.error("Student password Auth update failed.", details);
    return { error: getPasswordUpdateErrorMessage(passwordError) };
  }

  return completePasswordSetup(context, cookieStore);
}
