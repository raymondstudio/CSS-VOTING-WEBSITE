"use client";

import { type FormEvent, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, X } from "lucide-react";
import {
  applyResultAdjustment,
  requestResultCorrection,
  reviewResultCorrection,
} from "@/app/admin/results/actions";

type Election = {
  id: string;
  title: string;
  status: string;
  results_visible: boolean;
};

type ResultRow = {
  position_id: string;
  position_title: string;
  candidate_id: string;
  candidate_name: string;
  raw_vote_count: number;
  approved_correction_delta: number;
  pending_correction_delta: number;
  corrected_vote_count: number;
  total_position_corrected_votes: number;
  vote_percentage: number;
};

type CorrectionRow = {
  id: string;
  position_id: string;
  position_title: string;
  candidate_id: string;
  candidate_name: string;
  adjustment_delta: number;
  category: string;
  explanation: string;
  status: string;
  requested_by: string;
  reviewed_by: string | null;
  requested_at: string;
  reviewed_at: string | null;
  review_note: string | null;
};

const CATEGORY_LABELS: Record<string, string> = {
  verified_recount: "Verified recount",
  approved_reconciliation: "Approved reconciliation",
  data_entry_correction: "Data-entry correction",
};

export function AdminResults({
  elections,
  selectedElectionId,
  results,
  corrections,
  isSuperAdmin,
}: {
  elections: Election[];
  selectedElectionId: string;
  results: ResultRow[];
  corrections: CorrectionRow[];
  isSuperAdmin: boolean;
}) {
  const router = useRouter();
  const [candidateKey, setCandidateKey] = useState(
    results[0] ? `${results[0].position_id}:${results[0].candidate_id}` : "",
  );
  const [direction, setDirection] = useState<"increase" | "decrease">("increase");
  const [amount, setAmount] = useState("");
  const [category, setCategory] = useState("approved_reconciliation");
  const [explanation, setExplanation] = useState("");
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [pending, startTransition] = useTransition();

  const selectedElection = elections.find((e) => e.id === selectedElectionId);
  const canRequest =
    isSuperAdmin &&
    selectedElection &&
    ["closed", "results_published"].includes(selectedElection.status);

  const selectedRow =
    results.find((r) => `${r.position_id}:${r.candidate_id}` === candidateKey) ?? results[0];
  const parsedAmount = Number.parseInt(amount, 10);
  const hasValidAmount = Number.isInteger(parsedAmount) && parsedAmount > 0;
  const computedDelta = hasValidAmount
    ? direction === "decrease"
      ? -parsedAmount
      : parsedAmount
    : 0;
  const projectedTotal = selectedRow
    ? selectedRow.corrected_vote_count + computedDelta
    : 0;

  function applyDirectAdjustment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedElectionId || !selectedRow || !hasValidAmount) return;
    if (projectedTotal < 0) {
      setError("Adjustment cannot reduce the displayed vote total below zero.");
      return;
    }
    setError("");
    setMessage("");
    startTransition(async () => {
      const res = await applyResultAdjustment({
        electionId: selectedElectionId,
        positionId: selectedRow.position_id,
        candidateId: selectedRow.candidate_id,
        adjustmentDelta: computedDelta,
        category,
        explanation,
      });
      if (res.error) {
        setError(res.error);
        return;
      }
      setMessage(
        `Adjustment applied. ${selectedRow.candidate_name} now displays ${projectedTotal.toLocaleString()} votes (original ballots preserved).`,
      );
      setAmount("");
      setExplanation("");
      router.refresh();
    });
  }

  function submitForReview() {
    if (!selectedElectionId || !selectedRow || !hasValidAmount) return;
    if (explanation.trim().length < 10) {
      setError("Enter an explanation (at least 10 characters) when logging a pending review request.");
      return;
    }
    setError("");
    setMessage("");
    startTransition(async () => {
      const res = await requestResultCorrection({
        electionId: selectedElectionId,
        positionId: selectedRow.position_id,
        candidateId: selectedRow.candidate_id,
        adjustmentDelta: computedDelta,
        category,
        explanation,
      });
      if (res.error) {
        setError(res.error);
        return;
      }
      setMessage("Adjustment logged as pending approval. Raw ballot records were not modified.");
      setAmount("");
      setExplanation("");
      router.refresh();
    });
  }

  function handleReview(correctionId: string, decision: "approved" | "rejected") {
    const label = decision === "approved" ? "approve" : "reject";
    if (!window.confirm(`Are you sure you want to ${label} this correction request?`)) {
      return;
    }
    setError("");
    setMessage("");
    startTransition(async () => {
      const res = await reviewResultCorrection({
        correctionId,
        decision,
        reviewNote: reviewNotes[correctionId] ?? "",
      });
      if (res.error) {
        setError(res.error);
        return;
      }
      setMessage(`Correction request ${decision}. Audit trail updated.`);
      router.refresh();
    });
  }

  return (
    <div className="mt-8 space-y-6">
      {error && <p role="alert" className="border-l-2 border-red bg-white px-5 py-4 text-sm text-navy">{error}</p>}
      {message && <p role="status" className="border-l-2 border-[#4f9a72] bg-white px-5 py-4 text-sm text-navy">{message}</p>}

      <section className="border border-navy/10 bg-white p-6">
        <label className="block max-w-xl">
          <span className="mb-2 block text-xs font-bold uppercase tracking-wide text-navy/50">Select election</span>
          <select
            value={selectedElectionId}
            onChange={(e) => router.push(`/admin/results?election=${encodeURIComponent(e.target.value)}`)}
            className="h-11 w-full border border-navy/15 bg-white px-3 text-sm"
          >
            {elections.map((election) => (
              <option key={election.id} value={election.id}>
                {election.title} · {election.status.replaceAll("_", " ")}
              </option>
            ))}
          </select>
        </label>
      </section>

      {/* Results Breakdown Table */}
      <section className="overflow-x-auto border border-navy/10 bg-white">
        <div className="border-b border-navy/10 p-6">
          <h2 className="text-xl font-semibold text-navy">
            {isSuperAdmin ? "Vote tally & presentation adjustments" : "Vote tally"}
          </h2>
          <p className="mt-1 text-sm text-navy/55">
            {isSuperAdmin
              ? "Raw ballot counts are computed strictly from immutable anonymous ballots. Adjustments are layered separately and never alter submitted ballots."
              : "Current vote totals and share percentages for each position."}
          </p>
        </div>
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead className="bg-ivory text-xs uppercase tracking-wide text-navy/45">
            <tr>
              <th className="px-6 py-3">Position</th>
              <th className="px-4 py-3">Candidate</th>
              {isSuperAdmin ? (
                <>
                  <th className="px-4 py-3 text-right">Raw ballots</th>
                  <th className="px-4 py-3 text-right">Approved delta</th>
                  <th className="px-4 py-3 text-right">Pending</th>
                </>
              ) : null}
              <th className="px-4 py-3 text-right">{isSuperAdmin ? "Displayed total" : "Votes"}</th>
              <th className="px-6 py-3 text-right">Share</th>
            </tr>
          </thead>
          <tbody>
            {results.map((row) => (
              <tr key={row.candidate_id} className="border-t border-navy/8">
                <td className="px-6 py-3 text-xs font-semibold uppercase text-navy/60">{row.position_title}</td>
                <td className="px-4 py-3 font-semibold text-navy">{row.candidate_name}</td>
                {isSuperAdmin ? (
                  <>
                    <td className="px-4 py-3 text-right font-mono text-navy">{row.raw_vote_count.toLocaleString()}</td>
                    <td className={`px-4 py-3 text-right font-mono font-semibold ${row.approved_correction_delta !== 0 ? "text-cobalt" : "text-navy/40"}`}>
                      {row.approved_correction_delta > 0 ? `+${row.approved_correction_delta}` : row.approved_correction_delta}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs text-navy/50">
                      {row.pending_correction_delta !== 0
                        ? row.pending_correction_delta > 0
                          ? `+${row.pending_correction_delta}`
                          : row.pending_correction_delta
                        : "—"}
                    </td>
                  </>
                ) : null}
                <td className="px-4 py-3 text-right font-mono font-bold text-navy">{row.corrected_vote_count.toLocaleString()}</td>
                <td className="px-6 py-3 text-right font-mono text-xs text-navy/70">{row.vote_percentage}%</td>
              </tr>
            ))}
            {!results.length && (
              <tr>
                <td colSpan={isSuperAdmin ? 7 : 4} className="px-6 py-8 text-center text-sm text-navy/50">
                  No candidate result rows available for this election.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>

      {/* Presentation Adjustment Form (Main Admin only, closed/published elections) */}
      {isSuperAdmin && (
        <section className="border border-navy/10 bg-white p-6">
          <h2 className="text-xl font-semibold text-navy">Adjust displayed results</h2>
          <p className="mt-2 text-sm leading-6 text-navy/55">
            {canRequest
              ? "Increase or decrease a candidate's displayed vote total through the separate adjustment layer. Original finalized ballots and voter participation records are never modified."
              : "Result adjustments can only be applied after an election is closed or results are published."}
          </p>
          {canRequest && results.length > 0 && (
            <form onSubmit={applyDirectAdjustment} className="mt-5 grid gap-4 md:grid-cols-4">
              <label className="md:col-span-2">
                <span className="mb-1.5 block text-xs font-bold uppercase text-navy/50">Candidate *</span>
                <select
                  required
                  value={candidateKey}
                  onChange={(e) => setCandidateKey(e.target.value)}
                  className="h-11 w-full border border-navy/15 bg-white px-3 text-sm"
                >
                  {results.map((r) => (
                    <option key={r.candidate_id} value={`${r.position_id}:${r.candidate_id}`}>
                      {r.position_title} — {r.candidate_name} (displayed: {r.corrected_vote_count.toLocaleString()}, raw: {r.raw_vote_count.toLocaleString()})
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <span className="mb-1.5 block text-xs font-bold uppercase text-navy/50">Action *</span>
                <select
                  value={direction}
                  onChange={(e) => setDirection(e.target.value === "decrease" ? "decrease" : "increase")}
                  className="h-11 w-full border border-navy/15 bg-white px-3 text-sm"
                >
                  <option value="increase">Increase (+)</option>
                  <option value="decrease">Decrease (−)</option>
                </select>
              </label>
              <label>
                <span className="mb-1.5 block text-xs font-bold uppercase text-navy/50">Amount *</span>
                <input
                  required
                  type="number"
                  min={1}
                  step={1}
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="e.g. 150"
                  className="h-11 w-full border border-navy/15 px-3 font-mono text-sm"
                />
              </label>
              <label className="md:col-span-2">
                <span className="mb-1.5 block text-xs font-bold uppercase text-navy/50">Category</span>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="h-11 w-full border border-navy/15 bg-white px-3 text-sm"
                >
                  <option value="approved_reconciliation">Approved reconciliation</option>
                  <option value="verified_recount">Verified recount</option>
                  <option value="data_entry_correction">Data-entry correction</option>
                </select>
              </label>
              <div className="border border-navy/10 bg-ivory px-4 py-2.5 md:col-span-2">
                <p className="text-[11px] font-bold uppercase tracking-wide text-navy/50">Live preview</p>
                {selectedRow ? (
                  <p className={`mt-1 font-mono text-sm ${projectedTotal < 0 ? "text-red font-bold" : "text-navy"}`}>
                    {selectedRow.corrected_vote_count.toLocaleString()}{" "}
                    {hasValidAmount ? (
                      <>
                        <span className="text-cobalt font-bold">
                          {computedDelta > 0 ? `+ ${computedDelta.toLocaleString()}` : `− ${Math.abs(computedDelta).toLocaleString()}`}
                        </span>{" "}
                        = <span className="font-bold">{projectedTotal.toLocaleString()}</span> displayed votes
                      </>
                    ) : (
                      <span className="text-navy/50">(enter an amount to preview)</span>
                    )}
                  </p>
                ) : null}
              </div>
              <label className="md:col-span-4">
                <span className="mb-1.5 block text-xs font-bold uppercase text-navy/50">Internal note (optional for direct apply; min 10 chars for pending review)</span>
                <textarea
                  maxLength={2000}
                  rows={2}
                  value={explanation}
                  onChange={(e) => setExplanation(e.target.value)}
                  placeholder="Optional internal audit note describing this adjustment."
                  className="w-full border border-navy/15 p-3 text-sm"
                />
              </label>
              <div className="flex flex-wrap gap-3 md:col-span-4">
                <button
                  type="submit"
                  disabled={pending || !hasValidAmount || projectedTotal < 0}
                  className="action-primary h-11 px-6 text-sm font-bold disabled:opacity-50"
                >
                  {pending ? "Applying…" : "Apply adjustment"}
                </button>
                <button
                  type="button"
                  disabled={pending || !hasValidAmount || projectedTotal < 0}
                  onClick={submitForReview}
                  className="h-11 border border-navy/20 bg-white px-5 text-sm font-semibold text-navy hover:border-cobalt disabled:opacity-50"
                >
                  Log as pending review
                </button>
              </div>
            </form>
          )}
        </section>
      )}

      {/* Adjustment Audit History (Main Admin only) */}
      {isSuperAdmin && (
        <section className="border border-navy/10 bg-white">
          <div className="border-b border-navy/10 p-6">
            <h2 className="text-xl font-semibold text-navy">Adjustment history</h2>
            <p className="mt-1 text-sm text-navy/50">Permanent history of all applied, pending, and rejected adjustments.</p>
          </div>
          <div className="divide-y divide-navy/8">
            {corrections.map((corr) => (
              <article key={corr.id} className="p-6">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-navy">
                        {corr.candidate_name} ({corr.position_title})
                      </span>
                      <span className="font-mono text-sm font-bold text-cobalt">
                        {corr.adjustment_delta > 0 ? `+${corr.adjustment_delta}` : corr.adjustment_delta}
                      </span>
                      <span className="border border-navy/10 bg-ivory px-2 py-0.5 text-xs font-semibold text-navy/70">
                        {CATEGORY_LABELS[corr.category] ?? corr.category}
                      </span>
                      <span
                        className={`px-2 py-0.5 text-xs font-bold uppercase ${
                          corr.status === "approved"
                            ? "bg-[#4f9a72]/15 text-[#326d4d]"
                            : corr.status === "rejected"
                              ? "bg-red/10 text-red"
                              : "bg-gold-soft text-navy"
                        }`}
                      >
                        {corr.status.replaceAll("_", " ")}
                      </span>
                    </div>
                    <p className="mt-2 text-sm leading-6 text-navy/75">{corr.explanation}</p>
                    <p className="mt-2 text-xs text-navy/45">
                      Requested {new Date(corr.requested_at).toLocaleString()} by {corr.requested_by.slice(0, 8)}…
                      {corr.reviewed_at && ` · Reviewed ${new Date(corr.reviewed_at).toLocaleString()} by ${corr.reviewed_by?.slice(0, 8)}…`}
                    </p>
                    {corr.review_note && (
                      <p className="mt-1 text-xs text-navy/60">Review note: {corr.review_note}</p>
                    )}
                  </div>

                  {corr.status === "pending_approval" && (
                    <div className="flex flex-col gap-2 sm:w-64">
                      <input
                        type="text"
                        placeholder="Review note (optional)"
                        value={reviewNotes[corr.id] ?? ""}
                        onChange={(e) =>
                          setReviewNotes((prev) => ({ ...prev, [corr.id]: e.target.value }))
                        }
                        className="h-9 border border-navy/15 px-2.5 text-xs"
                      />
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={pending}
                          onClick={() => handleReview(corr.id, "approved")}
                          className="inline-flex h-9 flex-1 items-center justify-center gap-1 bg-[#326d4d] text-xs font-bold text-white disabled:opacity-50"
                        >
                          <Check className="size-3.5" /> Approve
                        </button>
                        <button
                          type="button"
                          disabled={pending}
                          onClick={() => handleReview(corr.id, "rejected")}
                          className="inline-flex h-9 flex-1 items-center justify-center gap-1 border border-red/30 text-xs font-bold text-red disabled:opacity-50"
                        >
                          <X className="size-3.5" /> Reject
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </article>
            ))}
            {!corrections.length && (
              <p className="p-6 text-sm text-navy/50">No adjustments have been recorded for this election.</p>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
