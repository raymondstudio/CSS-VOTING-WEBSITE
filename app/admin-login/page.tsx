"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { LockKeyhole } from "lucide-react";
import { DepartmentBrand } from "@/components/brand";
import { signInAdmin } from "./actions";

export default function AdminLoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setLoading(true);
    try {
      const result = await signInAdmin(email, password);
      if (!("destination" in result) || !result.destination) {
        setError(("error" in result && result.error) || "Unable to sign in.");
        return;
      }
      router.replace(result.destination);
      router.refresh();
    } catch {
      setError("Administrator authentication is unavailable. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="grid min-h-screen bg-ivory lg:grid-cols-[1fr_1fr]">
      <section className="flex min-h-36 flex-col justify-between bg-navy p-6 text-white sm:min-h-64 sm:p-10 lg:min-h-screen">
        <DepartmentBrand inverse />
        <div className="hidden max-w-xl lg:block">
          <div className="mb-8 h-px w-16 bg-gold" />
          <p className="text-4xl font-semibold leading-tight tracking-tight">Election operations are restricted to designated administrators.</p>
        </div>
      </section>
      <section className="flex items-center justify-center px-5 py-8 sm:px-10 sm:py-12">
        <div className="w-full max-w-md">
          <Link href="/" className="text-sm font-semibold text-navy/55 hover:text-navy">← Public site</Link>
          <div className="mt-6 grid size-12 place-items-center border border-navy/10 bg-white text-cobalt sm:mt-10">
            <LockKeyhole className="size-5" />
          </div>
          <h1 className="mt-5 text-4xl font-semibold tracking-tight text-navy sm:mt-7">Administrator sign in</h1>
          <p className="mt-3 text-sm leading-6 text-navy/60">Use the administrator Auth account created and assigned a role through the trusted setup process.</p>
          <form onSubmit={handleSubmit} className="mt-8 space-y-5">
            <label className="block">
              <span className="mb-2 block text-xs font-bold uppercase tracking-[0.14em] text-navy/55">Administrator email</span>
              <input
                required
                type="email"
                autoComplete="username"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                className="h-13 w-full border border-navy/15 bg-white px-4 text-sm outline-none focus:border-cobalt"
              />
            </label>
            <label className="block">
              <span className="mb-2 block text-xs font-bold uppercase tracking-[0.14em] text-navy/55">Password</span>
              <input
                required
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className="h-13 w-full border border-navy/15 bg-white px-4 text-sm outline-none focus:border-cobalt"
              />
            </label>
            {error && <p role="alert" className="border-l-2 border-red bg-red/8 px-4 py-3 text-sm text-navy">{error}</p>}
            <button disabled={loading} className="action-primary h-13 w-full text-sm font-bold disabled:opacity-60">
              {loading ? "Verifying…" : "Continue"}
            </button>
          </form>
        </div>
      </section>
    </main>
  );
}
