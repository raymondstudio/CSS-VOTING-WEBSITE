import Link from "next/link";
import { CalendarDays, LockKeyhole, PauseCircle } from "lucide-react";
import { BallotForm } from "@/components/ballot-form";
import { Countdown } from "@/components/countdown";
import { StartBallotButton } from "@/components/start-ballot-button";
import { requireStudent } from "@/lib/auth";
import { getElectionOverview } from "@/lib/election-data";
import { evaluateStudentEligibility } from "@/lib/eligibility";
import { logServerError } from "@/lib/error-messages";

function formatLagosDate(value: string) {
  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "long",
    timeStyle: "short",
    timeZone: "Africa/Lagos",
  }).format(new Date(value));
}

export default async function BallotPage() {
  const { supabase, student } = await requireStudent();
  const overview = await getElectionOverview();

  if (overview.state !== "ready") {
    return (
      <main className="px-5 py-10 sm:px-8 lg:px-10">
        <p className="text-xs font-bold uppercase tracking-[0.16em] text-cobalt">My ballot</p>
        <h1 className="mt-2 text-3xl font-semibold text-navy">
          {overview.state === "none"
            ? "There is currently no open election."
            : "Ballot temporarily unavailable"}
        </h1>
        <p className="mt-4 max-w-xl border-l-2 border-navy/20 bg-white px-5 py-4 text-sm leading-6 text-navy/65">
          {overview.state === "none"
            ? "No election is currently open for voting. Check your student overview for upcoming election schedules and announcements."
            : "We couldn't load election details right now. Please refresh the page or try again shortly."}
        </p>
        <Link href="/portal" className="mt-6 inline-flex h-11 items-center border border-navy/15 bg-white px-5 text-sm font-semibold text-navy hover:border-navy/40">
          Return to overview
        </Link>
      </main>
    );
  }

  const { data: statusRows, error: statusError } = await supabase.rpc(
    "get_student_vote_status",
    { p_election_id: overview.election.id },
  );
  if (statusError) {
    logServerError("ballot.page.vote_status", statusError, {
      electionId: overview.election.id,
      studentId: student.id,
    });
    return (
      <main className="px-5 py-10 sm:px-8 lg:px-10">
        <h1 className="text-3xl font-semibold text-navy">My ballot</h1>
        <p role="alert" className="mt-4 max-w-xl border-l-2 border-red bg-white px-5 py-4 text-sm leading-6 text-navy/75">
          We couldn&apos;t load your ballot. Please try again.
        </p>
        <Link href="/portal" className="mt-6 inline-flex h-11 items-center border border-navy/15 bg-white px-5 text-sm font-semibold text-navy">
          Return to overview
        </Link>
      </main>
    );
  }

  const status = statusRows?.[0];
  const eligibility = evaluateStudentEligibility({
    student,
    election: overview.election,
    electionSpecificEligible: status ? Boolean(status.eligible) : null,
    submitted: Boolean(status?.submitted),
  });

  // Account-level or election-specific ineligibility (NOT caused by election being upcoming/closed).
  if (!eligibility.eligible) {
    return (
      <main className="px-5 py-10 sm:px-8 lg:px-10">
        <p className="text-xs font-bold uppercase tracking-[0.16em] text-cobalt">{overview.election.title}</p>
        <h1 className="mt-2 text-3xl font-semibold text-navy">{eligibility.label}</h1>
        <p className="mt-4 max-w-xl border-l-2 border-gold bg-gold-soft px-5 py-4 text-sm leading-6 text-navy/85">
          {eligibility.message}
        </p>
        <Link href="/portal" className="mt-6 inline-flex h-11 items-center border border-navy/15 bg-white px-5 text-sm font-semibold text-navy">
          Return to overview
        </Link>
      </main>
    );
  }

  if (eligibility.submitted) {
    return (
      <main className="grid min-h-[calc(100vh-80px)] place-items-center px-5 py-12">
        <section className="w-full max-w-lg border border-navy/10 bg-white p-8 text-center sm:p-12">
          <div className="mx-auto grid size-14 place-items-center bg-[#4f9a72] text-white">✓</div>
          <p className="mt-7 text-xs font-bold uppercase tracking-[0.16em] text-cobalt">Submission recorded</p>
          <h1 className="mt-3 text-3xl font-semibold text-navy">Your ballot is complete</h1>
          <p className="mt-4 text-sm leading-6 text-navy/60">
            You have already submitted your ballot. Your participation is recorded separately from your candidate selections.
          </p>
          <Link href="/portal" className="action-primary mt-8 inline-flex h-12 items-center px-5 text-sm font-bold">
            Return to overview
          </Link>
        </section>
      </main>
    );
  }

  if (overview.election.status === "upcoming") {
    return (
      <main className="px-5 py-10 sm:px-8 lg:px-10">
        <p className="text-xs font-bold uppercase tracking-[0.16em] text-cobalt">{overview.election.title}</p>
        <h1 className="mt-2 text-3xl font-semibold text-navy">There is currently no open election.</h1>
        <div className="mt-5 flex max-w-xl items-start gap-3 border-l-2 border-[#4f9a72] bg-white px-5 py-4 text-sm leading-6 text-navy/75">
          <CalendarDays className="mt-0.5 size-4 shrink-0 text-[#4f9a72]" />
          <div>
            <p className="font-semibold text-navy">You are eligible to vote in this election.</p>
            <p className="mt-1">Voting opens {formatLagosDate(overview.election.starts_at)}. Return here when polling begins.</p>
          </div>
        </div>
        <div className="mt-6 max-w-xl bg-navy px-6 py-5 text-white">
          <p className="mb-3 text-xs font-bold uppercase tracking-[0.14em] text-white/50">Opens in</p>
          <Countdown target={overview.election.starts_at} />
        </div>
        <Link href="/portal" className="mt-6 inline-flex h-11 items-center border border-navy/15 bg-white px-5 text-sm font-semibold text-navy">
          Return to overview
        </Link>
      </main>
    );
  }

  if (overview.election.status === "paused") {
    return (
      <main className="px-5 py-10 sm:px-8 lg:px-10">
        <p className="text-xs font-bold uppercase tracking-[0.16em] text-cobalt">{overview.election.title}</p>
        <h1 className="mt-2 text-3xl font-semibold text-navy">Voting is temporarily paused.</h1>
        <p className="mt-4 flex max-w-xl items-start gap-3 border-l-2 border-gold bg-gold-soft px-5 py-4 text-sm leading-6 text-navy/85">
          <PauseCircle className="mt-0.5 size-4 shrink-0 text-brass" />
          You remain eligible to vote. Ballot submission will reopen when an administrator resumes the election.
        </p>
        <Link href="/portal" className="mt-6 inline-flex h-11 items-center border border-navy/15 bg-white px-5 text-sm font-semibold text-navy">
          Return to overview
        </Link>
      </main>
    );
  }

  if (overview.election.status !== "open") {
    return (
      <main className="px-5 py-10 sm:px-8 lg:px-10">
        <p className="text-xs font-bold uppercase tracking-[0.16em] text-cobalt">{overview.election.title}</p>
        <h1 className="mt-2 text-3xl font-semibold text-navy">There is currently no open election.</h1>
        <p className="mt-4 max-w-xl border-l-2 border-navy/20 bg-white px-5 py-4 text-sm leading-6 text-navy/65">
          This election is currently <span className="font-semibold">{overview.election.status.replaceAll("_", " ")}</span> and is not accepting ballots.
        </p>
        <Link href="/portal" className="mt-6 inline-flex h-11 items-center border border-navy/15 bg-white px-5 text-sm font-semibold text-navy">
          Return to overview
        </Link>
      </main>
    );
  }

  const { data: draft, error: draftError } = await supabase
    .from("draft_ballots")
    .select("id")
    .eq("election_id", overview.election.id)
    .maybeSingle();
  if (draftError) {
    logServerError("ballot.page.draft_lookup", draftError, { electionId: overview.election.id });
    return (
      <main className="px-5 py-10 sm:px-8 lg:px-10">
        <h1 className="text-3xl font-semibold text-navy">My ballot</h1>
        <p role="alert" className="mt-4 max-w-xl border-l-2 border-red bg-white px-5 py-4 text-sm leading-6 text-navy/75">
          We couldn&apos;t load your ballot. Please try again.
        </p>
      </main>
    );
  }

  if (!draft) {
    return (
      <main className="px-5 py-10 sm:px-8 lg:px-10">
        <p className="text-xs font-bold uppercase tracking-[0.16em] text-cobalt">{overview.election.title}</p>
        <h1 className="mt-2 text-3xl font-semibold text-navy">Your ballot is ready</h1>
        <p className="mt-4 max-w-xl text-sm leading-6 text-navy/60">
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
  if (selectionsError) {
    logServerError("ballot.page.selections", selectionsError, { ballotId: draft.id });
    return (
      <main className="px-5 py-10 sm:px-8 lg:px-10">
        <h1 className="text-3xl font-semibold text-navy">My ballot</h1>
        <p role="alert" className="mt-4 max-w-xl border-l-2 border-red bg-white px-5 py-4 text-sm leading-6 text-navy/75">
          We couldn&apos;t load your saved selections. Please try again.
        </p>
      </main>
    );
  }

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
