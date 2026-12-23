import { Suspense } from "react";
import { redirect } from "next/navigation";
import { DepartmentBrand } from "@/components/brand";
import { getCurrentUserContext } from "@/lib/auth";
import { ResetPasswordForm } from "./form";

export const instant = false;

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<main className="grid min-h-screen place-items-center bg-ivory px-5 py-12"><p role="status" className="text-sm text-navy/60">Verifying your password-reset session…</p></main>}>
      <ResetPasswordContent />
    </Suspense>
  );
}

async function ResetPasswordContent() {
  const context = await getCurrentUserContext();
  if (!context) redirect("/login?reset=invalid");

  return (
    <main className="grid min-h-screen place-items-center bg-ivory px-5 py-12">
      <section className="w-full max-w-md border border-navy/10 bg-white p-7 sm:p-10">
        <div className="mb-9">
          <DepartmentBrand />
        </div>
        <h1 className="text-3xl font-semibold tracking-tight text-navy">Choose a new password</h1>
        <p className="mt-3 text-sm leading-6 text-navy/60">Use at least 12 characters. You can now sign in with your matriculation number and this password.</p>
        <ResetPasswordForm />
      </section>
    </main>
  );
}
