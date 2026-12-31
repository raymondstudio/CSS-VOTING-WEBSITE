"use server";

import { getCurrentStudent } from "@/lib/auth";
import { getStudentVotingErrorMessage, logServerError } from "@/lib/error-messages";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const unavailableMessage = "We couldn't update your ballot. Please check the election status and try again.";

export async function startBallot(electionId: string) {
  if (!uuidPattern.test(electionId)) return { error: unavailableMessage };
  const context = await getCurrentStudent();
  if (!context) {
    return { error: "Your session has expired. Please sign in again." };
  }
  if (context.student.password_setup_required || context.student.email_setup_required) {
    return { error: "Complete your password and email verification setup before voting." };
  }
  if (context.student.account_status === "suspended") {
    return { error: "Your account has been suspended. Contact the election administrator." };
  }
  if (context.student.account_status === "disabled") {
    return { error: "Your account has been disabled. Contact the election administrator." };
  }

  const { error } = await context.supabase.rpc("get_or_create_draft_ballot", {
    p_election_id: electionId,
  });
  if (error) {
    logServerError("ballot.start", error, { electionId, studentId: context.student.id });
    return { error: getStudentVotingErrorMessage(error.message) };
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
  if (!context) {
    return { error: "Your session has expired. Please sign in again." };
  }
  if (context.student.password_setup_required || context.student.email_setup_required) {
    return { error: "Complete your password and email verification setup before voting." };
  }

  if (maxSelections <= 1) {
    // Single-select: replace previous selection for this position.
    const { error: deleteError } = await context.supabase
      .from("draft_selections")
      .delete()
      .eq("ballot_id", ballotId)
      .eq("position_id", positionId);
    if (deleteError) {
      logServerError("ballot.clear_selection", deleteError, { electionId, ballotId, positionId });
      return { error: getStudentVotingErrorMessage(deleteError.message) };
    }
    const { error } = await context.supabase.from("draft_selections").insert({
      ballot_id: ballotId,
      election_id: electionId,
      position_id: positionId,
      candidate_id: candidateId,
    });
    if (error) {
      logServerError("ballot.insert_selection", error, { electionId, ballotId, positionId });
      return { error: getStudentVotingErrorMessage(error.message) };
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
    logServerError("ballot.lookup_selection", lookupError, { electionId, ballotId, positionId });
    return { error: getStudentVotingErrorMessage(lookupError.message) };
  }

  if (existing) {
    const { error: removeError } = await context.supabase
      .from("draft_selections")
      .delete()
      .eq("ballot_id", ballotId)
      .eq("position_id", positionId)
      .eq("candidate_id", candidateId);
    if (removeError) {
      logServerError("ballot.remove_selection", removeError, { electionId, ballotId, positionId });
      return { error: getStudentVotingErrorMessage(removeError.message) };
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
    logServerError("ballot.insert_multi_selection", insertError, { electionId, ballotId, positionId });
    return { error: getStudentVotingErrorMessage(insertError.message) };
  }
  return { success: true, action: "selected" as const };
}

export async function finalizeBallot(electionId: string) {
  if (!uuidPattern.test(electionId)) return { error: unavailableMessage };
  const context = await getCurrentStudent();
  if (!context) {
    return { error: "Your session has expired. Please sign in again." };
  }
  if (context.student.password_setup_required || context.student.email_setup_required) {
    return { error: "Complete your password and email verification setup before voting." };
  }

  const { error } = await context.supabase.rpc("finalize_ballot", {
    p_election_id: electionId,
  });
  if (error) {
    logServerError("ballot.finalize", error, { electionId, studentId: context.student.id });
    return { error: getStudentVotingErrorMessage(error.message) };
  }
  return { success: true };
}
