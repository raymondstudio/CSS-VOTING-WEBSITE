"use server";

import { getCurrentStudent } from "@/lib/auth";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const unavailableMessage = "The ballot could not be updated. Check the election status and try again.";

export async function startBallot(electionId: string) {
  if (!uuidPattern.test(electionId)) return { error: unavailableMessage };
  const context = await getCurrentStudent();
  if (!context || context.student.password_setup_required || context.student.email_setup_required) {
    return { error: "Sign in and complete account setup before voting." };
  }

  const { error } = await context.supabase.rpc("get_or_create_draft_ballot", {
    p_election_id: electionId,
  });
  if (error) {
    console.error("Draft ballot creation failed.", error.message);
    return { error: unavailableMessage };
  }
  return { success: true };
}

export async function saveDraftSelection(
  electionId: string,
  ballotId: string,
  positionId: string,
  candidateId: string,
  maxSelections = 1,
) {
  if (![electionId, ballotId, positionId, candidateId].every((id) => uuidPattern.test(id))) {
    return { error: unavailableMessage };
  }
  const context = await getCurrentStudent();
  if (!context || context.student.password_setup_required || context.student.email_setup_required) {
    return { error: "Sign in and complete account setup before voting." };
  }

  if (maxSelections <= 1) {
    // Single-select: replace previous selection for this position.
    const { error: deleteError } = await context.supabase
      .from("draft_selections")
      .delete()
      .eq("ballot_id", ballotId)
      .eq("position_id", positionId);
    if (deleteError) {
      console.error("Draft selection clear failed.", deleteError.message);
      return { error: unavailableMessage };
    }
    const { error } = await context.supabase.from("draft_selections").insert({
      ballot_id: ballotId,
      election_id: electionId,
      position_id: positionId,
      candidate_id: candidateId,
    });
    if (error) {
      console.error("Draft selection insert failed.", error.message);
      return { error: unavailableMessage };
    }
    return { success: true, action: "selected" as const };
  }

  // Multi-select: toggle candidate selection while DB trigger enforces max_selections.
  const { data: existing, error: lookupError } = await context.supabase
    .from("draft_selections")
    .select("candidate_id")
    .eq("ballot_id", ballotId)
    .eq("position_id", positionId)
    .eq("candidate_id", candidateId)
    .maybeSingle();

  if (lookupError) {
    console.error("Draft selection lookup failed.", lookupError.message);
    return { error: unavailableMessage };
  }

  if (existing) {
    const { error: removeError } = await context.supabase
      .from("draft_selections")
      .delete()
      .eq("ballot_id", ballotId)
      .eq("position_id", positionId)
      .eq("candidate_id", candidateId);
    if (removeError) {
      console.error("Draft selection removal failed.", removeError.message);
      return { error: unavailableMessage };
    }
    return { success: true, action: "deselected" as const };
  }

  const { error: insertError } = await context.supabase.from("draft_selections").insert({
    ballot_id: ballotId,
    election_id: electionId,
    position_id: positionId,
    candidate_id: candidateId,
  });
  if (insertError) {
    console.error("Draft multi-selection insert failed.", insertError.message);
    return { error: insertError.message.includes("Maximum of") ? insertError.message : unavailableMessage };
  }
  return { success: true, action: "selected" as const };
}

export async function finalizeBallot(electionId: string) {
  if (!uuidPattern.test(electionId)) return { error: unavailableMessage };
  const context = await getCurrentStudent();
  if (!context || context.student.password_setup_required || context.student.email_setup_required) {
    return { error: "Sign in and complete account setup before voting." };
  }

  const { error } = await context.supabase.rpc("finalize_ballot", {
    p_election_id: electionId,
  });
  if (error) {
    console.error("Ballot finalization failed.", error.message);
    return { error: unavailableMessage };
  }
  return { success: true };
}
