import { parse } from "csv-parse/sync";
import { normalizeMatriculationNumber } from "@/lib/matriculation";

export const MAX_ROSTER_BYTES = 5 * 1024 * 1024;
export const MAX_ROSTER_ROWS = 10000;

export type RosterRecord = {
  full_name: string;
  matriculation_number: string;
};

export function parseStudentRoster(csv: string) {
  let records: string[][];
  try {
    records = parse(csv, {
      bom: true,
      skip_empty_lines: true,
      relax_column_count: false,
      max_record_size: 4096,
      trim: true,
    });
  } catch {
    return {
      rows: [] as RosterRecord[],
      errors: ["CSV is malformed. Check its quoting and column counts."],
    };
  }

  if (!records.length) {
    return { rows: [] as RosterRecord[], errors: ["The CSV file is empty."] };
  }

  const headers = records[0].map((header) =>
    header.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, ""),
  );
  const nameIndex = headers.indexOf("full_name");
  const matriculationIndex = headers.indexOf("matriculation_number");
  const errors: string[] = [];

  if (nameIndex < 0 || matriculationIndex < 0 || nameIndex === matriculationIndex) {
    return {
      rows: [] as RosterRecord[],
      errors: ["CSV must include full_name and matriculation_number columns."],
    };
  }
  if (headers.filter((header) => header === "full_name").length !== 1 ||
      headers.filter((header) => header === "matriculation_number").length !== 1) {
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
