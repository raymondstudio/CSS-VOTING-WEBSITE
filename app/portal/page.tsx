import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, CalendarDays, CheckCircle2, CircleAlert, Clock3, Vote } from "lucide-react";
import { Countdown } from "@/components/countdown";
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

export default async function PortalPage({
  searchParams,
}: {
  searchParams: Promise<{ submitted?: string }>;
}) {
  const { student, supabase } = await requireStudent();
  if (student.password_setup_required) redirect("/portal/setup-password");

  const overview = await getElectionOverview();
  const election = overview.state === "ready" ? overview.election : null;
  const upcomingElections = overview.state === "ready" ? overview.upcomingElections : [];

  let electionVoteEligible: boolean | null = null;
  let submitted = false;
  let savedSelections = 0;
  let activePositions = 0;
  let announcements: { id: string; title: string; message: string }[] = [];
  let loadWarning = "";

  if (election && overview.state === "ready") {
    activePositions = overview.positions.length;

    const { data: statusRows, error: statusError } = await supabase.rpc(
      "get_student_vote_status",
      { p_election_id: election.id },
    );
    if (statusError) {
      logServerError("portal.vote_status", statusError, { electionId: election.id, studentId: student.id });
      loadWarning = "We couldn't verify your latest ballot status. Please refresh and try again.";
    } else if (statusRows?.[0]) {
      electionVoteEligible = Boolean(statusRows[0].eligible);
      submitted = Boolean(statusRows[0].submitted);
    }

    const { data: draft, error: draftError } = await supabase
      .from("draft_ballots")
      .select("id")
      .eq("election_id", election.id)
      .maybeSingle();
    if (draftError) {
      logServerError("portal.draft_lookup", draftError, { electionId: election.id, studentId: student.id });
    } else if (draft) {
      const { count, error: countError } = await supabase
        .from("draft_selections")
        .select("position_id", { count: "exact", head: true })
        .eq("ballot_id", draft.id);
      if (countError) {
        logServerError("portal.draft_count", countError, { electionId: election.id, ballotId: draft.id });
      } else {
        savedSelections = count ?? 0;
      }
    }

    const { data: notices, error: noticeError } = await supabase
      .from("announcements")
      .select("id, title, message")
      .eq("visible", true)
      .not("published_at", "is", null)
      .or(`election_id.eq.${election.id},election_id.is.null`)
      .order("published_at", { ascending: false })
      .limit(3);
    if (noticeError) {
      logServerError("portal.announcements", noticeError, { electionId: election.id });
    } else {
      announcements = notices ?? [];
    }
  } else if (overview.state === "none") {
    const { data: notices, error: noticeError } = await supabase
      .from("announcements")
      .select("id, title, message")
      .eq("visible", true)
      .not("published_at", "is", null)
      .is("election_id", null)
      .order("published_at", { ascending: false })
      .limit(3);
    if (noticeError) {
      logServerError("portal.global_announcements", noticeError);
    } else {
      announcements = notices ?? [];
    }
  }

  // Note: get_student_vote_status() already enforces student.eligible, verified,
  // password_setup_required, email_setup_required, and COALESCE(ee.eligible, true).
  const eligibility = evaluateStudentEligibility({
    student,
    election,
    electionSpecificEligible:
      electionVoteEligible === null ? null : electionVoteEligible,
    submitted,
  });

  const params = await searchParams;
  const progressPercent = activePositions
    ? Math.min(100, ((submitted ? activePositions : savedSelections) / activePositions) * 100)
    : 0;

  return (
    <main className="px-5 py-8 sm:px-8 lg:px-10">
      <div className="flex flex-col justify-between gap-5 border-b border-navy/10 pb-6 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-cobalt">Student overview</p>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight text-navy sm:text-3xl">
            Welcome, {student.full_name}
          </h1>
          <p className="mt-1 text-sm text-navy/55">{student.matriculation_number}</p>
        </div>
        {eligibility.canVote && (
          <Link href="/portal/ballot" className="action-primary inline-flex h-11 items-center gap-2.5 px-5 text-sm font-bold">
            {savedSelections ? "Continue voting" : "Start voting"} <ArrowRight className="size-4" />
          </Link>
        )}
      </div>

      {params.submitted === "1" && (
        <p role="status" className="mt-6 flex items-start gap-3 border-l-2 border-[#4f9a72] bg-white px-5 py-4 text-sm text-navy">
          <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-[#4f9a72]" />
          Your participation was recorded. Your candidate selections are not linked to your student record.
        </p>
      )}

      {loadWarning && (
        <p role="alert" className="mt-6 border-l-2 border-red bg-white px-5 py-4 text-sm text-navy/80">
          {loadWarning}
        </p>
      )}

      {/* Primary Election Banner */}
      <section className="mt-8 bg-navy px-6 py-7 text-white sm:px-8 sm:py-8">
        <p className="text-xs font-bold uppercase tracking-[0.16em] text-white/50">
          {election?.status === "open" ? "Active election" : "Election status"}
        </p>
        {election ? (
          <>
            <div className="mt-4 flex flex-wrap items-start justify-between gap-4">
              <div className="min-w-0">
                <h2 className="text-2xl font-semibold tracking-tight">{election.title}</h2>
                <p className="mt-2 text-sm text-white/65">
                  {election.status === "open"
                    ? `Voting closes ${formatLagosDate(election.ends_at)}.`
                    : election.status === "upcoming"
                      ? `Voting opens ${formatLagosDate(election.starts_at)}.`
                      : election.status === "paused"
                        ? "Voting is temporarily paused by an administrator."
                        : `Voting is ${election.status.replaceAll("_", " ")}.`}
                </p>
              </div>
              <span className="shrink-0 border border-gold/60 bg-gold/10 px-3 py-1.5 text-xs font-bold capitalize text-gold">
                {election.status.replaceAll("_", " ")}
              </span>
            </div>
            {(election.status === "open" || election.status === "upcoming") && (
              <div className="mt-7 border-t border-white/10 pt-6">
                <Countdown target={election.status === "open" ? election.ends_at : election.starts_at} />
              </div>
            )}
          </>
        ) : (
          <div className="mt-4 max-w-2xl">
            <h2 className="text-2xl font-semibold tracking-tight">
              {overview.state === "unavailable"
                ? "Election service temporarily unavailable"
                : overview.state === "unconfigured"
                  ? "Election service not configured"
                  : "There is currently no open election."}
            </h2>
            <p className="mt-2 text-sm leading-6 text-white/65">
              {overview.state === "none"
                ? "No election is accepting ballots right now. When an election is scheduled or opened, it will appear here automatically."
                : "We couldn't load election details at the moment. Please check back shortly."}
            </p>
          </div>
        )}
      </section>

      {/* Clean horizontal summary strip separated by subtle dividers (no nested boxes) */}
      <div className="mt-8 grid gap-8 border-b border-navy/10 pb-8 md:grid-cols-3">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.14em] text-navy/45">
            <Vote className="size-4 text-cobalt" />
            Ballot progress
          </div>
          <div className="mt-4 flex items-baseline gap-2">
            <span className="text-4xl font-semibold tracking-tight text-navy">
              {submitted ? activePositions : savedSelections}
            </span>
            <span className="text-sm text-navy/50">of {activePositions} positions</span>
          </div>
          <div className="mt-3 h-1.5 w-full bg-navy/8">
            <div className="h-full bg-gold transition-all" style={{ width: `${progressPercent}%` }} />
          </div>
          <p className="mt-3 text-sm text-navy/60">
            {submitted
              ? "Your ballot has been submitted."
              : election?.status === "open"
                ? savedSelections
                  ? "Your draft is saved privately."
                  : "No draft selections saved yet."
                : "Draft voting opens when polling starts."}
          </p>
        </div>

        <div className="md:border-l md:border-navy/10 md:pl-8">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.14em] text-navy/45">
            <Clock3 className="size-4 text-cobalt" />
            Voting eligibility
          </div>
          <p className="mt-4 flex items-center gap-2 text-base font-semibold text-navy">
            <span className={`inline-block size-2.5 rounded-full ${eligibility.eligible ? "bg-[#4f9a72]" : "bg-red"}`} />
            {eligibility.label}
          </p>
          <p className="mt-2 text-sm leading-6 text-navy/60">{eligibility.message}</p>
          <Link href="/portal/settings" className="mt-3 inline-flex items-center gap-1 text-sm font-bold text-cobalt hover:underline">
            Account details <ArrowRight className="size-3.5" />
          </Link>
        </div>

        <div className="md:border-l md:border-navy/10 md:pl-8">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.14em] text-navy/45">
            <CircleAlert className="size-4 text-brass" />
            Election notices
          </div>
          {announcements.length ? (
            <div className="mt-4 space-y-3">
              {announcements.map((notice) => (
                <article key={notice.id} className="border-t border-navy/8 pt-3 first:border-0 first:pt-0">
                  <h3 className="text-sm font-semibold text-navy">{notice.title}</h3>
                  <p className="mt-0.5 text-sm leading-5 text-navy/60">{notice.message}</p>
                </article>
              ))}
            </div>
          ) : (
            <p className="mt-4 text-sm leading-6 text-navy/60">No active notices at this time.</p>
          )}
        </div>
      </div>

      {/* Upcoming elections list when available */}
      {upcomingElections.length > 0 && (
        <section className="mt-8">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.14em] text-navy/45">
            <CalendarDays className="size-4 text-cobalt" />
            Upcoming elections
          </div>
          <div className="mt-4 divide-y divide-navy/10 border-t border-navy/10">
            {upcomingElections.map((item) => (
              <div key={item.id} className="flex flex-col justify-between gap-2 py-4 sm:flex-row sm:items-center">
                <div>
                  <h3 className="text-sm font-semibold text-navy">{item.title}</h3>
                  <p className="mt-0.5 text-xs text-navy/55">
                    Opens {formatLagosDate(item.starts_at)} · Closes {formatLagosDate(item.ends_at)}
                  </p>
                </div>
                <span className="w-fit border border-navy/15 px-2.5 py-1 text-xs font-semibold text-navy/70">
                  Upcoming
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </main>
  );
}
