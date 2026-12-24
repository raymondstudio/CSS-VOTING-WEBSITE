import { connection, NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getSiteUrl } from "@/lib/site-url";

export async function GET(request: NextRequest) {
  await connection();
  const callbackUrl = request.nextUrl;
  const siteUrl = getSiteUrl();
  const requestedNext = callbackUrl.searchParams.get("next");
  const isEmailSetup = requestedNext === "/portal/setup-email";
  const nextPath = requestedNext === "/reset-password" ? "/reset-password" : "/portal";
  const supabase = await createClient();
  const code = callbackUrl.searchParams.get("code");
  const tokenHash = callbackUrl.searchParams.get("token_hash");
  const type = callbackUrl.searchParams.get("type");

  let authError: Error | null = null;
  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    authError = error;
  } else if (tokenHash && (type === "recovery" || type === "email_change")) {
    const { error } = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type,
    });
    authError = error;
  } else {
    authError = new Error("Recovery callback is missing a valid token.");
  }

  if (authError) {
    console.error("Authentication callback failed.", authError.message);
    return NextResponse.redirect(
      new URL(isEmailSetup ? "/portal/setup-email?verification=failed" : "/login?reset=invalid", siteUrl),
    );
  }

  if (isEmailSetup) {
    const { error } = await supabase.rpc("complete_student_email_setup");
    if (error) {
      console.error("Student email setup completion from confirmation link failed.", error.message);
      return NextResponse.redirect(new URL("/portal/setup-email?verification=failed", siteUrl));
    }
  }

  return NextResponse.redirect(new URL(nextPath, siteUrl));
}
