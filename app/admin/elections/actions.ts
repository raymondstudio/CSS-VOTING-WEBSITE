"use server";

import { revalidatePath } from "next/cache";
import { getAdminContext } from "@/lib/auth";

type ElectionStatus = "open" | "paused" | "closed" | "results_published";
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function validSchedule(title: string, startsAt: string, endsAt: string) {
  const start = new Date(startsAt);
  const end = new Date(endsAt);
  return title.trim().length > 0 &&
    title.trim().length <= 200 &&
    Number.isFinite(start.getTime()) &&
    Number.isFinite(end.getTime()) &&
    end > start;
}

async function admin() {
  const context = await getAdminContext();
  if (!context) throw new Error("Administrator access is required.");
  return context;
}

function refreshElectionPages() {
  revalidatePath("/admin");
  revalidatePath("/admin/elections");
  revalidatePath("/admin/candidates");
  revalidatePath("/portal");
  revalidatePath("/");
  revalidatePath("/results");
}

export async function createElection(title: string, startsAt: string, endsAt: string) {
  if (!validSchedule(title, startsAt, endsAt)) return { error: "Enter an election title and valid start/end times." };
  const context = await admin();
  const { data, error } = await context.supabase.rpc("create_election", {
    p_title: title.trim(),
    p_starts_at: new Date(startsAt).toISOString(),
    p_ends_at: new Date(endsAt).toISOString(),
  });
  if (error) return { error: error.message };
  refreshElectionPages();
  return { success: true, electionId: data };
}

export async function configureElection(
  electionId: string,
  title: string,
  startsAt: string,
  endsAt: string,
) {
  if (!uuidPattern.test(electionId) || !validSchedule(title, startsAt, endsAt)) {
    return { error: "Election configuration is invalid." };
  }
  const context = await admin();
  const { error } = await context.supabase.rpc("configure_election", {
    p_election_id: electionId,
    p_title: title.trim(),
    p_starts_at: new Date(startsAt).toISOString(),
    p_ends_at: new Date(endsAt).toISOString(),
  });
  if (error) return { error: error.message };
  refreshElectionPages();
  return { success: true };
}

export async function transitionElection(
  electionId: string,
  status: ElectionStatus,
  resumeAt?: string,
) {
  if (!uuidPattern.test(electionId) || !["open", "paused", "closed", "results_published"].includes(status)) {
    return { error: "Election transition is invalid." };
  }
  if (status === "paused" && (!resumeAt || !Number.isFinite(new Date(resumeAt).getTime()))) {
    return { error: "Select a valid estimated resume time." };
  }

  const context = await admin();
  const { error } = await context.supabase.rpc("transition_election", {
    p_election_id: electionId,
    p_status: status,
    p_resume_at: status === "paused" ? new Date(resumeAt!).toISOString() : null,
  });
  if (error) return { error: error.message };
  refreshElectionPages();
  return { success: true };
}

export async function setResultsVisibility(electionId: string, visible: boolean) {
  if (!uuidPattern.test(electionId)) return { error: "Election ID is invalid." };
  const context = await admin();
  const { error } = await context.supabase.rpc("set_results_visibility", {
    p_election_id: electionId,
    p_visible: visible,
  });
  if (error) return { error: error.message };
  refreshElectionPages();
  return { success: true };
}

export async function setElectionVisibility(electionId: string, visible: boolean) {
  if (!uuidPattern.test(electionId) || typeof visible !== "boolean") {
    return { error: "Election visibility values are invalid." };
  }
  const context = await admin();
  const { error } = await context.supabase.rpc("set_election_visibility", {
    p_election_id: electionId,
    p_visible: visible,
  });
  if (error) return { error: error.message };
  refreshElectionPages();
  return { success: true };
}

export async function deleteElection(electionId: string) {
  if (!uuidPattern.test(electionId)) return { error: "Election ID is invalid." };
  const context = await admin();
  const { error } = await context.supabase.rpc("delete_election", {
    p_election_id: electionId,
  });
  if (error) return { error: error.message };
  refreshElectionPages();
  return { success: true };
}

export async function createPosition(electionId: string, title: string, sortOrder: number) {
  if (!uuidPattern.test(electionId) || !title.trim() || title.trim().length > 120 || !Number.isInteger(sortOrder)) {
    return { error: "Position details are invalid." };
  }
  const context = await admin();
  const { error } = await context.supabase.from("positions").insert({
    election_id: electionId,
    title: title.trim(),
    sort_order: sortOrder,
  });
  if (error) return { error: error.message };
  refreshElectionPages();
  return { success: true };
}

export async function setPositionActive(positionId: string, active: boolean) {
  if (!uuidPattern.test(positionId) || typeof active !== "boolean") {
    return { error: "Position values are invalid." };
  }
  const context = await admin();
  const { error } = await context.supabase.from("positions").update({ active }).eq("id", positionId);
  if (error) return { error: error.message };
  refreshElectionPages();
  return { success: true };
}
