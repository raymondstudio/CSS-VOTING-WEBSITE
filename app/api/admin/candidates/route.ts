import { randomUUID } from "node:crypto";
import { canPerformAdminAction } from "@/lib/admin-permissions";
import { getAdminContext } from "@/lib/auth";
import { isSameOriginRequest } from "@/lib/csrf";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const bucket = "candidate-portraits";
const maxPortraitSize = 5 * 1024 * 1024;
const maxRequestSize = maxPortraitSize + 256 * 1024;

function imageExtension(file: File) {
  if (file.size === 0 || file.size > maxPortraitSize) return null;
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

export async function POST(request: Request) {
  try {
    if (!isSameOriginRequest(request)) {
      return Response.json({ error: "Request origin is not allowed." }, { status: 403 });
    }

    const context = await getAdminContext();
    if (!context || !canPerformAdminAction(context.adminProfile, "manage_candidates")) {
      return Response.json({ error: "Candidate management permission is required." }, { status: 403 });
    }

    const contentLength = Number(request.headers.get("content-length"));
    if (Number.isFinite(contentLength) && contentLength > maxRequestSize) {
      return Response.json({ error: "Candidate form exceeds the 5 MB portrait limit." }, { status: 413 });
    }

    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      return Response.json({ error: "Candidate form is invalid." }, { status: 400 });
    }

    const id = String(form.get("candidate_id") ?? "");
    const electionId = String(form.get("election_id") ?? "");
    const positionId = String(form.get("position_id") ?? "");
    const fullName = String(form.get("full_name") ?? "");
    const level = String(form.get("level") ?? "");
    const biography = String(form.get("biography") ?? "");
    const manifesto = String(form.get("manifesto") ?? "");
    const fileValue = form.get("portrait");
    const portrait = fileValue instanceof File ? fileValue : null;

    if (
      !uuidPattern.test(electionId) ||
      !uuidPattern.test(positionId) ||
      (id && !uuidPattern.test(id)) ||
      !fullName.trim() ||
      fullName.trim().length > 200 ||
      level.length > 80 ||
      biography.length > 5000 ||
      manifesto.length > 5000 ||
      (fileValue !== null && !(fileValue instanceof File))
    ) {
      return Response.json({ error: "Candidate details are invalid." }, { status: 422 });
    }

    let portraitUrl: string | null = null;
    let uploadedPath: string | null = null;
    if (portrait && portrait.size > 0) {
      const extension = imageExtension(portrait);
      if (!extension || !(await matchesImageType(portrait))) {
        return Response.json({ error: "Portrait must be a JPEG, PNG, or WebP image no larger than 5 MB." }, { status: 422 });
      }

      uploadedPath = `${electionId}/${randomUUID()}.${extension}`;
      const { error: uploadError } = await context.supabase.storage
        .from(bucket)
        .upload(uploadedPath, portrait, { contentType: portrait.type, upsert: false });
      if (uploadError) {
        console.error("Candidate portrait upload failed.", uploadError.message);
        return Response.json({ error: "Candidate portrait could not be uploaded." }, { status: 422 });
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
      ? await context.supabase.from("candidates").update(values).eq("id", id).select("id").maybeSingle()
      : await context.supabase.from("candidates").insert(values).select("id").single();

    if (result.error || !result.data) {
      if (uploadedPath) {
        const { error: cleanupError } = await context.supabase.storage.from(bucket).remove([uploadedPath]);
        if (cleanupError) console.error("Candidate portrait cleanup failed.", cleanupError.message);
      }
      if (result.error) console.error("Candidate save failed.", result.error.message);
      return Response.json({ error: "Candidate could not be saved. Check that the election is still editable." }, { status: 422 });
    }

    return Response.json({ success: true });
  } catch (error) {
    console.error("Candidate request failed.", error instanceof Error ? error.message : "Unknown server error");
    return Response.json({ error: "Candidate service is temporarily unavailable." }, { status: 500 });
  }
}
