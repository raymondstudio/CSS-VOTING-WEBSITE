"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LockKeyhole } from "lucide-react";
import { setStudentPassword } from "./actions";

export default function SetupPasswordPage() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setLoading(true);
    try {
      const result = await setStudentPassword(password, confirmation, email);
      if (!("destination" in result) || !result.destination) {
        setError(("error" in result && result.error) || "Unable to update account setup.");
        return;
      }
      router.replace(result.destination);
      router.refresh();
    } catch {
      setError("Unable to save your account setup. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="grid min-h-[calc(100vh-80px)] place-items-center px-5 py-12">
      <section className="w-full max-w-lg border border-navy/10 bg-white p-7 sm:p-10">
        <div className="grid size-12 place-items-center border border-navy/10 text-cobalt">
          <LockKeyhole className="size-5" />
        </div>
        <h1 className="mt-6 text-3xl font-semibold tracking-tight text-navy">Secure your account</h1>
        <p className="mt-3 text-sm leading-6 text-navy/60">
          Replace your temporary Student ID password with a private password, then verify your personal email. Portal access and voting remain locked until the email is verified.
        </p>
        <form onSubmit={handleSubmit} className="mt-7 space-y-5">
          <label className="block">
            <span className="mb-2 block text-xs font-bold uppercase tracking-[0.14em] text-navy/55">Personal recovery email</span>
            <input
              required
              type="email"
              maxLength={254}
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="h-13 w-full border border-navy/15 px-4 text-sm outline-none focus:border-cobalt"
              placeholder="you@example.com"
            />
            <span className="mt-2 block text-xs leading-5 text-navy/50">
              We’ll send a verification code. Your address is not added to the student roster.
            </span>
          </label>
          <label className="block">
            <span className="mb-2 block text-xs font-bold uppercase tracking-[0.14em] text-navy/55">New password</span>
            <input
              required
              minLength={12}
              maxLength={128}
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="h-13 w-full border border-navy/15 px-4 text-sm outline-none focus:border-cobalt"
            />
          </label>
          <label className="block">
            <span className="mb-2 block text-xs font-bold uppercase tracking-[0.14em] text-navy/55">Confirm password</span>
            <input
              required
              minLength={12}
              maxLength={128}
              type="password"
              autoComplete="new-password"
              value={confirmation}
              onChange={(event) => setConfirmation(event.target.value)}
              className="h-13 w-full border border-navy/15 px-4 text-sm outline-none focus:border-cobalt"
            />
          </label>
          {error && <p role="alert" className="border-l-2 border-red bg-red/8 px-4 py-3 text-sm text-navy">{error}</p>}
          <button disabled={loading} className="h-13 w-full bg-cobalt text-sm font-bold text-white disabled:opacity-60">
            {loading ? "Securing account…" : "Save and send verification code"}
          </button>
        </form>
      </section>
    </main>
  );
}
