import { canPerformAdminAction } from "@/lib/admin-permissions";
import { getAdminContext } from "@/lib/auth";
import { isSameOriginRequest } from "@/lib/csrf";
import {
  MAX_ROSTER_BYTES,
  MAX_ROSTER_ROWS,
  parseMappedStudentRoster,
  type RosterColumnMapping,
  type UpdatePolicy,
} from "@/lib/roster-import";

export async function POST(request: Request) {
  try {
    if (!isSameOriginRequest(request)) {
      return Response.json({ error: "Request origin is not allowed." }, { status: 403 });
    }
    const context = await getAdminContext();
    if (!context || !canPerformAdminAction(context.adminProfile, "manage_students")) {
      return Response.json({ error: "Student management permission is required." }, { status: 403 });
    }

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

    let mapping: Partial<RosterColumnMapping> | undefined;
    const rawMapping = form.get("mapping");
    if (typeof rawMapping === "string" && rawMapping.trim()) {
      try {
        mapping = JSON.parse(rawMapping) as Partial<RosterColumnMapping>;
      } catch {
        return Response.json({ error: "Column mapping JSON is invalid." }, { status: 400 });
      }
    }

    const rawPolicy = String(form.get("update_policy") ?? (form.get("update_existing_names") === "true" ? "update_safe" : "skip"));
    const updatePolicy: UpdatePolicy =
      rawPolicy === "fill_empty" || rawPolicy === "update_safe" ? rawPolicy : "skip";

    const parsed = parseMappedStudentRoster(csv, mapping);
    if (parsed.errors.length) {
      return Response.json({ error: parsed.errors[0], errors: parsed.errors.slice(0, 100) }, { status: 422 });
    }
    if (!parsed.rows.length || parsed.rows.length > MAX_ROSTER_ROWS) {
      return Response.json({ error: "No valid student records found to import." }, { status: 422 });
    }

    const payload = parsed.rows.map((r) => ({
      full_name: r.full_name,
      matriculation_number: r.matriculation_number,
      student_id_number: r.student_id_number,
      department: r.department,
      level: r.level,
    }));

    const { data, error } = await context.supabase.rpc("bulk_import_students", {
      p_students: payload,
      p_update_policy: updatePolicy,
    });
    if (error) {
      console.error("Bulk roster import RPC failed.", error.message);
      return Response.json({ error: `Roster could not be imported: ${error.message}` }, { status: 422 });
    }

    const summary = data?.[0] ?? null;
    const dbRejected = Array.isArray(summary?.details) ? summary.details : [];

    return Response.json({
      success: true,
      counts: {
        records_received: summary?.records_received ?? payload.length,
        inserted: summary?.inserted ?? 0,
        updated: summary?.updated ?? 0,
        skipped: summary?.skipped ?? 0,
        rejected: (summary?.rejected ?? 0) + parsed.rejected.length,
      },
      parseRejected: parsed.rejected.slice(0, 500),
      dbRejected,
    });
  } catch (error) {
    console.error("Roster import failed.", error instanceof Error ? error.message : "Unknown server error");
    return Response.json({ error: "Roster import is temporarily unavailable." }, { status: 500 });
  }
}
