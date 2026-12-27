"use client";

import { type FormEvent, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { setCandidateDisqualified } from "@/app/admin/candidates/actions";

type Election = { id: string; title: string; status: string };
type Position = { id: string; election_id: string; title: string; active: boolean };
type Candidate = {
  id: string;
  election_id: string;
  position_id: string;
  full_name: string;
  portrait_url: string | null;
  level: string | null;
  biography: string | null;
  manifesto: string | null;
  active: boolean;
  disqualified: boolean;
};

export function AdminCandidates({
  elections,
  positions,
  candidates,
}: {
  elections: Election[];
  positions: Position[];
  candidates: Candidate[];
}) {
  const router = useRouter();
  const [electionId, setElectionId] = useState(elections[0]?.id ?? "");
  const [editing, setEditing] = useState<Candidate | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [pending, startTransition] = useTransition();
  const selectedStatus = elections.find((election) => election.id === electionId)?.status ?? "";
  const editable = ["draft", "upcoming"].includes(selectedStatus);
  const electionPositions = positions.filter((position) => position.election_id === electionId);
  const electionCandidates = candidates.filter((candidate) => candidate.election_id === electionId);

  function submitCandidate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    form.set("election_id", electionId);
    if (editing) form.set("candidate_id", editing.id);
    setError("");
    setMessage("");
    startTransition(async () => {
      try {
        const response = await fetch("/api/admin/candidates", { method: "POST", body: form });
        const result = await response.json();
        if (!response.ok) {
          setError(result.error ?? "Candidate could not be saved.");
          return;
        }
        setMessage(editing ? "Candidate details updated." : "Candidate added.");
        setEditing(null);
        router.refresh();
      } catch {
        setError("Candidate could not be saved.");
      }
    });
  }

  function changeDisqualification(candidate: Candidate) {
    setError("");
    startTransition(async () => {
      const result = await setCandidateDisqualified(candidate.id, !candidate.disqualified);
      if (result.error) {
        setError(result.error);
        return;
      }
      setMessage(candidate.disqualified ? "Candidate reinstated." : "Candidate disqualified.");
      router.refresh();
    });
  }

  return (
    <div className="mt-8 space-y-6">
      {error && <p role="alert" className="border-l-2 border-red bg-white px-5 py-4 text-sm text-navy">{error}</p>}
      {message && <p role="status" className="border-l-2 border-[#4f9a72] bg-white px-5 py-4 text-sm text-navy">{message}</p>}

      <section className="border border-navy/10 bg-white p-6">
        <label className="block max-w-xl">
          <span className="mb-2 block text-xs font-bold uppercase tracking-wide text-navy/50">Election</span>
          <select value={electionId} onChange={(event) => { setElectionId(event.target.value); setEditing(null); }} className="h-11 w-full border border-navy/15 bg-white px-3 text-sm">
            {elections.map((election) => <option key={election.id} value={election.id}>{election.title} · {election.status.replaceAll("_", " ")}</option>)}
          </select>
        </label>
      </section>

      {electionId && (
        <section className="border border-navy/10 bg-white p-6">
          <h2 className="text-xl font-semibold text-navy">{editing ? "Edit candidate" : "Add candidate"}</h2>
          <p className="mt-2 text-sm leading-6 text-navy/55">
            Candidate details can only be edited before voting opens. During open or paused voting, administrators may only disqualify or reinstate a candidate.
          </p>
          <form onSubmit={submitCandidate} className="mt-5 grid gap-4 md:grid-cols-2">
            {editing && <input type="hidden" name="candidate_id" value={editing.id} />}
            <label>
              <span className="mb-2 block text-xs font-bold uppercase text-navy/50">Full name</span>
              <input required maxLength={200} name="full_name" defaultValue={editing?.full_name ?? ""} disabled={!editable} className="h-11 w-full border border-navy/15 px-3 text-sm disabled:bg-ivory" />
            </label>
            <label>
              <span className="mb-2 block text-xs font-bold uppercase text-navy/50">Position</span>
              <select required name="position_id" defaultValue={editing?.position_id ?? ""} disabled={!editable} className="h-11 w-full border border-navy/15 bg-white px-3 text-sm disabled:bg-ivory">
                <option value="" disabled>Select position</option>
                {electionPositions.map((position) => <option key={position.id} value={position.id}>{position.title}{position.active ? "" : " (inactive)"}</option>)}
              </select>
            </label>
            {!electionPositions.length && (
              <p className="text-sm leading-6 text-navy/55 md:col-span-2">
                This election has no positions yet.{" "}
                <Link href="/admin/elections" className="font-bold text-cobalt underline">
                  Add positions in election management
                </Link>
                ; they will then appear in this selector.
              </p>
            )}
            <label>
              <span className="mb-2 block text-xs font-bold uppercase text-navy/50">Level (optional)</span>
              <input maxLength={80} name="level" defaultValue={editing?.level ?? ""} disabled={!editable} className="h-11 w-full border border-navy/15 px-3 text-sm disabled:bg-ivory" />
            </label>
            <label>
              <span className="mb-2 block text-xs font-bold uppercase text-navy/50">Portrait (JPEG, PNG, WebP; max 5 MB)</span>
              <input type="file" name="portrait" accept="image/jpeg,image/png,image/webp" disabled={!editable} className="block h-11 w-full text-sm file:mr-3 file:h-10 file:border-0 file:bg-ivory file:px-3" />
            </label>
            <label className="md:col-span-2">
              <span className="mb-2 block text-xs font-bold uppercase text-navy/50">Biography</span>
              <textarea maxLength={5000} rows={3} name="biography" defaultValue={editing?.biography ?? ""} disabled={!editable} className="w-full border border-navy/15 p-3 text-sm disabled:bg-ivory" />
            </label>
            <label className="md:col-span-2">
              <span className="mb-2 block text-xs font-bold uppercase text-navy/50">Manifesto</span>
              <textarea maxLength={5000} rows={4} name="manifesto" defaultValue={editing?.manifesto ?? ""} disabled={!editable} className="w-full border border-navy/15 p-3 text-sm disabled:bg-ivory" />
            </label>
            <div className="flex gap-3 md:col-span-2">
              <button disabled={pending || !editable || !electionPositions.length} className="action-primary h-11 px-5 text-sm font-bold disabled:opacity-50">
                {pending ? "Saving…" : editing ? "Save candidate" : "Add candidate"}
              </button>
              {editing && <button type="button" onClick={() => setEditing(null)} className="h-11 border border-navy/15 px-4 text-sm font-bold text-navy">Cancel</button>}
            </div>
          </form>
        </section>
      )}

      <section className="border border-navy/10 bg-white">
        <div className="border-b border-navy/10 p-6">
          <h2 className="text-xl font-semibold text-navy">Candidate records</h2>
          <p className="mt-1 text-sm text-navy/50">Records are deactivated or disqualified, never deleted from election history.</p>
        </div>
        <div className="divide-y divide-navy/8">
          {electionCandidates.map((candidate) => {
            const position = electionPositions.find((item) => item.id === candidate.position_id);
            return (
              <article key={candidate.id} className="flex flex-col gap-4 p-6 sm:flex-row sm:items-center">
                {candidate.portrait_url ? (
                  // Public candidate media is restricted to validated image uploads.
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={candidate.portrait_url} alt="" className="size-16 rounded-full object-cover" />
                ) : (
                  <div className="grid size-16 shrink-0 place-items-center rounded-full bg-navy text-lg font-semibold text-white">
                    {candidate.full_name.split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase()}
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <h3 className="font-semibold text-navy">{candidate.full_name}</h3>
                  <p className="mt-1 text-xs text-navy/50">{position?.title ?? "Unknown position"} · {candidate.active ? "Active" : "Inactive"}{candidate.disqualified ? " · Disqualified" : ""}</p>
                </div>
                {editable && <button type="button" onClick={() => setEditing(candidate)} className="text-sm font-bold text-cobalt">Edit</button>}
                <button type="button" disabled={pending || !["upcoming", "open", "paused"].includes(elections.find((item) => item.id === electionId)?.status ?? "")} onClick={() => changeDisqualification(candidate)} className="h-10 border border-navy/15 px-3 text-xs font-bold text-navy disabled:opacity-40">
                  {candidate.disqualified ? "Reinstate" : "Disqualify"}
                </button>
              </article>
            );
          })}
          {!electionCandidates.length && <p className="p-6 text-sm text-navy/50">No candidates have been configured.</p>}
        </div>
      </section>
    </div>
  );
}
