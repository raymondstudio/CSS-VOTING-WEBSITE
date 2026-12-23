"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  requestStudentEmailVerification,
  verifyStudentEmailCode,
} from "./actions";

export function EmailSetupForm({ initialEmail }: { initialEmail: string }) {
  const router = useRouter();
  const [email, setEmail] = useState(initialEmail);
  const [code, setCode] = useState("");
  const [sentTo, setSentTo] = useState(initialEmail);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);

  async function sendCode(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");
    setLoading(true);
    try {
      const result = await requestStudentEmailVerification(email);
      if ("destination" in result && result.destination) {
        router.replace(result.destination);
        router.refresh();
        return;
      }
      if ("error" in result && typeof result.error === "string") {
        setError(result.error);
        return;
      }
      const targetEmail = "sentTo" in result ? result.sentTo : undefined;
      if (typeof targetEmail !== "string") {
        setError("A verification code could not be sent. Please try again.");
        return;
      }
      setSentTo(targetEmail);
      setEmail(targetEmail);
      setMessage(`Verification code sent to ${targetEmail}.`);
    } catch {
      setError("Unable to send a verification code. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  async function verifyCode(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");
    setLoading(true);
    try {
      const result = await verifyStudentEmailCode(code.trim());
      if ("destination" in result && result.destination) {
        router.replace(result.destination);
        router.refresh();
        return;
      }
      setError(("error" in result && result.error) || "Unable to verify the email.");
    } catch {
      setError("Unable to verify the email. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mt-7 space-y-6">
      <form onSubmit={sendCode} className="space-y-4">
        <label className="block">
          <span className="mb-2 block text-xs font-bold uppercase tracking-[0.14em] text-navy/55">Personal email</span>
          <input
            required
            type="email"
            maxLength={254}
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            className="h-13 w-full border border-navy/15 px-4 text-sm outline-none focus:border-cobalt"
          />
        </label>
        <button disabled={loading} className="h-12 w-full border border-gold bg-gold-soft text-sm font-bold text-navy transition hover:bg-gold/40 disabled:opacity-60">
          {loading ? "Sending…" : sentTo ? "Send or resend verification code" : "Send verification code"}
        </button>
      </form>

      {sentTo && (
        <form onSubmit={verifyCode} className="space-y-4 border-t border-navy/10 pt-5">
          <p className="text-sm leading-6 text-navy/60">
            Enter the six-digit code sent to <span className="font-semibold text-navy">{sentTo}</span>.
          </p>
          <label className="block">
            <span className="mb-2 block text-xs font-bold uppercase tracking-[0.14em] text-navy/55">Verification code</span>
            <input
              required
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              pattern="[0-9]{6}"
              value={code}
              onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
              className="h-13 w-full border border-navy/15 px-4 text-center font-mono text-lg tracking-[0.3em] outline-none focus:border-cobalt"
            />
          </label>
          <button disabled={loading} className="action-primary h-12 w-full text-sm font-bold disabled:opacity-60">
            {loading ? "Verifying…" : "Verify email"}
          </button>
        </form>
      )}

      {message && <p role="status" className="border-l-2 border-[#4f9a72] bg-ivory px-4 py-3 text-sm text-navy">{message}</p>}
      {error && <p role="alert" className="border-l-2 border-red bg-red/8 px-4 py-3 text-sm text-navy">{error}</p>}
    </div>
  );
}
