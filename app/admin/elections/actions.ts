"use server";

import { revalidatePath } from "next/cache";
import { canPerformAdminAction, type AdminPermission } from "@/lib/admin-permissions";
import { getAdminContext } from "@/lib/auth";
import { getAdminActionErrorMessage, logServerError } from "@/lib/error-messages";

type ElectionStatus = "draft" | "upcoming" | "open" | "paused" | "closed" | "results_published" | "archived";
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function validSchedule(title: string, startsAt: string, endsAt: string) {
  const start = new Date(startsAt);
  const end = new Date(endsAt);
  return (
    title.trim().length > 0 &&
    title.trim().length <= 200 &&
    Number.isFinite(start.getTime()) &&
    Number.isFinite(end.getTime()) &&
    end > start
  );
}

async function getAuthorizedContext(permission: AdminPermission) {
  const context = await getAdminContext();
  if (!context || !canPerformAdminAction(context.adminProfile, permission)) {
    return null;
  }
  return context;
}

function refreshElectionPages() {
  revalidatePath("/admin");
  revalidatePath("/admin/elections");
  revalidatePath("/admin/candidates");
  revalidatePath("/admin/results");
  revalidatePath("/portal");
  revalidatePath("/portal/ballot");
  revalidatePath("/");
  revalidatePath("/results");
}

export async function createElection(
  title: string,
  startsAt: string,
  endsAt: string,
  description = "",
  initialStatus: "draft" | "upcoming" = "draft",
  isVisible = false,
) {
  if (!validSchedule(title, startsAt, endsAt)) {
    return { error: "Enter an election title and valid start/end times." };
  }
  if (!["draft", "upcoming"].includes(initialStatus)) {
    return { error: "New elections must start as Draft or Upcoming." };
  }
  const context = await getAuthorizedContext("manage_elections");
  if (!context) return { error: "Election management permission is required." };

  const { data, error } = await context.supabase.rpc("create_election", {
    p_title: title.trim(),
    p_starts_at: new Date(startsAt).toISOString(),
    p_ends_at: new Date(endsAt).toISOString(),
    p_description: description.trim() || null,
    p_status: initialStatus,
    p_is_visible: initialStatus === "draft" ? false : Boolean(isVisible),
  });
  if (error) {
    logServerError("admin.elections.create", error, { initialStatus });
    return { error: getAdminActionErrorMessage(error.message, "Election could not be created. Verify the title and schedule.") };
  }
  refreshElectionPages();
  return { success: true, electionId: data as string };
}

export async function configureElection(
  electionId: string,
  title: string,
  startsAt: string,
  endsAt: string,
  description = "",
) {
  if (!uuidPattern.test(electionId) || !validSchedule(title, startsAt, endsAt)) {
    return { error: "Election configuration is invalid." };
  }
  const context = await getAuthorizedContext("manage_elections");
  if (!context) return { error: "Election management permission is required." };

  const { error } = await context.supabase.rpc("configure_election", {
    p_election_id: electionId,
    p_title: title.trim(),
    p_starts_at: new Date(startsAt).toISOString(),
    p_ends_at: new Date(endsAt).toISOString(),
    p_description: description.trim() || null,
  });
  if (error) {
    logServerError("admin.elections.configure", error, { electionId });
    return { error: getAdminActionErrorMessage(error.message, "Election settings could not be updated.") };
  }
  refreshElectionPages();
  return { success: true };
}

export async function transitionElection(
  electionId: string,
  status: ElectionStatus,
  resumeAt?: string,
) {
  if (
    !uuidPattern.test(electionId) ||
    !["draft", "upcoming", "open", "paused", "closed", "results_published", "archived"].includes(status)
  ) {
    return { error: "Election transition is invalid." };
  }
  if (status === "paused" && (!resumeAt || !Number.isFinite(new Date(resumeAt).getTime()))) {
    return { error: "Select a valid estimated resume time." };
  }

  const context = await getAuthorizedContext("manage_elections");
  if (!context) return { error: "Election management permission is required." };

  const { error } = await context.supabase.rpc("transition_election", {
    p_election_id: electionId,
    p_status: status,
    p_resume_at: status === "paused" ? new Date(resumeAt!).toISOString() : null,
  });
  if (error) {
    logServerError("admin.elections.transition", error, { electionId, status });
    return { error: getAdminActionErrorMessage(error.message, "Election status could not be updated.") };
  }
  refreshElectionPages();
  return { success: true };
}

export async function setResultsVisibility(electionId: string, visible: boolean) {
  if (!uuidPattern.test(electionId)) return { error: "Election ID is invalid." };
  const context = await getAuthorizedContext("manage_elections");
  if (!context) return { error: "Election management permission is required." };

  const { error } = await context.supabase.rpc("set_results_visibility", {
    p_election_id: electionId,
    p_visible: visible,
  });
  if (error) {
    logServerError("admin.elections.results_visibility", error, { electionId, visible });
    return { error: getAdminActionErrorMessage(error.message, "Results visibility could not be updated.") };
  }
  refreshElectionPages();
  return { success: true };
}

export async function setElectionVisibility(electionId: string, visible: boolean) {
  if (!uuidPattern.test(electionId) || typeof visible !== "boolean") {
    return { error: "Election visibility values are invalid." };
  }
  const context = await getAuthorizedContext("manage_elections");
  if (!context) return { error: "Election management permission is required." };

  const { error } = await context.supabase.rpc("set_election_visibility", {
    p_election_id: electionId,
    p_visible: visible,
  });
  if (error) {
    logServerError("admin.elections.visibility", error, { electionId, visible });
    return { error: getAdminActionErrorMessage(error.message, "Election visibility could not be updated.") };
  }
  refreshElectionPages();
  return { success: true };
}

export async function deleteElection(electionId: string) {
  if (!uuidPattern.test(electionId)) return { error: "Election ID is invalid." };
  const context = await getAuthorizedContext("manage_elections");
  if (!context) return { error: "Election management permission is required." };

  const { error } = await context.supabase.rpc("delete_election", {
    p_election_id: electionId,
  });
  if (error) {
    logServerError("admin.elections.delete", error, { electionId });
    return { error: getAdminActionErrorMessage(error.message, "Election could not be deleted.") };
  }
  refreshElectionPages();
  return { success: true };
}

export async function createPosition(
  electionId: string,
  title: string,
  sortOrder: number,
  description = "",
  maxSelections = 1,
) {
  if (
    !uuidPattern.test(electionId) ||
    !title.trim() ||
    title.trim().length > 120 ||
    !Number.isInteger(sortOrder) ||
    !Number.isInteger(maxSelections) ||
    maxSelections < 1 ||
    maxSelections > 20
  ) {
    return { error: "Position details are invalid." };
  }
  const context = await getAuthorizedContext("manage_positions");
  if (!context) return { error: "Position management permission is required." };

  const { error } = await context.supabase.from("positions").insert({
    election_id: electionId,
    title: title.trim(),
    description: description.trim() || null,
    sort_order: sortOrder,
    max_selections: maxSelections,
  });
  if (error) {
    logServerError("admin.positions.create", error, { electionId });
    return { error: getAdminActionErrorMessage(error.message, "Position could not be created.") };
  }
  refreshElectionPages();
  return { success: true };
}

export async function updatePosition(
  positionId: string,
  title: string,
  description: string,
  maxSelections: number,
) {
  if (
    !uuidPattern.test(positionId) ||
    !title.trim() ||
    title.trim().length > 120 ||
    !Number.isInteger(maxSelections) ||
    maxSelections < 1 ||
    maxSelections > 20
  ) {
    return { error: "Position details are invalid." };
  }
  const context = await getAuthorizedContext("manage_positions");
  if (!context) return { error: "Position management permission is required." };

  const { error } = await context.supabase
    .from("positions")
    .update({
      title: title.trim(),
      description: description.trim() || null,
      max_selections: maxSelections,
    })
    .eq("id", positionId);
  if (error) {
    logServerError("admin.positions.update", error, { positionId });
    return { error: getAdminActionErrorMessage(error.message, "Position could not be updated.") };
  }
  refreshElectionPages();
  return { success: true };
}

export async function reorderPositions(
  positionA: { id: string; sort_order: number },
  positionB: { id: string; sort_order: number },
) {
  if (!uuidPattern.test(positionA.id) || !uuidPattern.test(positionB.id)) {
    return { error: "Invalid position IDs." };
  }
  const context = await getAuthorizedContext("manage_positions");
  if (!context) return { error: "Position management permission is required." };

  const [resA, resB] = await Promise.all([
    context.supabase.from("positions").update({ sort_order: positionB.sort_order }).eq("id", positionA.id),
    context.supabase.from("positions").update({ sort_order: positionA.sort_order }).eq("id", positionB.id),
  ]);
  if (resA.error || resB.error) {
    const err = resA.error ?? resB.error;
    logServerError("admin.positions.reorder", err, { positionA: positionA.id, positionB: positionB.id });
    return { error: getAdminActionErrorMessage(err?.message, "Positions could not be reordered.") };
  }
  refreshElectionPages();
  return { success: true };
}

export async function setPositionActive(positionId: string, active: boolean) {
  if (!uuidPattern.test(positionId) || typeof active !== "boolean") {
    return { error: "Position values are invalid." };
  }
  const context = await getAuthorizedContext("manage_positions");
  if (!context) return { error: "Position management permission is required." };

  const { error } = await context.supabase.from("positions").update({ active }).eq("id", positionId);
  if (error) {
    logServerError("admin.positions.toggle_active", error, { positionId, active });
    return { error: getAdminActionErrorMessage(error.message, "Position status could not be updated.") };
  }
  refreshElectionPages();
  return { success: true };
}
