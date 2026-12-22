export function normalizeMatriculationNumber(value: string) {
  return value.trim().replace(/\s+/g, "").toUpperCase();
}
