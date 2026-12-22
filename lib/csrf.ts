export function isSameOriginRequest(request: Request) {
  const origin = request.headers.get("origin");
  const host = (
    request.headers.get("x-forwarded-host") ??
    request.headers.get("host")
  )?.split(",")[0].trim();
  if (!origin || !host) return false;

  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}
