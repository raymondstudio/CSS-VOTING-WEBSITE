"use server";

import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { getCurrentStudent } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export async function signOutStudent() {
  const context = await getCurrentStudent();
  if (context?.student.password_setup_required) {
    throw new Error("Complete password setup before signing out.");
  }
  const supabase = await createClient();
  const { error } = await supabase.auth.signOut();
  if (error) throw new Error(`Unable to sign out: ${error.message}`);
  const cookieStore = await cookies();
  cookieStore.delete("student-activation-code-hash");
  redirect("/login");
}
