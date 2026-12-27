"use server";

import { revalidatePath } from "next/cache";
import { canPerformAdminAction } from "@/lib/admin-permissions";
import { getAdminContext } from "@/lib/auth";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const types = ["general", "deadline", "emergency", "pause", "resume", "closure", "results"];

type AnnouncementInput = {
  id?: string;
  electionId: string;
  title: string;
  message: string;
  type: string;
  publishedAt: string;
  expiresAt: string;
  visible: boolean;
};

export async function saveAnnouncement(input: AnnouncementInput) {
  if (
    (input.electionId && !uuidPattern.test(input.electionId)) ||
    (input.id && !uuidPattern.test(input.id)) ||
    !input.title.trim() ||
    input.title.trim().length > 200 ||
    !input.message.trim() ||
    input.message.trim().length > 10000 ||
    !types.includes(input.type) ||
    (input.visible && !input.publishedAt)
  ) {
    return { error: "Announcement details are invalid." };
  }

  const publishedAt = input.publishedAt ? new Date(input.publishedAt) : null;
  const expiresAt = input.expiresAt ? new Date(input.expiresAt) : null;
  if (
    (publishedAt && !Number.isFinite(publishedAt.getTime())) ||
    (expiresAt && !Number.isFinite(expiresAt.getTime())) ||
    (publishedAt && expiresAt && expiresAt <= publishedAt)
  ) {
    return { error: "Announcement publication and expiry times are invalid." };
  }

  const context = await getAdminContext();
  if (!context || !canPerformAdminAction(context.adminProfile, "manage_announcements")) {
    return { error: "Announcement management permission is required." };
  }
  const values = {
    election_id: input.electionId || null,
    title: input.title.trim(),
    message: input.message.trim(),
    type: input.type,
    published_at: publishedAt?.toISOString() ?? null,
    expires_at: expiresAt?.toISOString() ?? null,
    visible: input.visible,
  };
  const result = input.id
    ? await context.supabase.from("announcements").update(values).eq("id", input.id)
    : await context.supabase.from("announcements").insert({
        ...values,
        created_by: context.user.id,
      });

  if (result.error) {
    console.error("Announcement save failed.", result.error.message);
    return { error: "Announcement could not be saved." };
  }

  revalidatePath("/admin/announcements");
  revalidatePath("/portal");
  revalidatePath("/");
  return { success: true };
}
