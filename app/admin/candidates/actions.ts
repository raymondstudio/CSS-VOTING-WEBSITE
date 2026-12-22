"use server";

import { revalidatePath } from "next/cache";
import { getAdminContext } from "@/lib/auth";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function setCandidateDisqualified(candidateId: string, disqualified: boolean) {
  if (!uuidPattern.test(candidateId) || typeof disqualified !== "boolean") {
    return { error: "Candidate values are invalid." };
  }
  const context = await getAdminContext();
  if (!context) return { error: "Administrator access is required." };

  const { data, error } = await context.supabase
    .from("candidates")
    .update({ disqualified })
    .eq("id", candidateId)
    .select("id")
    .maybeSingle();
  if (error || !data) {
    if (error) console.error("Candidate disqualification update failed.", error.message);
    return { error: "Candidate status could not be changed." };
  }
  revalidatePath("/admin/candidates");
  revalidatePath("/");
  return { success: true };
}
