"use server";

import { cookies } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import {
  authAliasForStudent,
  hashActivationCode,
} from "@/lib/student-auth";
import { normalizeMatriculationNumber } from "@/lib/matriculation";

const genericSignInError = "The matriculation number or password is incorrect, or the account is not active.";

export async function signInStudent(matriculationNumber: string, password: string) {
  const matriculation = normalizeMatriculationNumber(matriculationNumber);
  if (!matriculation || matriculation.length > 64 || !password || password.length > 256) {
    return { error: genericSignInError };
  }

  try {
    const admin = createAdminClient();
    const { data: student, error: lookupError } = await admin
      .from("authorized_students")
      .select("id, eligible, account_status, password_setup_required")
      .eq("matriculation_number", matriculation)
      .maybeSingle();

    if (lookupError) {
      console.error("Student sign-in lookup failed.", lookupError.message);
      return { error: "Authentication is temporarily unavailable. Please try again." };
    }
    if (
      !student ||
      !student.eligible ||
      student.account_status !== "verified"
    ) {
      return { error: genericSignInError };
    }

    const supabase = await createClient();
    const { error: signInError } = await supabase.auth.signInWithPassword({
      email: authAliasForStudent(student.id),
      password,
    });
    if (signInError) return { error: genericSignInError };

    if (student.password_setup_required) {
      const { error: redeemError } = await supabase.rpc(
        "redeem_student_activation_code",
        { p_code_hash: hashActivationCode(password) },
      );
      if (redeemError) {
        await supabase.auth.signOut();
        console.error("Student activation-code redemption failed.", redeemError.message);
        return { error: genericSignInError };
      }
      const cookieStore = await cookies();
      cookieStore.set(
        "student-activation-code-hash",
        hashActivationCode(password),
        {
          httpOnly: true,
          secure: process.env.NODE_ENV === "production",
          sameSite: "lax",
          path: "/",
          maxAge: 24 * 60 * 60,
        },
      );
    } else {
      const cookieStore = await cookies();
      cookieStore.set("student-activation-code-hash", "", {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
        maxAge: 0,
      });
    }

    return {
      destination: student.password_setup_required
        ? "/portal/setup-password"
        : "/portal",
    };
  } catch (error) {
    console.error(
      "Student sign-in service failed.",
      error instanceof Error ? error.message : "Unknown server error",
    );
    return { error: "Authentication is temporarily unavailable. Please try again." };
  }
}
