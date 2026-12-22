"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { getAdminContext } from "@/lib/auth";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const bucket = "candidate-portraits";

function imageExtension(file: File) {
  if (file.size === 0 || file.size > 5 * 1024 * 1024) return null;
  return file.type === "image/jpeg" ? "jpg"
    : file.type === "image/png" ? "png"
      : file.type === "image/webp" ? "webp"
        : null;
}

async function matchesImageType(file: File) {
  const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  if (file.type === "image/jpeg") return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (file.type === "image/png") return bytes.slice(0, 8).join(",") === "137,80,78,71,13,10,26,10";
  if (file.type === "image/webp") {
    return String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" &&
      String.fromCharCode(...bytes.slice(8, 12)) === "WEBP";
  }
  return false;
}

export async function saveCandidate(formData: FormData) {
  const id = String(formData.get("candidate_id") ?? "");
  const electionId = String(formData.get("election_id") ?? "");
  const positionId = String(formData.get("position_id") ?? "");
  const fullName = String(formData.get("full_name") ?? "");
  const level = String(formData.get("level") ?? "");
  const biography = String(formData.get("biography") ?? "");
  const manifesto = String(formData.get("manifesto") ?? "");
  const fileValue = formData.get("portrait");
  const portrait = fileValue instanceof File ? fileValue : null;

  if (
    !uuidPattern.test(electionId) ||
    !uuidPattern.test(positionId) ||
    (id && !uuidPattern.test(id)) ||
    !fullName.trim() ||
    fullName.trim().length > 200 ||
    level.length > 80 ||
    biography.length > 5000 ||
    manifesto.length > 5000
  ) {
    return { error: "Candidate details are invalid." };
  }

  const context = await getAdminContext();
  if (!context) return { error: "Administrator access is required." };

  let portraitUrl: string | null = null;
  let uploadedPath: string | null = null;
  const file = portrait;
  if (file && file.size > 0) {
    const extension = imageExtension(file);
    if (!extension || !(await matchesImageType(file))) {
      return { error: "Portrait must be a JPEG, PNG, or WebP image no larger than 5 MB." };
    }

    uploadedPath = `${electionId}/${randomUUID()}.${extension}`;
    const { error: uploadError } = await context.supabase.storage
      .from(bucket)
      .upload(uploadedPath, file, { contentType: file.type, upsert: false });
    if (uploadError) {
      console.error("Candidate portrait upload failed.", uploadError.message);
      return { error: "Candidate portrait could not be uploaded." };
    }
    portraitUrl = context.supabase.storage.from(bucket).getPublicUrl(uploadedPath).data.publicUrl;
  }

  const values = {
    election_id: electionId,
    position_id: positionId,
    full_name: fullName.trim(),
    level: level.trim() || null,
    biography: biography.trim() || null,
    manifesto: manifesto.trim() || null,
    ...(portraitUrl ? { portrait_url: portraitUrl } : {}),
  };
  const result = id
    ? await context.supabase.from("candidates").update(values).eq("id", id)
    : await context.supabase.from("candidates").insert(values);

  if (result.error) {
    if (uploadedPath) {
      const { error: cleanupError } = await context.supabase.storage.from(bucket).remove([uploadedPath]);
      if (cleanupError) console.error("Candidate portrait cleanup failed.", cleanupError.message);
    }
    console.error("Candidate save failed.", result.error.message);
    return { error: "Candidate could not be saved. Check that the election is still editable." };
  }

  revalidatePath("/admin/candidates");
  revalidatePath("/");
  return { success: true };
}

export async function setCandidateDisqualified(candidateId: string, disqualified: boolean) {
  if (!uuidPattern.test(candidateId) || typeof disqualified !== "boolean") {
    return { error: "Candidate values are invalid." };
  }
  const context = await getAdminContext();
  if (!context) return { error: "Administrator access is required." };

  const { error } = await context.supabase
    .from("candidates")
    .update({ disqualified })
    .eq("id", candidateId);
  if (error) {
    console.error("Candidate disqualification update failed.", error.message);
    return { error: "Candidate status could not be changed." };
  }
  revalidatePath("/admin/candidates");
  revalidatePath("/");
  return { success: true };
}
