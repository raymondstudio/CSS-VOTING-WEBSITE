import "server-only";

import { createHash, randomBytes } from "node:crypto";
import { normalizeMatriculationNumber } from "@/lib/matriculation";

export function createActivationCode() {
  return randomBytes(24).toString("base64url");
}

export function hashActivationCode(code: string) {
  return createHash("sha256").update(code, "utf8").digest("hex");
}

export function authAliasForStudent(studentId: string) {
  return `student-${studentId}@login.invalid`;
}
