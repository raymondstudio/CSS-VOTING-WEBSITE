import { getAdminContext } from "@/lib/auth";
import { isSameOriginRequest } from "@/lib/csrf";
import { MAX_ROSTER_BYTES, parseStudentRoster } from "@/lib/roster-import";

export async function POST(request: Request) {
  try {
    if (!isSameOriginRequest(request)) {
      return Response.json({ error: "Request origin is not allowed." }, { status: 403 });
    }
    const context = await getAdminContext();
    if (!context) return Response.json({ error: "Administrator access is required." }, { status: 403 });

    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      return Response.json({ error: "Upload a valid CSV file." }, { status: 400 });
    }

    const file = form.get("file");
    if (!(file instanceof File)) {
      return Response.json({ error: "Choose a CSV file to preview." }, { status: 400 });
    }
    if (file.size === 0 || file.size > MAX_ROSTER_BYTES) {
      return Response.json({ error: "CSV files must be between 1 byte and 5 MB." }, { status: 413 });
    }

    let csv: string;
    try {
      csv = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer());
    } catch {
      return Response.json({ error: "CSV must use UTF-8 encoding." }, { status: 400 });
    }

    const result = parseStudentRoster(csv);
    return Response.json({
      valid: result.errors.length === 0,
      records: result.rows.length,
      errors: result.errors.slice(0, 100),
      preview: result.rows.slice(0, 10),
    });
  } catch (error) {
    console.error("Roster preview failed.", error instanceof Error ? error.message : "Unknown server error");
    return Response.json({ error: "Roster preview is temporarily unavailable." }, { status: 500 });
  }
}
