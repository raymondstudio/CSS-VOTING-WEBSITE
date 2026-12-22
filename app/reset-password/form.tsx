"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { updateRecoveredPassword } from "./actions";

export function ResetPasswordForm() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setLoading(true);
    try {
      const result = await updateRecoveredPassword(password, confirmation);
      if ("destination" in result && result.destination) {
        router.replace(result.destination);
        router.refresh();
        return;
      }
      setError(("error" in result && result.error) || "Unable to update the password.");
    } catch {
      setError("Unable to update the password. Request a new reset link if this continues.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="mt-7 space-y-5">
      <label className="block">
        <span className="mb-2 block text-xs font-bold uppercase tracking-[0.14em] text-navy/55">New password</span>
        <input required minLength={12} maxLength={128} type="password" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} className="h-13 w-full border border-navy/15 px-4 text-sm outline-none focus:border-cobalt" />
      </label>
      <label className="block">
        <span className="mb-2 block text-xs font-bold uppercase tracking-[0.14em] text-navy/55">Confirm new password</span>
        <input required minLength={12} maxLength={128} type="password" autoComplete="new-password" value={confirmation} onChange={(event) => setConfirmation(event.target.value)} className="h-13 w-full border border-navy/15 px-4 text-sm outline-none focus:border-cobalt" />
      </label>
      {error && <p role="alert" className="border-l-2 border-red bg-red/8 px-4 py-3 text-sm text-navy">{error}</p>}
      <button disabled={loading} className="h-12 w-full bg-cobalt text-sm font-bold text-white disabled:opacity-60">
        {loading ? "Updating…" : "Update password"}
      </button>
    </form>
  );
}
