import { requireStudent } from "@/lib/auth";
import { EmailSetupForm } from "./form";

export default async function SetupEmailPage() {
  const context = await requireStudent({
    allowEmailSetup: true,
  });
  if (!context.student.email_setup_required) {
    return <main className="px-5 py-12 text-center text-sm text-navy/60">Your recovery email is already verified.</main>;
  }

  return (
    <main className="grid min-h-[calc(100vh-80px)] place-items-center px-5 py-12">
      <section className="w-full max-w-lg border border-navy/10 bg-white p-7 sm:p-10">
        <h1 className="text-3xl font-semibold tracking-tight text-navy">Verify your recovery email</h1>
        <p className="mt-3 text-sm leading-6 text-navy/60">
          A verified email is required before portal and voting access. We use it for password recovery; it is not shown to other students.
        </p>
        <EmailSetupForm initialEmail={context.user.new_email ?? ""} />
      </section>
    </main>
  );
}
