"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { startBallot } from "@/app/portal/ballot/actions";

export function StartBallotButton({ electionId }: { electionId: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState("");

  function handleStart() {
    setError("");
    startTransition(async () => {
      try {
        const result = await startBallot(electionId);
        if (result.error) {
          setError(result.error);
          return;
        }
        router.refresh();
      } catch {
        setError("Unable to start the ballot. Please try again.");
      }
    });
  }

  return (
    <div>
      <button
        type="button"
        onClick={handleStart}
        disabled={pending}
        className="inline-flex h-12 items-center gap-3 bg-cobalt px-5 text-sm font-bold text-white disabled:opacity-60"
      >
        {pending ? "Starting ballot…" : "Start my ballot"} <ArrowRight className="size-4" />
      </button>
      {error && <p role="alert" className="mt-3 text-sm text-red">{error}</p>}
    </div>
  );
}
