"use server";

import {
  getEmailUpdateErrorMessage,
  getSafeAuthErrorDetails,
} from "@/lib/auth-error-messages";
import { getCurrentStudent } from "@/lib/auth";

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const isPlaceholderEmail = (email: string) => email.toLowerCase().endsWith("@login.invalid");

async function completeEmailSetup(
  supabase: NonNullable<Awaited<ReturnType<typeof getCurrentStudent>>>["supabase"],
) {
  const { error } = await supabase.rpc("complete_student_email_setup");
  if (error) {
    console.error("Student email setup completion failed.", error.message);
    return { error: "Email is verified, but account access could not be enabled. Submit again to retry." };
  }
  return { destination: "/portal" };
}

export async function requestStudentEmailVerification(email: string) {
  const context = await getCurrentStudent();
  if (!context) return { error: "Sign in again to continue." };
  if (context.student.password_setup_required) {
    return { destination: "/portal/setup-password" };
  }
  if (!context.student.email_setup_required) return { destination: "/portal" };

  const recoveryEmail = email.trim().toLowerCase();
  if (
    recoveryEmail.length > 254 ||
    !emailPattern.test(recoveryEmail) ||
    isPlaceholderEmail(recoveryEmail)
  ) {
    return { error: "Enter a valid personal email address." };
  }

  if (
    context.user.email?.toLowerCase() === recoveryEmail &&
    context.user.email_confirmed_at &&
    !isPlaceholderEmail(recoveryEmail)
  ) {
    return completeEmailSetup(context.supabase);
  }

  if (context.user.new_email?.toLowerCase() === recoveryEmail) {
    const { error } = await context.supabase.auth.resend({
      type: "email_change",
      email: recoveryEmail,
    });
    if (error) {
      console.error("Student email verification resend failed.", getSafeAuthErrorDetails(error));
      return { error: getEmailUpdateErrorMessage(error) };
    }
    return { sentTo: recoveryEmail };
  }

  const { data, error } = await context.supabase.auth.updateUser({
    email: recoveryEmail,
  });
  if (error) {
    console.error("Student recovery email update failed.", getSafeAuthErrorDetails(error));
    return { error: getEmailUpdateErrorMessage(error) };
  }

  return { sentTo: data.user.new_email ?? recoveryEmail };
}

export async function verifyStudentEmailCode(token: string) {
  const context = await getCurrentStudent();
  if (!context) return { error: "Sign in again to continue." };
  if (context.student.password_setup_required) {
    return { destination: "/portal/setup-password" };
  }
  if (!context.student.email_setup_required) return { destination: "/portal" };

  const pendingEmail = context.user.new_email?.toLowerCase();
  if (!pendingEmail || isPlaceholderEmail(pendingEmail)) {
    return { error: "Request a new verification code first." };
  }
  if (!/^\d{6}$/.test(token)) {
    return { error: "Enter the six-digit verification code." };
  }

  const { data, error } = await context.supabase.auth.verifyOtp({
    email: pendingEmail,
    token,
    type: "email_change",
  });
  if (error) {
    return { error: "That verification code is invalid or expired. Request a new code and try again." };
  }
  if (!data.user) {
    return { error: "The email could not be verified. Request a new code and try again." };
  }

  if (
    data.user.email?.toLowerCase() !== pendingEmail ||
    !data.user.email_confirmed_at ||
    isPlaceholderEmail(data.user.email)
  ) {
    return { error: "The email could not be verified. Request a new code and try again." };
  }

  return completeEmailSetup(context.supabase);
}
