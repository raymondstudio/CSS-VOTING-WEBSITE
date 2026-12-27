import assert from "node:assert/strict";
import test from "node:test";
import {
  inspectRosterHeaders,
  parseMappedStudentRoster,
  rejectedRowsToCsv,
  suggestColumnMapping,
} from "../lib/roster-import";

test("auto-suggests column mappings from common institutional CSV headers", () => {
  const mapping = suggestColumnMapping([
    "Student Name",
    "Matric No",
    "Student ID",
    "Dept",
    "Level",
  ]);
  assert.equal(mapping.full_name, "Student Name");
  assert.equal(mapping.matriculation_number, "Matric No");
  assert.equal(mapping.student_id_number, "Student ID");
  assert.equal(mapping.department, "Dept");
  assert.equal(mapping.level, "Level");
});

test("inspects headers and returns row count and sample rows without mutating data", () => {
  const csv = "Full Name,Matriculation Number,Student ID,Department,Level\nAlice Doe,2024/CS/001,S1001,Cyber Security,200L\nBob Smith,2024/CS/002,S1002,Cyber Security,300L\n";
  const result = inspectRosterHeaders(csv);
  assert.equal(result.error, null);
  assert.equal(result.rowCount, 2);
  assert.equal(result.sampleRows.length, 2);
  assert.equal(result.suggestedMapping.student_id_number, "Student ID");
});

test("parses mapped records, normalizes identifiers, and separates invalid & duplicate rows", () => {
  const csv = [
    "Name,Mat No,SID,Dept,Year",
    "Alice Doe, 2024 / cs / 001 , s 1001 ,Cyber Security,200L",
    ",2024/CS/002,S1002,Cyber Security,200L",
    "Bob Duplicate Matric,2024/CS/001,S1003,Cyber Security,300L",
    "Carol Duplicate SID,2024/CS/004,S1001,Cyber Security,400L",
    "Dave Valid,2024/CS/005,S1005,Cyber Security,300L",
  ].join("\n");

  const parsed = parseMappedStudentRoster(csv, {
    full_name: "Name",
    matriculation_number: "Mat No",
    student_id_number: "SID",
    department: "Dept",
    level: "Year",
  });

  assert.deepEqual(parsed.errors, []);
  assert.equal(parsed.rows.length, 2);
  assert.equal(parsed.rows[0].matriculation_number, "2024/CS/001");
  assert.equal(parsed.rows[0].student_id_number, "S1001");
  assert.equal(parsed.rows[1].matriculation_number, "2024/CS/005");

  assert.equal(parsed.rejected.length, 3);
  assert.match(parsed.rejected[0].reason, /blank/i);
  assert.match(parsed.rejected[1].reason, /Duplicate matriculation number/i);
  assert.match(parsed.rejected[2].reason, /Duplicate Student ID/i);
});

test("handles 1,500 student records efficiently without data loss", () => {
  const lines = ["full_name,matriculation_number,student_id_number,department,level"];
  for (let i = 1; i <= 1500; i += 1) {
    lines.push(`Student ${i},2024/CS/${String(i).padStart(4, "0")},SID${String(i).padStart(5, "0")},Cyber Security,${((i % 4) + 1) * 100}L`);
  }
  const parsed = parseMappedStudentRoster(lines.join("\n"));
  assert.deepEqual(parsed.errors, []);
  assert.equal(parsed.rejected.length, 0);
  assert.equal(parsed.rows.length, 1500);
});

test("exports rejected rows cleanly as escaped CSV", () => {
  const csv = rejectedRowsToCsv([
    {
      row_number: 3,
      full_name: 'O\'Brien, "Sam"',
      matriculation_number: "2024/CS/001",
      student_id_number: "S1001",
      department: "Cyber Security",
      level: "200L",
      reason: "Duplicate matriculation number (first seen on row 2).",
    },
  ]);
  assert.match(csv, /^row_number,full_name,matriculation_number,student_id_number,department,level,reason\n/);
  assert.match(csv, /"O'Brien, ""Sam"""/);
  assert.match(csv, /Duplicate matriculation number/);
});
