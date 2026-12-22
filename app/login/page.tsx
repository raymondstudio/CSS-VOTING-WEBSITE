"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowRight, Eye, EyeOff, LockKeyhole } from "lucide-react";
import { DepartmentBrand } from "@/components/brand";
import { createBrowserClient } from "@supabase/ssr";

export default function LoginPage() {
  const router = useRouter();
  const [showPassword, setShowPassword] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const configured = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (!configured) {
      setError("Supabase is not configured yet. Add the environment variables to enable student authentication.");
      return;
    }
    setLoading(true);
    try {
      const supabase = createBrowserClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      );
      const { error: signInError } = await supabase.auth.signInWithPassword({ email, password });
      if (signInError) throw signInError;
      router.push("/portal");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to sign in.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="grid min-h-screen bg-ivory lg:grid-cols-[1.05fr_.95fr]">
      <section className="flex min-h-72 flex-col justify-between bg-navy p-6 text-white sm:p-10 lg:min-h-screen lg:p-12">
        <DepartmentBrand inverse />
        <div className="hidden max-w-xl lg:block">
          <div className="mb-8 h-px w-16 bg-brass" />
          <blockquote className="text-4xl font-semibold leading-tight tracking-tight">
            A secure process for choosing those who represent us.
          </blockquote>
          <p className="mt-5 text-sm text-white/55">FUTMINNA Cyber Security Department</p>
        </div>
        <p className="hidden text-xs text-white/35 lg:block">Authorized student access only</p>
      </section>

      <section className="flex items-center justify-center px-5 py-12 sm:px-10">
        <div className="w-full max-w-md">
          <Link href="/" className="mb-12 text-sm font-semibold text-navy/55 hover:text-navy">← Back to election</Link>
          <div className="mt-10 flex size-12 items-center justify-center border border-navy/10 bg-white text-cobalt">
            <LockKeyhole className="size-5" />
          </div>
          <h1 className="mt-7 text-4xl font-semibold tracking-tight text-navy">Student sign in</h1>
          <p className="mt-3 text-sm leading-6 text-navy/60">Sign in with the institutional account assigned to your authorized student record.</p>

          <form onSubmit={handleSubmit} className="mt-8 space-y-5">
            <label className="block">
              <span className="mb-2 block text-xs font-bold uppercase tracking-[0.14em] text-navy/55">Institutional email</span>
              <input
                required
                type="email"
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                className="h-13 w-full border border-navy/15 bg-white px-4 text-sm text-navy outline-none transition focus:border-cobalt"
                placeholder="name@futminna.edu.ng"
              />
            </label>
            <label className="block">
              <span className="mb-2 block text-xs font-bold uppercase tracking-[0.14em] text-navy/55">Password</span>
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
            </label>
            {error && <div role="alert" className="border-l-2 border-red bg-red/8 px-4 py-3 text-sm text-navy">{error}</div>}
            <button disabled={loading} type="submit" className="flex h-13 w-full items-center justify-center gap-3 bg-cobalt text-sm font-bold text-white transition hover:bg-[#3557de] disabled:cursor-not-allowed disabled:opacity-60">
              {loading ? "Signing in…" : "Continue"} <ArrowRight className="size-4" />
            </button>
          </form>
        </div>
      </section>
    </main>
  );
}
