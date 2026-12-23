"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowRight, Eye, EyeOff, LockKeyhole } from "lucide-react";
import { DepartmentBrand } from "@/components/brand";
import { signInStudent } from "./actions";

export default function LoginPage() {
  const router = useRouter();
  const [showPassword, setShowPassword] = useState(false);
  const [matriculationNumber, setMatriculationNumber] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setLoading(true);
    try {
      const result = await signInStudent(matriculationNumber, password);
      if (!("destination" in result) || !result.destination) {
        setError(("error" in result && result.error) || "Unable to sign in.");
        return;
      }
      router.push(result.destination);
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to sign in.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="grid min-h-screen bg-ivory lg:grid-cols-[1.05fr_.95fr]">
      <section className="flex min-h-36 flex-col justify-between bg-navy p-6 text-white sm:min-h-72 sm:p-10 lg:min-h-screen lg:p-12">
        <DepartmentBrand inverse />
        <div className="hidden max-w-xl lg:block">
          <div className="mb-8 h-px w-16 bg-gold" />
          <blockquote className="text-4xl font-semibold leading-tight tracking-tight">
            A secure process for choosing those who represent us.
          </blockquote>
          <p className="mt-5 text-sm text-white/55">FUTMINNA Cyber Security Department</p>
        </div>
        <p className="hidden text-xs text-white/35 lg:block">Authorized student access only</p>
      </section>

      <section className="flex items-center justify-center px-5 py-8 sm:px-10 sm:py-12">
        <div className="w-full max-w-md">
          <Link href="/" className="mb-8 text-sm font-semibold text-navy/55 hover:text-navy sm:mb-12">← Back to election</Link>
          <div className="mt-6 flex size-12 items-center justify-center border border-navy/10 bg-white text-cobalt sm:mt-10">
            <LockKeyhole className="size-5" />
          </div>
          <h1 className="mt-5 text-4xl font-semibold tracking-tight text-navy sm:mt-7">Student sign in</h1>
          <p className="mt-2 text-sm leading-6 text-navy/60 sm:mt-3">Sign in with your matriculation number. On your first sign-in, your password is your Student ID.</p>

          <form onSubmit={handleSubmit} className="mt-6 space-y-5 sm:mt-8">
            <label className="block">
              <span className="mb-2 block text-xs font-bold uppercase tracking-[0.14em] text-navy/55">Matriculation number</span>
              <input
                required
                type="text"
                autoComplete="username"
                value={matriculationNumber}
                onChange={(event) => setMatriculationNumber(event.target.value)}
                className="h-13 w-full border border-navy/15 bg-white px-4 text-sm text-navy outline-none transition focus:border-cobalt"
                placeholder="Enter your matriculation number"
              />
            </label>
            <label className="block">
              <span className="mb-2 block text-xs font-bold uppercase tracking-[0.14em] text-navy/55">Password (initially your Student ID)</span>
              <span className="relative block">
                <input
                  required
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  className="h-13 w-full border border-navy/15 bg-white px-4 pr-12 text-sm text-navy outline-none transition focus:border-cobalt"
                  placeholder="Enter your password"
                />
                <button type="button" onClick={() => setShowPassword((value) => !value)} className="absolute right-3 top-1/2 -translate-y-1/2 p-2 text-navy/45" aria-label={showPassword ? "Hide password" : "Show password"}>
                  {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </span>
              <span className="mt-2 block text-xs leading-5 text-navy/50">
                Your Student ID is only a temporary first password. You must create a private password and verify a recovery email before you can enter the portal or vote.
              </span>
            </label>
            {error && <div role="alert" className="border-l-2 border-red bg-red/8 px-4 py-3 text-sm text-navy">{error}</div>}
            <button disabled={loading} type="submit" className="action-primary flex h-13 w-full items-center justify-center gap-3 text-sm font-bold disabled:cursor-not-allowed disabled:opacity-60">
              {loading ? "Signing in…" : "Continue"} <ArrowRight className="size-4" />
            </button>
          </form>
          <Link href="/forgot-password" className="mt-5 inline-flex text-sm font-semibold text-cobalt hover:underline">
            Forgot your password?
          </Link>
        </div>
      </section>
    </main>
  );
}
