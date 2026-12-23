"use client";

import Link from "next/link";
import { useState } from "react";
import { DepartmentBrand } from "@/components/brand";
import { requestStudentPasswordReset } from "./actions";

export default function ForgotPasswordPage() {
  const [matriculationNumber, setMatriculationNumber] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    setLoading(true);
    try {
      const result = await requestStudentPasswordReset(matriculationNumber);
      setMessage(result.message);
    } catch {
      setMessage("If the account has a verified recovery email, password reset instructions will be sent.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="grid min-h-screen place-items-center bg-ivory px-5 py-12">
      <section className="w-full max-w-md border border-navy/10 bg-white p-7 sm:p-10">
        <div className="mb-9">
          <DepartmentBrand />
        </div>
        <h1 className="text-3xl font-semibold tracking-tight text-navy">Reset your password</h1>
        <p className="mt-3 text-sm leading-6 text-navy/60">
          Enter your matriculation number. If your account has a verified recovery email, we’ll send reset instructions there.
        </p>
        <form onSubmit={handleSubmit} className="mt-7 space-y-5">
          <label className="block">
            <span className="mb-2 block text-xs font-bold uppercase tracking-[0.14em] text-navy/55">Matriculation number</span>
            <input
              required
              autoComplete="username"
              value={matriculationNumber}
              onChange={(event) => setMatriculationNumber(event.target.value)}
              className="h-13 w-full border border-navy/15 px-4 text-sm outline-none focus:border-cobalt"
            />
          </label>
          {message && <p role="status" className="border-l-2 border-[#4f9a72] bg-ivory px-4 py-3 text-sm leading-6 text-navy">{message}</p>}
          <button disabled={loading} className="action-primary h-12 w-full text-sm font-bold disabled:opacity-60">
            {loading ? "Submitting…" : "Send reset instructions"}
          </button>
        </form>
        <Link href="/login" className="mt-5 inline-flex text-sm font-semibold text-cobalt hover:underline">Back to sign in</Link>
      </section>
    </main>
  );
}
