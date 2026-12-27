"use client";

import { type FormEvent, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  configureElection,
  createElection,
  createPosition,
  deleteElection,
  setElectionVisibility,
  setPositionActive,
  setResultsVisibility,
  transitionElection,
} from "@/app/admin/elections/actions";

type Election = {
  id: string;
  title: string;
  status: string;
  starts_at: string;
  ends_at: string;
  resume_at: string | null;
  results_visible: boolean;
  is_visible: boolean;
};

type Position = {
  id: string;
  election_id: string;
  title: string;
  sort_order: number;
  active: boolean;
};

function localDateTime(value?: string) {
  if (!value) return "";
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

export function AdminElections({
  elections,
  positions,
}: {
  elections: Election[];
  positions: Position[];
}) {
  const router = useRouter();
  const [selectedId, setSelectedId] = useState(elections[0]?.id ?? "");
  const [title, setTitle] = useState(elections[0]?.title ?? "");
  const [startsAt, setStartsAt] = useState(localDateTime(elections[0]?.starts_at));
  const [endsAt, setEndsAt] = useState(localDateTime(elections[0]?.ends_at));
  const [newElectionTitle, setNewElectionTitle] = useState("");
  const [newStartsAt, setNewStartsAt] = useState("");
  const [newEndsAt, setNewEndsAt] = useState("");
  const [positionTitle, setPositionTitle] = useState("");
  const [resumeAt, setResumeAt] = useState("");
  const [awaitingElectionId, setAwaitingElectionId] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [pending, startTransition] = useTransition();
  const selected = elections.find((election) => election.id === selectedId);
  const electionPositions = positions.filter((position) => position.election_id === selectedId);

  useEffect(() => {
    const election = elections.find((item) => item.id === selectedId);
    if (!election) {
      if (awaitingElectionId === selectedId) return;
      const firstElection = elections[0];
      setSelectedId(firstElection?.id ?? "");
      setTitle(firstElection?.title ?? "");
      setStartsAt(localDateTime(firstElection?.starts_at));
      setEndsAt(localDateTime(firstElection?.ends_at));
      return;
    }
    if (awaitingElectionId === election.id) setAwaitingElectionId("");
    setTitle(election.title);
    setStartsAt(localDateTime(election.starts_at));
    setEndsAt(localDateTime(election.ends_at));
  }, [awaitingElectionId, elections, selectedId]);

  function act(
    operation: () => Promise<{ error?: string; success?: boolean; electionId?: string }>,
    successMessage = "Election data saved.",
  ) {
    setError("");
    setMessage("");
    startTransition(async () => {
      try {
        const result = await operation();
        if (result.error) {
          setError(result.error);
          return;
        }
        if (result.electionId) {
          setAwaitingElectionId(result.electionId);
          setSelectedId(result.electionId);
        }
        setMessage(successMessage);
        router.refresh();
      } catch {
        setError("Administrator action failed. Try again or check the audit log.");
      }
    });
  }

  function submitNewElection(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    act(() => createElection(newElectionTitle, newStartsAt, newEndsAt));
  }

  function submitConfiguration(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected) return;
    act(() => configureElection(selected.id, title, startsAt, endsAt));
  }

  function submitPosition(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected) return;
    const sortOrder = electionPositions.length
      ? Math.max(...electionPositions.map((position) => position.sort_order)) + 1
      : 1;
    act(() => createPosition(selected.id, positionTitle, sortOrder));
    setPositionTitle("");
  }

  function moveElection(nextId: string) {
    setSelectedId(nextId);
    const election = elections.find((item) => item.id === nextId);
    setTitle(election?.title ?? "");
    setStartsAt(localDateTime(election?.starts_at));
    setEndsAt(localDateTime(election?.ends_at));
  }

  return (
    <div className="mt-8 space-y-6">
      {error && <p role="alert" className="border-l-2 border-red bg-white px-5 py-4 text-sm text-navy">{error}</p>}
      {message && <p role="status" className="border-l-2 border-[#4f9a72] bg-white px-5 py-4 text-sm text-navy">{message}</p>}

      <section className="border border-navy/10 bg-white p-6">
        <h2 className="text-xl font-semibold text-navy">Add election</h2>
        <p className="mt-2 text-sm leading-6 text-navy/55">A new election starts as Upcoming and cannot accept ballots until an administrator explicitly opens it.</p>
        <form onSubmit={submitNewElection} className="mt-5 grid gap-4 md:grid-cols-4">
          <label className="md:col-span-2">
            <span className="mb-2 block text-xs font-bold uppercase text-navy/50">Election title</span>
            <input required maxLength={200} value={newElectionTitle} onChange={(event) => setNewElectionTitle(event.target.value)} className="h-11 w-full border border-navy/15 px-3 text-sm" />
          </label>
          <label>
            <span className="mb-2 block text-xs font-bold uppercase text-navy/50">Opens</span>
            <input required type="datetime-local" value={newStartsAt} onChange={(event) => setNewStartsAt(event.target.value)} className="h-11 w-full border border-navy/15 px-3 text-sm" />
          </label>
          <label>
            <span className="mb-2 block text-xs font-bold uppercase text-navy/50">Closes</span>
            <input required type="datetime-local" value={newEndsAt} onChange={(event) => setNewEndsAt(event.target.value)} className="h-11 w-full border border-navy/15 px-3 text-sm" />
          </label>
          <button disabled={pending} className="action-primary h-11 px-4 text-sm font-bold disabled:opacity-50 md:col-span-4">Add election</button>
        </form>
      </section>

      {elections.length > 0 ? (
        <section className="border border-navy/10 bg-white p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.14em] text-cobalt">Election management</p>
              <h2 className="mt-2 text-xl font-semibold text-navy">Configuration and state</h2>
            </div>
            <select value={selectedId} onChange={(event) => moveElection(event.target.value)} className="h-11 border border-navy/15 bg-white px-3 text-sm">
              {elections.map((election) => <option key={election.id} value={election.id}>{election.title} · {election.status.replaceAll("_", " ")}</option>)}
            </select>
          </div>

          {selected && (
            <>
              <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-y border-navy/10 py-4">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="text-xs font-bold uppercase tracking-wide text-navy/50">Current state</span>
                  <span className="border border-gold/50 bg-gold-soft px-3 py-2 text-xs font-bold capitalize text-navy">{selected.status.replaceAll("_", " ")}</span>
                  <span className={`border px-3 py-2 text-xs font-bold ${selected.is_visible ? "border-[#4f9a72]/30 bg-[#4f9a72]/8 text-[#326d4d]" : "border-red/20 bg-red/5 text-red"}`}>
                    {selected.is_visible ? "Visible to students" : "Hidden from students"}
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => act(
                      () => setElectionVisibility(selected.id, !selected.is_visible),
                      selected.is_visible ? "Election hidden. Active voting was closed." : "Election is visible to students.",
                    )}
                    className="h-10 border border-navy/15 px-3 text-xs font-bold text-navy disabled:opacity-50"
                  >
                    {selected.is_visible ? "Hide election" : "Show election"}
                  </button>
                  <button
                    type="button"
                    disabled={pending || selected.status !== "upcoming"}
                    onClick={() => {
                      if (window.confirm(`Permanently delete "${selected.title}"? Only upcoming elections without ballot activity can be deleted.`)) {
                        act(() => deleteElection(selected.id), "Election deleted.");
                      }
                    }}
                    className="h-10 border border-red/30 px-3 text-xs font-bold text-red disabled:opacity-40"
                  >
                    Delete election
                  </button>
                </div>
              </div>
              {!selected.is_visible && selected.status === "closed" && (
                <p className="mt-4 border-l-2 border-gold bg-gold-soft px-4 py-3 text-sm text-navy/80">
                  This election is hidden. Since voting had started, it was closed and cannot be reopened.
                </p>
              )}
              {selected.status === "upcoming" && (
                <form onSubmit={submitConfiguration} className="grid gap-4 py-6 md:grid-cols-4">
                  <label className="md:col-span-2">
                    <span className="mb-2 block text-xs font-bold uppercase text-navy/50">Title</span>
                    <input required maxLength={200} value={title} onChange={(event) => setTitle(event.target.value)} className="h-11 w-full border border-navy/15 px-3 text-sm" />
                  </label>
                  <label>
                    <span className="mb-2 block text-xs font-bold uppercase text-navy/50">Opens</span>
                    <input required type="datetime-local" value={startsAt || localDateTime(selected.starts_at)} onChange={(event) => setStartsAt(event.target.value)} className="h-11 w-full border border-navy/15 px-3 text-sm" />
                  </label>
                  <label>
                    <span className="mb-2 block text-xs font-bold uppercase text-navy/50">Closes</span>
                    <input required type="datetime-local" value={endsAt || localDateTime(selected.ends_at)} onChange={(event) => setEndsAt(event.target.value)} className="h-11 w-full border border-navy/15 px-3 text-sm" />
                  </label>
                  <button disabled={pending} className="h-11 border border-navy/15 px-4 text-sm font-bold text-navy md:col-span-4">Save schedule</button>
                </form>
              )}

              <div className="flex flex-wrap gap-3 py-5">
                {selected.status === "upcoming" && <button type="button" disabled={pending} onClick={() => act(() => transitionElection(selected.id, "open"))} className="action-primary h-11 px-4 text-sm font-bold disabled:opacity-50">Open voting</button>}
                {["open", "paused"].includes(selected.status) && (
                  <div className="flex flex-wrap items-center gap-2 text-xs text-navy/55">
                    {selected.status === "open" && <input type="datetime-local" value={resumeAt} onChange={(event) => setResumeAt(event.target.value)} className="h-11 border border-navy/15 px-3 text-sm text-navy" />}
                    {selected.status === "open" && <button type="button" disabled={pending} onClick={() => act(() => transitionElection(selected.id, "paused", resumeAt))} className="h-11 border border-gold px-4 text-sm font-bold text-navy transition hover:bg-gold-soft">Pause voting</button>}
                    {selected.status === "paused" && <button type="button" disabled={pending} onClick={() => act(() => transitionElection(selected.id, "open"))} className="action-primary h-11 px-4 text-sm font-bold disabled:opacity-50">Resume voting</button>}
                    <button type="button" disabled={pending} onClick={() => act(() => transitionElection(selected.id, "closed"))} className="h-11 border border-navy/15 px-4 text-sm font-bold text-navy">Close voting</button>
                  </div>
                )}
                {selected.status === "closed" && <button type="button" disabled={pending} onClick={() => act(() => transitionElection(selected.id, "results_published"))} className="action-primary h-11 px-4 text-sm font-bold disabled:opacity-50">Publish results</button>}
                {selected.status === "results_published" && (
                  <button type="button" disabled={pending} onClick={() => act(() => setResultsVisibility(selected.id, !selected.results_visible))} className="h-11 border border-navy/15 px-4 text-sm font-bold text-navy">
                    {selected.results_visible ? "Hide results" : "Show results"}
                  </button>
                )}
              </div>
              {selected.status === "paused" && (
                <p className="border-l-2 border-gold bg-gold-soft px-4 py-3 text-sm text-navy/80">
                  Voting remains paused until an administrator resumes it. The estimate {selected.resume_at ? new Date(selected.resume_at).toLocaleString() : "is not configured"} does not trigger an automatic resume.
                </p>
              )}

              <div className="mt-4 border-t border-navy/10 pt-6">
                <h3 className="font-semibold text-navy">Positions</h3>
                <p className="mt-1 text-sm text-navy/50">Positions are locked after voting opens to keep each ballot consistent.</p>
                <form onSubmit={submitPosition} className="mt-4 flex flex-wrap gap-3">
                  <input required maxLength={120} value={positionTitle} onChange={(event) => setPositionTitle(event.target.value)} placeholder="New position title" className="h-10 min-w-64 border border-navy/15 px-3 text-sm" disabled={selected.status !== "upcoming"} />
                  <button disabled={pending || selected.status !== "upcoming"} className="h-10 bg-navy px-4 text-sm font-bold text-white disabled:opacity-50">Add position</button>
                </form>
                <div className="mt-4 divide-y divide-navy/8">
                  {electionPositions.map((position) => (
                    <div key={position.id} className="flex items-center justify-between py-3">
                      <span className="text-sm font-medium text-navy">{position.sort_order}. {position.title}</span>
                      <button
                        type="button"
                        disabled={pending || selected.status !== "upcoming"}
                        onClick={() => act(() => setPositionActive(position.id, !position.active))}
                        className="text-xs font-bold text-cobalt disabled:opacity-40"
                      >
                        {position.active ? "Deactivate" : "Activate"}
                      </button>
                    </div>
                  ))}
                  {!electionPositions.length && <p className="py-4 text-sm text-navy/50">No positions configured.</p>}
                </div>
              </div>
            </>
          )}
        </section>
      ) : (
        <p className="border border-navy/10 bg-white p-6 text-sm text-navy/55">No election has been created. Configure the official schedule before opening voting.</p>
      )}
    </div>
  );
}
