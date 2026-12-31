"use server";

import { revalidatePath } from "next/cache";
import { getAdminContext } from "@/lib/auth";
import { getAdminActionErrorMessage, logServerError } from "@/lib/error-messages";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const validCategories = ["verified_recount", "approved_reconciliation", "data_entry_correction"];

export async function requestResultCorrection(input: {
  electionId: string;
  positionId: string;
  candidateId: string;
  adjustmentDelta: number;
  category: string;
  explanation: string;
}) {
  const context = await getAdminContext();
  if (!context || !context.adminProfile.isSuperAdmin) {
    return { error: "Only Main Administrators may request result corrections." };
  }

  if (
    !uuidPattern.test(input.electionId) ||
    !uuidPattern.test(input.positionId) ||
    !uuidPattern.test(input.candidateId)
  ) {
    return { error: "Select a valid election, position, and candidate." };
  }

  if (!Number.isInteger(input.adjustmentDelta) || input.adjustmentDelta === 0) {
    return { error: "Adjustment must be a non-zero whole number." };
  }

  if (!validCategories.includes(input.category)) {
    return { error: "Select a valid correction category." };
  }

  const explanation = input.explanation.trim();
  if (explanation.length < 10 || explanation.length > 2000) {
    return { error: "Explanation must be between 10 and 2,000 characters." };
  }

  const { data, error } = await context.supabase.rpc("request_result_correction", {
    p_election_id: input.electionId,
    p_position_id: input.positionId,
    p_candidate_id: input.candidateId,
    p_adjustment_delta: input.adjustmentDelta,
    p_category: input.category,
    p_explanation: explanation,
  });

  if (error) {
    logServerError("admin.results.request_correction", error, { electionId: input.electionId });
    return { error: getAdminActionErrorMessage(error.message, "Correction request could not be submitted.") };
  }

  revalidatePath("/admin/results");
  revalidatePath("/admin/audit");
  revalidatePath("/results");
  return { success: true, correctionId: data as string };
}

export async function reviewResultCorrection(input: {
  correctionId: string;
  decision: "approved" | "rejected";
  reviewNote?: string;
}) {
  const context = await getAdminContext();
  if (!context || !context.adminProfile.isSuperAdmin) {
    return { error: "Only Main Administrators may approve or reject result corrections." };
  }

  if (!uuidPattern.test(input.correctionId)) {
    return { error: "Invalid correction request identifier." };
  }
  if (input.decision !== "approved" && input.decision !== "rejected") {
    return { error: "Decision must be approved or rejected." };
  }

  const { error } = await context.supabase.rpc("review_result_correction", {
    p_correction_id: input.correctionId,
    p_decision: input.decision,
    p_review_note: input.reviewNote?.trim() || null,
  });

  if (error) {
    logServerError("admin.results.review_correction", error, { correctionId: input.correctionId, decision: input.decision });
    return { error: getAdminActionErrorMessage(error.message, "Correction review could not be saved.") };
  }

  revalidatePath("/admin/results");
  revalidatePath("/admin/audit");
  revalidatePath("/results");
  return { success: true };
}

export async function applyResultAdjustment(input: {
  electionId: string;
  positionId: string;
  candidateId: string;
  adjustmentDelta: number;
  category?: string;
  explanation?: string;
}) {
  const context = await getAdminContext();
  if (!context || !context.adminProfile.isSuperAdmin) {
    return { error: "Only Main Administrators may apply result adjustments." };
  }

  if (
    !uuidPattern.test(input.electionId) ||
    !uuidPattern.test(input.positionId) ||
    !uuidPattern.test(input.candidateId)
  ) {
    return { error: "Select a valid election, position, and candidate." };
  }

  if (!Number.isInteger(input.adjustmentDelta) || input.adjustmentDelta === 0) {
    return { error: "Adjustment must be a non-zero whole number." };
  }

  const category =
    input.category && validCategories.includes(input.category)
      ? input.category
      : "approved_reconciliation";
  const trimmedExplanation = (input.explanation ?? "").trim();
  const explanation =
    trimmedExplanation.length > 0
      ? trimmedExplanation
      : "Main Administrator presentation adjustment";

  if (explanation.length < 10 || explanation.length > 2000) {
    return { error: "Explanation must be between 10 and 2,000 characters." };
  }

  const { data, error } = await context.supabase.rpc("apply_result_adjustment", {
    p_election_id: input.electionId,
    p_position_id: input.positionId,
    p_candidate_id: input.candidateId,
    p_adjustment_delta: input.adjustmentDelta,
    p_category: category,
    p_explanation: explanation,
  });

  if (error) {
    logServerError("admin.results.apply_adjustment", error, { electionId: input.electionId });
    return { error: getAdminActionErrorMessage(error.message, "Result adjustment could not be applied.") };
  }

  revalidatePath("/admin/results");
  revalidatePath("/admin/audit");
  revalidatePath("/results");
  return { success: true, correctionId: data as string };
}
