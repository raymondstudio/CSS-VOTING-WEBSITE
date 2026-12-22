"use server";

import { getCurrentUserContext } from "@/lib/auth";

export async function updateRecoveredPassword(password: string, confirmation: string) {
  if (password.length < 12 || password.length > 128) {
    return { error: "Choose a password between 12 and 128 characters." };
  }
  if (password !== confirmation) {
    return { error: "The passwords do not match." };
  }

  const context = await getCurrentUserContext();
  if (!context) return { error: "Reset link is invalid or expired. Request a new one." };

  const { error } = await context.supabase.auth.updateUser({ password });
  if (error) {
    return { error: "The password could not be updated. Choose a stronger password and try again." };
  }

  const { error: signOutError } = await context.supabase.auth.signOut();
  if (signOutError) {
    console.error("Sign-out after password recovery failed.", signOutError.message);
  }
  return { destination: "/login?passwordReset=1" };
}
