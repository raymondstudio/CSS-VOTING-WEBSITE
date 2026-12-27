"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, Check, LockKeyhole } from "lucide-react";
import { finalizeBallot, saveDraftSelection } from "@/app/portal/ballot/actions";
import type { PublicPosition } from "@/lib/election-data";

export function BallotForm({
  electionId,
  ballotId,
  positions,
  initialSelections,
}: {
  electionId: string;
  ballotId: string;
  positions: PublicPosition[];
  initialSelections: Record<string, string[]>;
}) {
  const router = useRouter();
  const [positionIndex, setPositionIndex] = useState(0);
  const [selections, setSelections] = useState<Record<string, string[]>>(initialSelections);
  const [reviewing, setReviewing] = useState(false);
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  const complete = useMemo(
    () =>
      positions.length > 0 &&
      positions.every((position) => (selections[position.id]?.length ?? 0) >= 1),
    [positions, selections],
  );

  if (!positions.length) {
    return (
      <p className="border border-navy/10 bg-white p-6 text-sm text-navy/60">
        No active positions are configured for this election.
      </p>
    );
  }

  const position = positions[positionIndex];
  const maxPicks = position.max_selections ?? 1;
  const currentPicks = selections[position.id] ?? [];

  function choose(candidateId: string) {
    setError("");
    startTransition(async () => {
      try {
        const result = await saveDraftSelection(
          electionId,
          ballotId,
          position.id,
          candidateId,
          maxPicks,
        );
        if (result.error) {
          setError(result.error);
          return;
        }
        setSelections((current) => {
          const prev = current[position.id] ?? [];
          if (maxPicks <= 1) {
            return { ...current, [position.id]: [candidateId] };
          }
          if (result.action === "deselected") {
            return { ...current, [position.id]: prev.filter((id) => id !== candidateId) };
          }
          return { ...current, [position.id]: [...prev, candidateId] };
        });
      } catch {
        setError("Unable to save this selection. Please try again.");
      }
    });
  }

  function submit() {
    if (!complete) return;
    setError("");
    startTransition(async () => {
      try {
        const result = await finalizeBallot(electionId);
        if (result.error) {
          setError(result.error);
          return;
        }
        router.replace("/portal?submitted=1");
        router.refresh();
      } catch {
        setError("Ballot submission failed. Your saved draft has not been confirmed as submitted.");
      }
    });
  }

  if (reviewing) {
    return (
      <main className="px-5 py-8 sm:px-8 lg:px-10">
        <button type="button" onClick={() => setReviewing(false)} className="inline-flex items-center gap-2 text-sm font-semibold text-navy/55">
          <ArrowLeft className="size-4" /> Back to positions
        </button>
        <h1 className="mt-7 text-3xl font-semibold text-navy">Review your ballot</h1>
        <p className="mt-3 text-sm text-navy/55">Review each selection. Your choices remain changeable until final submission.</p>
        <div className="mt-8 max-w-4xl border border-navy/10 bg-white">
          {positions.map((item, index) => {
            const chosenIds = selections[item.id] ?? [];
            const chosenCandidates = item.candidates.filter((entry) => chosenIds.includes(entry.id));
            return (
              <div key={item.id} className="flex items-center gap-5 border-b border-navy/10 p-5 last:border-b-0 sm:p-6">
                <div className="grid size-12 shrink-0 place-items-center bg-navy text-xs font-semibold text-white">
                  {chosenCandidates[0]?.full_name.split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase() ?? "—"}
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-bold uppercase tracking-[0.14em] text-navy/45">{item.title}</p>
                  <p className="mt-1 font-semibold text-navy">
                    {chosenCandidates.length
                      ? chosenCandidates.map((c) => c.full_name).join(", ")
                      : "No selection"}
                  </p>
                </div>
                <button type="button" onClick={() => { setPositionIndex(index); setReviewing(false); }} className="ml-auto text-sm font-bold text-cobalt">Change</button>
              </div>
            );
          })}
        </div>
        <div className="mt-6 max-w-4xl border-l-2 border-red bg-white px-5 py-4">
          <div className="flex gap-3">
            <LockKeyhole className="mt-0.5 size-4 shrink-0 text-red" />
            <p className="text-sm leading-6 text-navy/60">Final submission records participation separately from your choices. A submitted ballot cannot be changed.</p>
          </div>
        </div>
        {error && <p role="alert" className="mt-4 text-sm text-red">{error}</p>}
        <button type="button" disabled={!complete || pending} onClick={submit} className="action-primary mt-6 h-13 px-6 text-sm font-bold disabled:cursor-not-allowed disabled:opacity-50">
          {pending ? "Submitting…" : "Submit my ballot"}
        </button>
      </main>
    );
  }

  return (
    <main className="px-5 py-8 sm:px-8 lg:px-10">
      <div className="flex max-w-5xl items-center gap-3 overflow-x-auto pb-2">
        {positions.map((item, index) => {
          const hasSelection = (selections[item.id]?.length ?? 0) > 0;
          return (
            <button key={item.id} type="button" onClick={() => setPositionIndex(index)} className="min-w-24 flex-1 text-left">
              <div className="h-1 bg-navy/10">
                <div className={`h-full transition-all ${hasSelection ? "w-full bg-gold" : index === positionIndex ? "w-1/2 bg-gold" : "w-0"}`} />
              </div>
              <p className={`mt-2 truncate text-xs ${hasSelection ? "font-bold text-cobalt" : "text-navy/45"}`}>{item.title}</p>
            </button>
          );
        })}
      </div>

      <div className="mt-9">
        <p className="text-xs font-bold uppercase tracking-[0.16em] text-cobalt">
          Position {positionIndex + 1} of {positions.length}
        </p>
        <h1 className="mt-2 text-3xl font-semibold text-navy">{position.title}</h1>
        <p className="mt-3 max-w-2xl text-sm leading-6 text-navy/55">
          {position.description ? `${position.description} ` : ""}
          {maxPicks > 1
            ? `Select between 1 and ${maxPicks} candidates (${currentPicks.length} selected).`
            : "Choose one candidate. Your saved selection can be changed until the ballot is submitted."}
        </p>
      </div>

      <div className="mt-8 grid max-w-5xl gap-5 md:grid-cols-2">
        {position.candidates.map((candidate) => {
          const selected = currentPicks.includes(candidate.id);
          return (
            <article key={candidate.id} className={`border bg-white transition ${selected ? "border-gold shadow-[0_0_0_2px_#f7c948]" : "border-navy/10"}`}>
              <div className="flex items-start gap-5 p-6">
                <div className="grid size-16 shrink-0 place-items-center bg-navy text-lg font-semibold text-white">
                  {candidate.full_name.split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase()}
                </div>
                <div>
                  <p className="text-xs font-bold uppercase tracking-[0.14em] text-cobalt">{position.title}</p>
                  <h2 className="mt-2 text-xl font-semibold text-navy">{candidate.full_name}</h2>
                  {candidate.level && <p className="mt-1 text-xs text-navy/45">{candidate.level}</p>}
                </div>
              </div>
              <div className="border-t border-navy/10 px-6 py-5">
                <p className="text-sm leading-6 text-navy/55">{candidate.manifesto ?? candidate.biography ?? "Candidate profile information has not been published."}</p>
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => choose(candidate.id)}
                  className={`mt-5 flex h-11 w-full items-center justify-center gap-2 border text-sm font-bold transition ${selected ? "border-gold bg-gold text-navy" : "border-navy/15 text-navy hover:border-gold hover:bg-gold-soft"}`}
                >
                  {selected ? <><Check className="size-4" /> Selection saved</> : "Select candidate"}
                </button>
              </div>
            </article>
          );
        })}
      </div>

      {error && <p role="alert" className="mt-5 max-w-5xl text-sm text-red">{error}</p>}
      <div className="mt-7 flex max-w-5xl items-center justify-between">
        <button type="button" disabled={positionIndex === 0 || pending} onClick={() => setPositionIndex((index) => index - 1)} className="inline-flex h-11 items-center gap-2 text-sm font-bold text-navy disabled:opacity-30">
          <ArrowLeft className="size-4" /> Previous
        </button>
        {positionIndex < positions.length - 1 ? (
          <button type="button" disabled={!currentPicks.length || pending} onClick={() => setPositionIndex((index) => index + 1)} className="inline-flex h-11 items-center gap-2 bg-navy px-5 text-sm font-bold text-white disabled:opacity-40">
            Save & continue <ArrowRight className="size-4" />
          </button>
        ) : (
          <button type="button" disabled={!complete || pending} onClick={() => setReviewing(true)} className="inline-flex h-11 items-center gap-2 bg-navy px-5 text-sm font-bold text-white disabled:opacity-40">
            Review ballot <ArrowRight className="size-4" />
          </button>
        )}
      </div>
    </main>
  );
}
