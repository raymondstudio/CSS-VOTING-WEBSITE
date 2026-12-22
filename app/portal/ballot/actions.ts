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
) {
  if (![electionId, ballotId, positionId, candidateId].every((id) => uuidPattern.test(id))) {
    return { error: unavailableMessage };
  }
  const context = await getCurrentStudent();
  if (!context || context.student.password_setup_required || context.student.email_setup_required) {
    return { error: "Sign in and complete account setup before voting." };
  }

  const { error } = await context.supabase
    .from("draft_selections")
    .upsert(
      {
        ballot_id: ballotId,
        election_id: electionId,
        position_id: positionId,
        candidate_id: candidateId,
      },
      { onConflict: "ballot_id,position_id" },
    );

  if (error) {
    console.error("Draft selection update failed.", error.message);
    return { error: unavailableMessage };
  }
  return { success: true };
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
