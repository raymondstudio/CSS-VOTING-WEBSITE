import assert from "node:assert/strict";
import test from "node:test";
import { parseStudentRoster } from "../lib/roster-import";

test("parses UTF-8 headers, quoted names, extra columns, and normalized matriculation numbers", () => {
  const parsed = parseStudentRoster(
    "\uFEFFFull Name,Matriculation Number,Unused\n\"Amina, Zainab\", 2024 / CS / 01 ,ignored\n",
  );
  assert.deepEqual(parsed.errors, []);
  assert.deepEqual(parsed.rows, [{
    full_name: "Amina, Zainab",
    matriculation_number: "2024/CS/01",
  }]);
});

test("rejects normalized duplicate matriculation numbers and reports both row numbers", () => {
  const parsed = parseStudentRoster(
    "full_name,matriculation_number\nStudent One,cs 001\nStudent Two,CS001\n",
  );
  assert.equal(parsed.rows.length, 1);
  assert.match(parsed.errors[0], /Rows 2 and 3: duplicate matriculation number/);
});

test("rejects missing identity headers and malformed row lengths", () => {
  const missingHeader = parseStudentRoster("name,matriculation_number\nStudent,CS001\n");
  assert.match(missingHeader.errors[0], /must include full_name/);

  const malformed = parseStudentRoster("full_name,matriculation_number\nStudent,CS001,extra\n");
  assert.match(malformed.errors[0], /malformed/);
});
