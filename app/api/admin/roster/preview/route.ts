import { canPerformAdminAction } from "@/lib/admin-permissions";
import { getAdminContext } from "@/lib/auth";
import { isSameOriginRequest } from "@/lib/csrf";
import {
  inspectRosterHeaders,
  MAX_ROSTER_BYTES,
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

    const mode = String(form.get("mode") ?? "preview");
    if (mode === "inspect") {
      const inspected = inspectRosterHeaders(csv);
      if (inspected.error) {
        return Response.json({ error: inspected.error }, { status: 422 });
      }
      return Response.json(inspected);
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

    const rawPolicy = String(form.get("update_policy") ?? "skip");
    const updatePolicy: UpdatePolicy =
      rawPolicy === "fill_empty" || rawPolicy === "update_safe" ? rawPolicy : "skip";

    const parsed = parseMappedStudentRoster(csv, mapping);
    if (parsed.errors.length > 0 && parsed.rows.length === 0) {
      return Response.json({
        valid: false,
        headers: parsed.headers,
        mapping: parsed.mapping,
        records: 0,
        newCount: 0,
        updateCount: 0,
        skipCount: 0,
        rejectedCount: parsed.rejected.length,
        errors: parsed.errors,
        rejected: parsed.rejected.slice(0, 500),
        preview: [],
      });
    }

    // Compare against existing student records in chunks to handle 1,500+ rows efficiently.
    const existingByMatric = new Map<
      string,
      { id: string; full_name: string; student_id_number: string | null; department: string | null; level: string | null }
    >();
    const existingBySid = new Map<string, string>(); // student_id_number -> matriculation_number

    const matrics = parsed.rows.map((r) => r.matriculation_number);
    const sids = parsed.rows.map((r) => r.student_id_number).filter((v): v is string => Boolean(v));

    const chunkSize = 250;
    for (let i = 0; i < matrics.length; i += chunkSize) {
      const chunk = matrics.slice(i, i + chunkSize);
      const { data, error } = await context.supabase
        .from("authorized_students")
        .select("id, matriculation_number, full_name, student_id_number, department, level")
        .in("matriculation_number", chunk);
      if (error) {
        console.error("Preview existing matric lookup failed.", error.message);
        return Response.json({ error: "Could not verify existing student records." }, { status: 500 });
      }
      for (const row of data ?? []) {
        existingByMatric.set(row.matriculation_number, row);
        if (row.student_id_number) existingBySid.set(row.student_id_number, row.matriculation_number);
      }
    }

    for (let i = 0; i < sids.length; i += chunkSize) {
      const chunk = sids.slice(i, i + chunkSize);
      const { data, error } = await context.supabase
        .from("authorized_students")
        .select("matriculation_number, student_id_number")
        .in("student_id_number", chunk);
      if (error) {
        console.error("Preview existing student ID lookup failed.", error.message);
        return Response.json({ error: "Could not verify existing Student IDs." }, { status: 500 });
      }
      for (const row of data ?? []) {
        if (row.student_id_number) existingBySid.set(row.student_id_number, row.matriculation_number);
      }
    }

    let newCount = 0;
    let updateCount = 0;
    let skipCount = 0;
    const allRejected = [...parsed.rejected];
    const previewRows: {
      row_number: number;
      full_name: string;
      matriculation_number: string;
      student_id_number: string | null;
      department: string | null;
      level: string | null;
      action: "insert" | "update" | "skip";
      changes?: string[];
    }[] = [];

    for (const row of parsed.rows) {
      const existing = existingByMatric.get(row.matriculation_number);
      const sidOwnerMatric = row.student_id_number ? existingBySid.get(row.student_id_number) : undefined;

      if (sidOwnerMatric && sidOwnerMatric !== row.matriculation_number) {
        allRejected.push({
          row_number: row.row_number,
          full_name: row.full_name,
          matriculation_number: row.matriculation_number,
          student_id_number: row.student_id_number ?? "",
          department: row.department ?? "",
          level: row.level ?? "",
          reason: `Student ID already belongs to ${sidOwnerMatric}.`,
        });
        continue;
      }

      if (!existing) {
        newCount += 1;
        if (previewRows.length < 15) {
          previewRows.push({ ...row, action: "insert" });
        }
        continue;
      }

      if (updatePolicy === "skip") {
        skipCount += 1;
        if (previewRows.length < 15) {
          previewRows.push({ ...row, action: "skip" });
        }
        continue;
      }

      const changes: string[] = [];
      if (updatePolicy === "fill_empty") {
        if (!existing.student_id_number && row.student_id_number) changes.push("student_id");
        if (!existing.department && row.department) changes.push("department");
        if (!existing.level && row.level) changes.push("level");
      } else if (updatePolicy === "update_safe") {
        if (existing.full_name !== row.full_name) changes.push("full_name");
        if (row.student_id_number && existing.student_id_number !== row.student_id_number) changes.push("student_id");
        if (row.department && existing.department !== row.department) changes.push("department");
        if (row.level && existing.level !== row.level) changes.push("level");
      }

      if (changes.length > 0) {
        updateCount += 1;
        if (previewRows.length < 15) {
          previewRows.push({ ...row, action: "update", changes });
        }
      } else {
        skipCount += 1;
        if (previewRows.length < 15) {
          previewRows.push({ ...row, action: "skip" });
        }
      }
    }

    return Response.json({
      valid: parsed.errors.length === 0 && (newCount + updateCount > 0 || skipCount > 0),
      headers: parsed.headers,
      mapping: parsed.mapping,
      updatePolicy,
      records: newCount + updateCount + skipCount,
      newCount,
      updateCount,
      skipCount,
      rejectedCount: allRejected.length,
      errors: parsed.errors.slice(0, 100),
      rejected: allRejected.slice(0, 500),
      preview: previewRows,
    });
  } catch (error) {
    console.error("Roster preview failed.", error instanceof Error ? error.message : "Unknown server error");
    return Response.json({ error: "Roster preview is temporarily unavailable." }, { status: 500 });
  }
}
