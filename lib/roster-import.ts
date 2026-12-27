import { parse } from "csv-parse/sync";
import { normalizeMatriculationNumber } from "@/lib/matriculation";

export const MAX_ROSTER_BYTES = 5 * 1024 * 1024;
export const MAX_ROSTER_ROWS = 10000;

export type RosterRecord = {
  full_name: string;
  matriculation_number: string;
};

export type ExtendedRosterRecord = {
  row_number: number;
  full_name: string;
  matriculation_number: string;
  student_id_number: string | null;
  department: string | null;
  level: string | null;
};

export type RejectedRosterRow = {
  row_number: number;
  full_name: string;
  matriculation_number: string;
  student_id_number: string;
  department: string;
  level: string;
  reason: string;
};

export type RosterColumnMapping = {
  full_name: string;
  matriculation_number: string;
  student_id_number?: string;
  department?: string;
  level?: string;
};

export type UpdatePolicy = "skip" | "fill_empty" | "update_safe";

export function normalizeIdentifier(value: string): string {
  return value.trim().replace(/\s+/g, "").toUpperCase();
}

function normalizeHeader(header: string): string {
  return header.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
}

function parseRawCsv(csv: string): { records: string[][]; error: string | null } {
  try {
    const records = parse(csv, {
      bom: true,
      skip_empty_lines: true,
      relax_column_count: false,
      max_record_size: 4096,
      trim: true,
    }) as string[][];
    if (!records.length) {
      return { records: [], error: "The CSV file is empty." };
    }
    return { records, error: null };
  } catch {
    return {
      records: [],
      error: "CSV is malformed. Check its quoting and column counts.",
    };
  }
}

const HEADER_ALIASES: Record<keyof RosterColumnMapping, string[]> = {
  full_name: ["full_name", "fullname", "name", "student_name", "names"],
  matriculation_number: [
    "matriculation_number",
    "matric_number",
    "matric_no",
    "matric",
    "mat_no",
    "matriculation_no",
    "reg_no",
    "registration_number",
  ],
  student_id_number: [
    "student_id_number",
    "student_id",
    "studentid",
    "id_number",
    "sid",
    "student_no",
  ],
  department: ["department", "dept", "programme", "program"],
  level: ["level", "lvl", "year", "class"],
};

export function suggestColumnMapping(headers: string[]): RosterColumnMapping {
  const normalized = headers.map((h) => ({ raw: h, norm: normalizeHeader(h) }));
  const findMatch = (field: keyof RosterColumnMapping): string => {
    for (const alias of HEADER_ALIASES[field]) {
      const match = normalized.find((item) => item.norm === alias);
      if (match) return match.raw;
    }
    return "";
  };

  return {
    full_name: findMatch("full_name"),
    matriculation_number: findMatch("matriculation_number"),
    student_id_number: findMatch("student_id_number") || undefined,
    department: findMatch("department") || undefined,
    level: findMatch("level") || undefined,
  };
}

export function inspectRosterHeaders(csv: string) {
  const { records, error } = parseRawCsv(csv);
  if (error) {
    return {
      headers: [] as string[],
      suggestedMapping: { full_name: "", matriculation_number: "" } as RosterColumnMapping,
      rowCount: 0,
      sampleRows: [] as Record<string, string>[],
      error,
    };
  }

  const headers = records[0].map((h) => h.trim());
  const sampleRows = records.slice(1, 6).map((cols) => {
    const obj: Record<string, string> = {};
    headers.forEach((header, idx) => {
      obj[header] = (cols[idx] ?? "").trim();
    });
    return obj;
  });

  return {
    headers,
    suggestedMapping: suggestColumnMapping(headers),
    rowCount: Math.max(0, records.length - 1),
    sampleRows,
    error: null,
  };
}

export function parseMappedStudentRoster(
  csv: string,
  mapping?: Partial<RosterColumnMapping>,
) {
  const { records, error } = parseRawCsv(csv);
  if (error) {
    return {
      headers: [] as string[],
      mapping: { full_name: "", matriculation_number: "" } as RosterColumnMapping,
      rows: [] as ExtendedRosterRecord[],
      rejected: [] as RejectedRosterRow[],
      errors: [error],
    };
  }

  const headers = records[0].map((h) => h.trim());
  const suggested = suggestColumnMapping(headers);
  const resolved: RosterColumnMapping = {
    full_name: mapping?.full_name !== undefined ? mapping.full_name : suggested.full_name,
    matriculation_number:
      mapping?.matriculation_number !== undefined
        ? mapping.matriculation_number
        : suggested.matriculation_number,
    student_id_number:
      mapping?.student_id_number !== undefined
        ? mapping.student_id_number || undefined
        : suggested.student_id_number,
    department:
      mapping?.department !== undefined
        ? mapping.department || undefined
        : suggested.department,
    level: mapping?.level !== undefined ? mapping.level || undefined : suggested.level,
  };

  const nameIdx = headers.indexOf(resolved.full_name);
  const matricIdx = headers.indexOf(resolved.matriculation_number);
  const sidIdx = resolved.student_id_number ? headers.indexOf(resolved.student_id_number) : -1;
  const deptIdx = resolved.department ? headers.indexOf(resolved.department) : -1;
  const levelIdx = resolved.level ? headers.indexOf(resolved.level) : -1;

  if (nameIdx < 0 || matricIdx < 0) {
    return {
      headers,
      mapping: resolved,
      rows: [] as ExtendedRosterRecord[],
      rejected: [] as RejectedRosterRow[],
      errors: ["Map both Full Name and Matriculation Number columns before previewing."],
    };
  }
  if (nameIdx === matricIdx) {
    return {
      headers,
      mapping: resolved,
      rows: [] as ExtendedRosterRecord[],
      rejected: [] as RejectedRosterRow[],
      errors: ["Full Name and Matriculation Number must map to different CSV columns."],
    };
  }

  const seenMatric = new Map<string, number>();
  const seenSid = new Map<string, number>();
  const rows: ExtendedRosterRecord[] = [];
  const rejected: RejectedRosterRow[] = [];
  const errors: string[] = [];

  for (const [index, columns] of records.slice(1).entries()) {
    const rowNumber = index + 2;
    const rawName = (columns[nameIdx] ?? "").trim();
    const rawMatric = (columns[matricIdx] ?? "").trim();
    const rawSid = sidIdx >= 0 ? (columns[sidIdx] ?? "").trim() : "";
    const rawDept = deptIdx >= 0 ? (columns[deptIdx] ?? "").trim() : "";
    const rawLevel = levelIdx >= 0 ? (columns[levelIdx] ?? "").trim() : "";

    const matriculationNumber = normalizeMatriculationNumber(rawMatric);
    const studentIdNumber = rawSid ? normalizeIdentifier(rawSid) : null;

    const reject = (reason: string) => {
      rejected.push({
        row_number: rowNumber,
        full_name: rawName,
        matriculation_number: matriculationNumber || rawMatric,
        student_id_number: studentIdNumber ?? rawSid,
        department: rawDept,
        level: rawLevel,
        reason,
      });
    };

    if (!rawName || rawName.length > 200) {
      reject("Full name is blank or exceeds 200 characters.");
      continue;
    }
    if (!matriculationNumber || matriculationNumber.length > 64) {
      reject("Matriculation number is blank or exceeds 64 characters.");
      continue;
    }
    if (studentIdNumber && studentIdNumber.length > 64) {
      reject("Student ID exceeds 64 characters.");
      continue;
    }
    if (rawDept.length > 120) {
      reject("Department exceeds 120 characters.");
      continue;
    }
    if (rawLevel.length > 40) {
      reject("Level exceeds 40 characters.");
      continue;
    }

    const prevMatricRow = seenMatric.get(matriculationNumber);
    if (prevMatricRow) {
      reject(`Duplicate matriculation number (first seen on row ${prevMatricRow}).`);
      continue;
    }

    if (studentIdNumber) {
      const prevSidRow = seenSid.get(studentIdNumber);
      if (prevSidRow) {
        reject(`Duplicate Student ID (first seen on row ${prevSidRow}).`);
        continue;
      }
      seenSid.set(studentIdNumber, rowNumber);
    }

    seenMatric.set(matriculationNumber, rowNumber);
    rows.push({
      row_number: rowNumber,
      full_name: rawName,
      matriculation_number: matriculationNumber,
      student_id_number: studentIdNumber,
      department: rawDept || null,
      level: rawLevel || null,
    });
  }

  if (rows.length > MAX_ROSTER_ROWS) {
    errors.push(`Roster exceeds the ${MAX_ROSTER_ROWS.toLocaleString()}-record limit.`);
  }

  return { headers, mapping: resolved, rows, rejected, errors };
}

function escapeCsvCell(value: string | number): string {
  const str = String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replaceAll('"', '""')}"`;
  }
  return str;
}

export function rejectedRowsToCsv(rejected: RejectedRosterRow[]): string {
  const header = "row_number,full_name,matriculation_number,student_id_number,department,level,reason";
  const lines = rejected.map((row) =>
    [
      row.row_number,
      row.full_name,
      row.matriculation_number,
      row.student_id_number,
      row.department,
      row.level,
      row.reason,
    ]
      .map(escapeCsvCell)
      .join(","),
  );
  return [header, ...lines].join("\n");
}

// Preserved legacy strict parser for backward compatibility & existing tests.
export function parseStudentRoster(csv: string) {
  const { records, error } = parseRawCsv(csv);
  if (error) {
    return { rows: [] as RosterRecord[], errors: [error] };
  }

  const headers = records[0].map(normalizeHeader);
  const nameIndex = headers.indexOf("full_name");
  const matriculationIndex = headers.indexOf("matriculation_number");
  const errors: string[] = [];

  if (nameIndex < 0 || matriculationIndex < 0 || nameIndex === matriculationIndex) {
    return {
      rows: [] as RosterRecord[],
      errors: ["CSV must include full_name and matriculation_number columns."],
    };
  }
  if (
    headers.filter((header) => header === "full_name").length !== 1 ||
    headers.filter((header) => header === "matriculation_number").length !== 1
  ) {
    return {
      rows: [] as RosterRecord[],
      errors: ["CSV contains duplicate identity column headers."],
    };
  }

  const seen = new Map<string, number>();
  const rows: RosterRecord[] = [];
  for (const [index, columns] of records.slice(1).entries()) {
    const rowNumber = index + 2;
    const fullName = (columns[nameIndex] ?? "").trim();
    const matriculationNumber = normalizeMatriculationNumber(columns[matriculationIndex] ?? "");
    if (!fullName || fullName.length > 200 || !matriculationNumber || matriculationNumber.length > 64) {
      errors.push(`Row ${rowNumber}: full name or matriculation number is blank or too long.`);
      continue;
    }

    const firstOccurrence = seen.get(matriculationNumber);
    if (firstOccurrence) {
      errors.push(`Rows ${firstOccurrence} and ${rowNumber}: duplicate matriculation number.`);
      continue;
    }
    seen.set(matriculationNumber, rowNumber);
    rows.push({ full_name: fullName, matriculation_number: matriculationNumber });
  }

  if (rows.length > MAX_ROSTER_ROWS) {
    errors.push(`Roster exceeds the ${MAX_ROSTER_ROWS.toLocaleString()}-record limit.`);
  }

  return { rows, errors };
}
