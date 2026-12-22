"use server";

import { createClient } from "@/lib/supabase/server";

export async function signInAdmin(email: string, password: string) {
  if (!email.trim() || !password || password.length > 256) {
    return { error: "The administrator credentials are incorrect." };
  }

  const supabase = await createClient();
  const { error: signInError } = await supabase.auth.signInWithPassword({
    email: email.trim().toLowerCase(),
    password,
  });
  if (signInError) return { error: "The administrator credentials are incorrect." };

  const { data: isAdmin, error: roleError } = await supabase.rpc("is_admin");
  if (roleError || !isAdmin) {
    await supabase.auth.signOut();
    if (roleError) console.error("Administrator role verification failed.", roleError.message);
    return { error: "This account is not authorized to administer the election." };
  }
  return { destination: "/admin" };
}
