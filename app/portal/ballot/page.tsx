import Link from "next/link";
import { LockKeyhole } from "lucide-react";
import { BallotForm } from "@/components/ballot-form";
import { StartBallotButton } from "@/components/start-ballot-button";
import { requireStudent } from "@/lib/auth";
import { getElectionOverview } from "@/lib/election-data";

export default async function BallotPage() {
  const { supabase, student } = await requireStudent();
  const overview = await getElectionOverview();

  if (overview.state !== "ready") {
    return (
      <main className="px-5 py-10 sm:px-8 lg:px-10">
        <h1 className="text-3xl font-semibold text-navy">My ballot</h1>
        <p className="mt-4 max-w-xl border border-navy/10 bg-white p-5 text-sm leading-6 text-navy/60">
          Election details are unavailable. No ballot has been created.
        </p>
      </main>
    );
  }

  const { data: statusRows, error: statusError } = await supabase.rpc(
    "get_student_vote_status",
    { p_election_id: overview.election.id },
  );
  if (statusError) {
    throw new Error(`Unable to load ballot eligibility: ${statusError.message}`);
  }
  const status = statusRows?.[0];

  if (!student.eligible || student.account_status !== "verified" || !status?.eligible) {
    return (
      <main className="px-5 py-10 sm:px-8 lg:px-10">
        <h1 className="text-3xl font-semibold text-navy">My ballot</h1>
        <p className="mt-4 max-w-xl border-l-2 border-gold bg-gold-soft p-5 text-sm leading-6 text-navy/80">
          Your student record is not currently eligible for this election. Contact an election administrator if you believe this is incorrect.
        </p>
      </main>
    );
  }

  if (status.submitted) {
    return (
      <main className="grid min-h-[calc(100vh-80px)] place-items-center px-5 py-12">
        <section className="w-full max-w-lg border border-navy/10 bg-white p-8 text-center sm:p-12">
          <div className="mx-auto grid size-14 place-items-center bg-[#4f9a72] text-white">✓</div>
          <p className="mt-7 text-xs font-bold uppercase tracking-[0.16em] text-cobalt">Submission recorded</p>
          <h1 className="mt-3 text-3xl font-semibold text-navy">Your ballot is complete</h1>
          <p className="mt-4 text-sm leading-6 text-navy/55">
            Your participation is recorded separately from your selections. This account cannot submit another ballot for this election.
          </p>
          <Link href="/portal" className="action-primary mt-8 inline-flex h-12 items-center px-5 text-sm font-bold">Return to overview</Link>
        </section>
      </main>
    );
  }

  if (overview.election.status !== "open") {
    return (
      <main className="px-5 py-10 sm:px-8 lg:px-10">
        <h1 className="text-3xl font-semibold text-navy">My ballot</h1>
        <p className="mt-4 max-w-xl border border-navy/10 bg-white p-5 text-sm leading-6 text-navy/60">
          Voting is not open. The election status is <span className="font-semibold">{overview.election.status.replaceAll("_", " ")}</span>.
        </p>
      </main>
    );
  }

  const { data: draft, error: draftError } = await supabase
    .from("draft_ballots")
    .select("id")
    .eq("election_id", overview.election.id)
    .maybeSingle();
  if (draftError) throw new Error(`Unable to load the private draft ballot: ${draftError.message}`);

  if (!draft) {
    return (
      <main className="px-5 py-10 sm:px-8 lg:px-10">
        <p className="text-xs font-bold uppercase tracking-[0.16em] text-cobalt">{overview.election.title}</p>
        <h1 className="mt-2 text-3xl font-semibold text-navy">Your ballot is ready</h1>
        <p className="mt-4 max-w-xl text-sm leading-6 text-navy/55">
          Starting creates a private draft for your account. Your selections are not counted until you review and submit the complete ballot.
        </p>
        <div className="mt-7">
          <StartBallotButton electionId={overview.election.id} />
        </div>
      </main>
    );
  }

  const { data: selections, error: selectionsError } = await supabase
    .from("draft_selections")
    .select("position_id, candidate_id")
    .eq("ballot_id", draft.id);
  if (selectionsError) throw new Error(`Unable to load draft selections: ${selectionsError.message}`);

  const initialSelections: Record<string, string[]> = {};
  for (const selection of selections ?? []) {
    const existing = initialSelections[selection.position_id] ?? [];
    existing.push(selection.candidate_id);
    initialSelections[selection.position_id] = existing;
  }

  return (
    <>
      <div className="flex items-center gap-2 border-b border-navy/10 bg-white px-5 py-3 text-xs text-navy/55 sm:px-8 lg:px-10">
        <LockKeyhole className="size-4 text-cobalt" />
        Your draft is private and can be changed until submission.
      </div>
      <BallotForm
        electionId={overview.election.id}
        ballotId={draft.id}
        positions={overview.positions}
        initialSelections={initialSelections}
      />
    </>
  );
}
