"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { requestStudentEmailVerification } from "./actions";

export function EmailSetupForm({ initialEmail }: { initialEmail: string }) {
  const router = useRouter();
  const [email, setEmail] = useState(initialEmail);
  const [sentTo, setSentTo] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);

  async function sendConfirmationLink(event: React.FormEvent<HTMLFormElement>) {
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
        setError("A confirmation link could not be sent. Please try again.");
        return;
      }
      setSentTo(targetEmail);
      setEmail(targetEmail);
      setMessage(`A confirmation link was sent to ${targetEmail}. Open the link in that email to finish setting up your account.`);
    } catch {
      setError("Unable to send a confirmation link. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mt-7 space-y-6">
      <form onSubmit={sendConfirmationLink} className="space-y-4">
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
          {loading ? "Sending…" : sentTo ? "Resend confirmation link" : "Send confirmation link"}
        </button>
      </form>

      {sentTo && <p className="text-sm leading-6 text-navy/60">Check your inbox and spam folder for the confirmation link.</p>}

      {message && <p role="status" className="border-l-2 border-[#4f9a72] bg-ivory px-4 py-3 text-sm text-navy">{message}</p>}
      {error && <p role="alert" className="border-l-2 border-red bg-red/8 px-4 py-3 text-sm text-navy">{error}</p>}
    </div>
  );
}
