import { getAdminContext } from "@/lib/auth";
import { isSameOriginRequest } from "@/lib/csrf";
import { MAX_ROSTER_BYTES, MAX_ROSTER_ROWS, parseStudentRoster } from "@/lib/roster-import";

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
      return Response.json({ error: "Choose the same CSV file that was previewed." }, { status: 400 });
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

    const roster = parseStudentRoster(csv);
    if (roster.errors.length) {
      return Response.json({ error: roster.errors[0], errors: roster.errors.slice(0, 100) }, { status: 422 });
    }
    if (!roster.rows.length || roster.rows.length > MAX_ROSTER_ROWS) {
      return Response.json({ error: "Roster size is outside the permitted range." }, { status: 422 });
    }

    const updateExistingNames = form.get("update_existing_names") === "true";
    const { data, error } = await context.supabase.rpc("import_authorized_students", {
      p_students: roster.rows,
      p_update_existing_names: updateExistingNames,
    });
    if (error) {
      console.error("Roster import RPC failed.", error.message);
      return Response.json({ error: "Roster could not be imported. No partial import was committed." }, { status: 422 });
    }

    return Response.json({ success: true, counts: data?.[0] ?? null });
  } catch (error) {
    console.error("Roster import failed.", error instanceof Error ? error.message : "Unknown server error");
    return Response.json({ error: "Roster import is temporarily unavailable." }, { status: 500 });
  }
}
