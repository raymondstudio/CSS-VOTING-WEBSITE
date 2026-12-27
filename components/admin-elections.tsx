"use client";

import { type FormEvent, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, Pencil } from "lucide-react";
import {
  configureElection,
  createElection,
  createPosition,
  deleteElection,
  reorderPositions,
  setElectionVisibility,
  setPositionActive,
  setResultsVisibility,
  transitionElection,
  updatePosition,
} from "@/app/admin/elections/actions";

type Election = {
  id: string;
  title: string;
  description?: string | null;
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
  description?: string | null;
  sort_order: number;
  max_selections?: number;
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
  const [description, setDescription] = useState(elections[0]?.description ?? "");
  const [startsAt, setStartsAt] = useState(localDateTime(elections[0]?.starts_at));
  const [endsAt, setEndsAt] = useState(localDateTime(elections[0]?.ends_at));

  const [newElectionTitle, setNewElectionTitle] = useState("");
  const [newDescription, setNewDescription] = useState("");
  const [newStartsAt, setNewStartsAt] = useState("");
  const [newEndsAt, setNewEndsAt] = useState("");
  const [newStatus, setNewStatus] = useState<"draft" | "upcoming">("draft");
  const [newVisible, setNewVisible] = useState(false);

  const [positionTitle, setPositionTitle] = useState("");
  const [positionDesc, setPositionDesc] = useState("");
  const [positionMax, setPositionMax] = useState(1);

  const [editingPos, setEditingPos] = useState<Position | null>(null);
  const [editPosTitle, setEditPosTitle] = useState("");
  const [editPosDesc, setEditPosDesc] = useState("");
  const [editPosMax, setEditPosMax] = useState(1);

  const [resumeAt, setResumeAt] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [pending, startTransition] = useTransition();

  const selected = elections.find((election) => election.id === selectedId) ?? elections[0];
  const effectiveSelectedId = selected?.id ?? "";
  const electionPositions = positions
    .filter((position) => position.election_id === effectiveSelectedId)
    .sort((a, b) => a.sort_order - b.sort_order);
  const isEditable = selected ? ["draft", "upcoming"].includes(selected.status) : false;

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
          setSelectedId(result.electionId);
        }
        setMessage(successMessage);
        router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Administrator action failed.");
      }
    });
  }

  function submitNewElection(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    act(
      () =>
        createElection(
          newElectionTitle,
          newStartsAt,
          newEndsAt,
          newDescription,
          newStatus,
          newStatus === "draft" ? false : newVisible,
        ),
      newStatus === "draft" ? "Draft election created." : "Election created.",
    );
    setNewElectionTitle("");
    setNewDescription("");
    setNewStartsAt("");
    setNewEndsAt("");
  }

  function submitConfiguration(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected) return;
    act(() => configureElection(selected.id, title, startsAt, endsAt, description), "Election configuration updated.");
  }

  function submitPosition(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected) return;
    const sortOrder = electionPositions.length
      ? Math.max(...electionPositions.map((position) => position.sort_order)) + 1
      : 1;
    act(() => createPosition(selected.id, positionTitle, sortOrder, positionDesc, positionMax), "Position created.");
    setPositionTitle("");
    setPositionDesc("");
    setPositionMax(1);
  }

  function submitEditPosition(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingPos) return;
    act(() => updatePosition(editingPos.id, editPosTitle, editPosDesc, editPosMax), "Position updated.");
    setEditingPos(null);
  }

  function moveElection(nextId: string) {
    setSelectedId(nextId);
    setEditingPos(null);
    const election = elections.find((item) => item.id === nextId);
    setTitle(election?.title ?? "");
    setDescription(election?.description ?? "");
    setStartsAt(localDateTime(election?.starts_at));
    setEndsAt(localDateTime(election?.ends_at));
  }

  return (
    <div className="mt-8 space-y-6">
      {error && <p role="alert" className="border-l-2 border-red bg-white px-5 py-4 text-sm text-navy">{error}</p>}
      {message && <p role="status" className="border-l-2 border-[#4f9a72] bg-white px-5 py-4 text-sm text-navy">{message}</p>}

      {/* Create Election */}
      <section className="border border-navy/10 bg-white p-6">
        <h2 className="text-xl font-semibold text-navy">Create election</h2>
        <p className="mt-2 text-sm leading-6 text-navy/55">
          Save an election as a private Draft while you configure positions and candidates, or publish it as Upcoming when ready.
        </p>
        <form onSubmit={submitNewElection} className="mt-5 grid gap-4 md:grid-cols-4">
          <label className="md:col-span-2">
            <span className="mb-2 block text-xs font-bold uppercase text-navy/50">Election title *</span>
            <input
              required
              maxLength={200}
              value={newElectionTitle}
              onChange={(event) => setNewElectionTitle(event.target.value)}
              placeholder="e.g. 2026/2027 CSS Executive Election"
              className="h-11 w-full border border-navy/15 px-3 text-sm"
            />
          </label>
          <label>
            <span className="mb-2 block text-xs font-bold uppercase text-navy/50">Start date & time *</span>
            <input
              required
              type="datetime-local"
              value={newStartsAt}
              onChange={(event) => setNewStartsAt(event.target.value)}
              className="h-11 w-full border border-navy/15 px-3 text-sm"
            />
          </label>
          <label>
            <span className="mb-2 block text-xs font-bold uppercase text-navy/50">End date & time *</span>
            <input
              required
              type="datetime-local"
              value={newEndsAt}
              onChange={(event) => setNewEndsAt(event.target.value)}
              className="h-11 w-full border border-navy/15 px-3 text-sm"
            />
          </label>
          <label className="md:col-span-2">
            <span className="mb-2 block text-xs font-bold uppercase text-navy/50">Description (optional)</span>
            <input
              maxLength={1000}
              value={newDescription}
              onChange={(event) => setNewDescription(event.target.value)}
              placeholder="Brief overview displayed to students when published"
              className="h-11 w-full border border-navy/15 px-3 text-sm"
            />
          </label>
          <label>
            <span className="mb-2 block text-xs font-bold uppercase text-navy/50">Initial status</span>
            <select
              value={newStatus}
              onChange={(event) => {
                const next = event.target.value as "draft" | "upcoming";
                setNewStatus(next);
                if (next === "draft") setNewVisible(false);
              }}
              className="h-11 w-full border border-navy/15 bg-white px-3 text-sm"
            >
              <option value="draft">Draft (hidden)</option>
              <option value="upcoming">Published (upcoming)</option>
            </select>
          </label>
          <label className="flex items-center gap-2 self-end pb-3 text-sm text-navy/70">
            <input
              type="checkbox"
              disabled={newStatus === "draft"}
              checked={newStatus === "draft" ? false : newVisible}
              onChange={(event) => setNewVisible(event.target.checked)}
            />
            Visible to students
          </label>
          <button
            disabled={pending}
            className="action-primary h-11 px-5 text-sm font-bold disabled:opacity-50 md:col-span-4"
          >
            {pending ? "Creating…" : newStatus === "draft" ? "Save draft election" : "Create election"}
          </button>
        </form>
      </section>

      {elections.length > 0 ? (
        <section className="border border-navy/10 bg-white p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.14em] text-cobalt">Election management</p>
              <h2 className="mt-2 text-xl font-semibold text-navy">Configuration, visibility, and state</h2>
            </div>
            <select
              value={selectedId}
              onChange={(event) => moveElection(event.target.value)}
              className="h-11 border border-navy/15 bg-white px-3 text-sm"
            >
              {elections.map((election) => (
                <option key={election.id} value={election.id}>
                  {election.title} · {election.status.replaceAll("_", " ")}
                  {!election.is_visible ? " (hidden)" : ""}
                </option>
              ))}
            </select>
          </div>

          {selected && (
            <>
              <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-y border-navy/10 py-4">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="text-xs font-bold uppercase tracking-wide text-navy/50">Status</span>
                  <span className="border border-gold/50 bg-gold-soft px-3 py-2 text-xs font-bold capitalize text-navy">
                    {selected.status.replaceAll("_", " ")}
                  </span>
                  <span
                    className={`border px-3 py-2 text-xs font-bold ${
                      selected.is_visible
                        ? "border-[#4f9a72]/30 bg-[#4f9a72]/8 text-[#326d4d]"
                        : "border-red/20 bg-red/5 text-red"
                    }`}
                  >
                    {selected.is_visible ? "Visible to students" : "Hidden / unpublished"}
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {selected.status !== "draft" && selected.status !== "archived" && (
                    <button
                      type="button"
                      disabled={pending}
                      onClick={() =>
                        act(
                          () => setElectionVisibility(selected.id, !selected.is_visible),
                          selected.is_visible
                            ? "Election hidden from students. Any active voting was closed."
                            : "Election is now visible to students.",
                        )
                      }
                      className="h-10 border border-navy/15 px-3 text-xs font-bold text-navy disabled:opacity-50"
                    >
                      {selected.is_visible ? "Hide election" : "Show election"}
                    </button>
                  )}
                  {["upcoming", "closed", "results_published"].includes(selected.status) && (
                    <button
                      type="button"
                      disabled={pending}
                      onClick={() => {
                        if (window.confirm(`Archive "${selected.title}"? Archived elections are hidden from students while preserving all historical records.`)) {
                          act(() => transitionElection(selected.id, "archived"), "Election archived.");
                        }
                      }}
                      className="h-10 border border-navy/20 px-3 text-xs font-bold text-navy disabled:opacity-50"
                    >
                      Archive election
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={pending || !["draft", "upcoming"].includes(selected.status)}
                    onClick={() => {
                      if (
                        window.confirm(
                          `Permanently delete "${selected.title}"? Only empty draft or upcoming elections with no ballot activity can be deleted.`,
                        )
                      ) {
                        act(() => deleteElection(selected.id), "Election deleted.");
                      }
                    }}
                    className="h-10 border border-red/30 px-3 text-xs font-bold text-red disabled:opacity-40"
                  >
                    Delete election
                  </button>
                </div>
              </div>

              {isEditable && (
                <form onSubmit={submitConfiguration} className="grid gap-4 py-6 md:grid-cols-4">
                  <label className="md:col-span-2">
                    <span className="mb-2 block text-xs font-bold uppercase text-navy/50">Title</span>
                    <input
                      required
                      maxLength={200}
                      value={title}
                      onChange={(event) => setTitle(event.target.value)}
                      className="h-11 w-full border border-navy/15 px-3 text-sm"
                    />
                  </label>
                  <label>
                    <span className="mb-2 block text-xs font-bold uppercase text-navy/50">Opens</span>
                    <input
                      required
                      type="datetime-local"
                      value={startsAt || localDateTime(selected.starts_at)}
                      onChange={(event) => setStartsAt(event.target.value)}
                      className="h-11 w-full border border-navy/15 px-3 text-sm"
                    />
                  </label>
                  <label>
                    <span className="mb-2 block text-xs font-bold uppercase text-navy/50">Closes</span>
                    <input
                      required
                      type="datetime-local"
                      value={endsAt || localDateTime(selected.ends_at)}
                      onChange={(event) => setEndsAt(event.target.value)}
                      className="h-11 w-full border border-navy/15 px-3 text-sm"
                    />
                  </label>
                  <label className="md:col-span-4">
                    <span className="mb-2 block text-xs font-bold uppercase text-navy/50">Description</span>
                    <input
                      maxLength={1000}
                      value={description}
                      onChange={(event) => setDescription(event.target.value)}
                      className="h-11 w-full border border-navy/15 px-3 text-sm"
                    />
                  </label>
                  <button
                    disabled={pending}
                    className="h-11 border border-navy/15 px-4 text-sm font-bold text-navy hover:border-cobalt md:col-span-4"
                  >
                    Save election details
                  </button>
                </form>
              )}

              <div className="flex flex-wrap gap-3 py-5">
                {selected.status === "draft" && (
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => act(() => transitionElection(selected.id, "upcoming"), "Election published as Upcoming.")}
                    className="action-primary h-11 px-4 text-sm font-bold disabled:opacity-50"
                  >
                    Publish election
                  </button>
                )}
                {selected.status === "upcoming" && (
                  <>
                    <button
                      type="button"
                      disabled={pending}
                      onClick={() => act(() => transitionElection(selected.id, "draft"), "Election moved back to Draft.")}
                      className="h-11 border border-navy/15 px-4 text-sm font-bold text-navy"
                    >
                      Unpublish to Draft
                    </button>
                    <button
                      type="button"
                      disabled={pending}
                      onClick={() => act(() => transitionElection(selected.id, "open"), "Voting is now open.")}
                      className="action-primary h-11 px-4 text-sm font-bold disabled:opacity-50"
                    >
                      Open voting
                    </button>
                  </>
                )}
                {["open", "paused"].includes(selected.status) && (
                  <div className="flex flex-wrap items-center gap-2 text-xs text-navy/55">
                    {selected.status === "open" && (
                      <input
                        type="datetime-local"
                        value={resumeAt}
                        onChange={(event) => setResumeAt(event.target.value)}
                        className="h-11 border border-navy/15 px-3 text-sm text-navy"
                      />
                    )}
                    {selected.status === "open" && (
                      <button
                        type="button"
                        disabled={pending}
                        onClick={() => act(() => transitionElection(selected.id, "paused", resumeAt), "Voting paused.")}
                        className="h-11 border border-gold px-4 text-sm font-bold text-navy transition hover:bg-gold-soft"
                      >
                        Pause voting
                      </button>
                    )}
                    {selected.status === "paused" && (
                      <button
                        type="button"
                        disabled={pending}
                        onClick={() => act(() => transitionElection(selected.id, "open"), "Voting resumed.")}
                        className="action-primary h-11 px-4 text-sm font-bold disabled:opacity-50"
                      >
                        Resume voting
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={pending}
                      onClick={() => act(() => transitionElection(selected.id, "closed"), "Voting closed.")}
                      className="h-11 border border-navy/15 px-4 text-sm font-bold text-navy"
                    >
                      Close voting
                    </button>
                  </div>
                )}
                {selected.status === "closed" && (
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => act(() => transitionElection(selected.id, "results_published"), "Results published.")}
                    className="action-primary h-11 px-4 text-sm font-bold disabled:opacity-50"
                  >
                    Publish results
                  </button>
                )}
                {selected.status === "results_published" && (
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => act(() => setResultsVisibility(selected.id, !selected.results_visible))}
                    className="h-11 border border-navy/15 px-4 text-sm font-bold text-navy"
                  >
                    {selected.results_visible ? "Hide results" : "Show results"}
                  </button>
                )}
              </div>

              {selected.status === "paused" && (
                <p className="border-l-2 border-gold bg-gold-soft px-4 py-3 text-sm text-navy/80">
                  Voting remains paused until an administrator explicitly resumes it. Estimate:{" "}
                  {selected.resume_at ? new Date(selected.resume_at).toLocaleString() : "not set"}.
                </p>
              )}

              {/* Dynamic Positions Management */}
              <div className="mt-4 border-t border-navy/10 pt-6">
                <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
                  <div>
                    <h3 className="text-lg font-semibold text-navy">Election positions</h3>
                    <p className="mt-1 text-sm text-navy/50">
                      Create custom positions, set selection limits, edit descriptions, and reorder how they appear on student ballots.
                    </p>
                  </div>
                  <Link href="/admin/candidates" className="text-sm font-bold text-cobalt underline">
                    Manage candidates →
                  </Link>
                </div>

                {isEditable && (
                  <form onSubmit={submitPosition} className="mt-4 grid gap-3 md:grid-cols-6">
                    <input
                      required
                      maxLength={120}
                      value={positionTitle}
                      onChange={(event) => setPositionTitle(event.target.value)}
                      placeholder="Position title (e.g. President)"
                      className="h-10 border border-navy/15 px-3 text-sm md:col-span-2"
                    />
                    <input
                      maxLength={500}
                      value={positionDesc}
                      onChange={(event) => setPositionDesc(event.target.value)}
                      placeholder="Description (optional)"
                      className="h-10 border border-navy/15 px-3 text-sm md:col-span-2"
                    />
                    <label className="flex items-center gap-2 text-xs font-bold uppercase text-navy/55">
                      Max picks
                      <input
                        type="number"
                        min={1}
                        max={20}
                        value={positionMax}
                        onChange={(event) => setPositionMax(Math.max(1, Number(event.target.value) || 1))}
                        className="h-10 w-16 border border-navy/15 px-2 text-sm text-navy"
                      />
                    </label>
                    <button
                      disabled={pending}
                      className="h-10 bg-navy px-4 text-sm font-bold text-white disabled:opacity-50"
                    >
                      Add position
                    </button>
                  </form>
                )}

                {editingPos && (
                  <form onSubmit={submitEditPosition} className="mt-4 grid gap-3 border border-cobalt/30 bg-ivory p-4 md:grid-cols-6">
                    <input
                      required
                      maxLength={120}
                      value={editPosTitle}
                      onChange={(e) => setEditPosTitle(e.target.value)}
                      className="h-10 border border-navy/15 bg-white px-3 text-sm md:col-span-2"
                    />
                    <input
                      maxLength={500}
                      value={editPosDesc}
                      onChange={(e) => setEditPosDesc(e.target.value)}
                      placeholder="Description"
                      className="h-10 border border-navy/15 bg-white px-3 text-sm md:col-span-2"
                    />
                    <input
                      type="number"
                      min={1}
                      max={20}
                      value={editPosMax}
                      onChange={(e) => setEditPosMax(Math.max(1, Number(e.target.value) || 1))}
                      className="h-10 border border-navy/15 bg-white px-2 text-sm"
                    />
                    <div className="flex gap-2">
                      <button type="submit" disabled={pending} className="action-primary h-10 flex-1 text-xs font-bold">
                        Save
                      </button>
                      <button type="button" onClick={() => setEditingPos(null)} className="h-10 border border-navy/15 bg-white px-3 text-xs font-bold">
                        Cancel
                      </button>
                    </div>
                  </form>
                )}

                <div className="mt-4 divide-y divide-navy/8">
                  {electionPositions.map((position, idx) => {
                    const prev = electionPositions[idx - 1];
                    const next = electionPositions[idx + 1];
                    return (
                      <div key={position.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold text-navy">
                            {idx + 1}. {position.title}
                            {!position.active && (
                              <span className="ml-2 text-xs font-normal text-navy/45">(inactive)</span>
                            )}
                            {(position.max_selections ?? 1) > 1 && (
                              <span className="ml-2 text-xs font-semibold text-cobalt">
                                (select up to {position.max_selections})
                              </span>
                            )}
                          </p>
                          {position.description && (
                            <p className="mt-0.5 text-xs text-navy/50">{position.description}</p>
                          )}
                        </div>
                        <div className="flex items-center gap-2">
                          {isEditable && (
                            <>
                              <button
                                type="button"
                                disabled={pending || !prev}
                                onClick={() => prev && act(() => reorderPositions(position, prev), "Position order updated.")}
                                title="Move up"
                                className="inline-flex size-8 items-center justify-center border border-navy/15 text-navy disabled:opacity-30"
                              >
                                <ArrowUp className="size-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={pending || !next}
                                onClick={() => next && act(() => reorderPositions(position, next), "Position order updated.")}
                                title="Move down"
                                className="inline-flex size-8 items-center justify-center border border-navy/15 text-navy disabled:opacity-30"
                              >
                                <ArrowDown className="size-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={pending}
                                onClick={() => {
                                  setEditingPos(position);
                                  setEditPosTitle(position.title);
                                  setEditPosDesc(position.description ?? "");
                                  setEditPosMax(position.max_selections ?? 1);
                                }}
                                title="Edit position"
                                className="inline-flex size-8 items-center justify-center border border-navy/15 text-navy hover:border-cobalt"
                              >
                                <Pencil className="size-3.5" />
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            disabled={pending || !isEditable}
                            onClick={() => act(() => setPositionActive(position.id, !position.active))}
                            className="h-8 border border-navy/15 px-3 text-xs font-bold text-cobalt disabled:opacity-40"
                          >
                            {position.active ? "Deactivate" : "Activate"}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                  {!electionPositions.length && (
                    <p className="py-4 text-sm text-navy/50">No positions configured for this election yet.</p>
                  )}
                </div>
              </div>
            </>
          )}
        </section>
      ) : (
        <p className="border border-navy/10 bg-white p-6 text-sm text-navy/55">
          No elections have been created yet. Use the form above to create your first election.
        </p>
      )}
    </div>
  );
}
