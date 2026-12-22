import "server-only";

import { createHash, randomBytes } from "node:crypto";

export function normalizeMatriculationNumber(value: string) {
  return value.trim().replace(/\s+/g, "").toUpperCase();
}

export function createActivationCode() {
  return randomBytes(24).toString("base64url");
}

export function hashActivationCode(code: string) {
  return createHash("sha256").update(code, "utf8").digest("hex");
}

export function authAliasForStudent(studentId: string) {
  return `student-${studentId}@login.invalid`;
}
