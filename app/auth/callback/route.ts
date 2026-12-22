import { connection, NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getSiteUrl } from "@/lib/site-url";

export async function GET(request: NextRequest) {
  await connection();
  const callbackUrl = request.nextUrl;
  const siteUrl = getSiteUrl();
  const nextPath =
    callbackUrl.searchParams.get("next") === "/reset-password"
      ? "/reset-password"
      : "/portal";
  const supabase = await createClient();
  const code = callbackUrl.searchParams.get("code");
  const tokenHash = callbackUrl.searchParams.get("token_hash");
  const type = callbackUrl.searchParams.get("type");

  let authError: Error | null = null;
  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    authError = error;
  } else if (tokenHash && type === "recovery") {
    const { error } = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type: "recovery",
    });
    authError = error;
  } else {
    authError = new Error("Recovery callback is missing a valid token.");
  }

  if (authError) {
    console.error("Password recovery callback failed.", authError.message);
    return NextResponse.redirect(new URL("/login?reset=invalid", siteUrl));
  }

  return NextResponse.redirect(new URL(nextPath, siteUrl));
}
