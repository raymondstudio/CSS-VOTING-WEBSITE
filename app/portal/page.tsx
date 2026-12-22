import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, CircleAlert, Clock3, Vote } from "lucide-react";
import { Countdown } from "@/components/countdown";
import { requireStudent } from "@/lib/auth";
import { getElectionOverview } from "@/lib/election-data";

export default async function PortalPage({
  searchParams,
}: {
  searchParams: Promise<{ submitted?: string }>;
}) {
  const { student, supabase } = await requireStudent();
  if (student.password_setup_required) redirect("/portal/setup-password");

  const overview = await getElectionOverview();
  const election = overview.state === "ready" ? overview.election : null;
  let eligible = false;
  let submitted = false;
  let savedSelections = 0;
  let activePositions = 0;
  let announcements: { id: string; title: string; message: string }[] = [];

  if (election && overview.state === "ready") {
    const { data: statusRows, error: statusError } = await supabase.rpc(
      "get_student_vote_status",
      { p_election_id: election.id },
    );
    if (statusError) throw new Error(`Unable to load election status: ${statusError.message}`);
    eligible = Boolean(statusRows?.[0]?.eligible);
    submitted = Boolean(statusRows?.[0]?.submitted);
    activePositions = overview.positions.length;

    const { data: draft, error: draftError } = await supabase
      .from("draft_ballots")
      .select("id")
      .eq("election_id", election.id)
      .maybeSingle();
    if (draftError) throw new Error(`Unable to load ballot progress: ${draftError.message}`);
    if (draft) {
      const { count, error: countError } = await supabase
        .from("draft_selections")
        .select("position_id", { count: "exact", head: true })
        .eq("ballot_id", draft.id);
      if (countError) throw new Error(`Unable to count saved selections: ${countError.message}`);
      savedSelections = count ?? 0;
    }

    const { data: notices, error: noticeError } = await supabase
      .from("announcements")
      .select("id, title, message")
      .eq("visible", true)
      .not("published_at", "is", null)
      .or(`election_id.eq.${election.id},election_id.is.null`)
      .order("published_at", { ascending: false })
      .limit(3);
    if (noticeError) throw new Error(`Unable to load election notices: ${noticeError.message}`);
    announcements = notices ?? [];
  }

  const params = await searchParams;
  const canVote = Boolean(
    election &&
    eligible &&
    !submitted &&
    election.status === "open" &&
    Date.now() >= new Date(election.starts_at).getTime() &&
    Date.now() < new Date(election.ends_at).getTime(),
  );

  return (
    <main className="px-5 py-8 sm:px-8 lg:px-10">
      <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-cobalt">Student overview</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-navy">Welcome, {student.full_name}</h1>
        </div>
        {canVote && (
          <Link href="/portal/ballot" className="inline-flex h-12 items-center gap-3 bg-cobalt px-5 text-sm font-bold text-white">
            {savedSelections ? "Continue voting" : "Start voting"} <ArrowRight className="size-4" />
          </Link>
        )}
      </div>

      {params.submitted === "1" && (
        <p role="status" className="mt-6 border-l-2 border-[#4f9a72] bg-white px-5 py-4 text-sm text-navy">
          Your participation was recorded. Your candidate selections are not linked to your student record.
        </p>
      )}

      <div className="mt-8 grid gap-5 xl:grid-cols-[1.4fr_.6fr]">
        <section className="border border-navy/10 bg-navy p-6 text-white sm:p-8">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-white/45">Election status</p>
          {election ? (
            <>
              <div className="mt-5 flex items-start justify-between gap-5">
                <div>
                  <h2 className="text-2xl font-semibold">{election.title}</h2>
                  <p className="mt-2 text-sm text-white/55">
                    {election.status === "open"
                      ? `Voting closes ${new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeStyle: "short", timeZone: "Africa/Lagos" }).format(new Date(election.ends_at))}`
                      : `Voting is ${election.status.replaceAll("_", " ")}.`}
                  </p>
                </div>
                <span className="shrink-0 border border-brass/40 px-3 py-2 text-xs font-bold text-brass">{election.status.replaceAll("_", " ")}</span>
              </div>
              {election.status === "open" && (
                <div className="mt-8 border-t border-white/10 pt-7">
                  <Countdown target={election.ends_at} />
                </div>
              )}
            </>
          ) : (
            <p className="mt-5 text-sm leading-6 text-white/60">Election information is not available. Contact an administrator if this persists.</p>
          )}
        </section>

        <section className="border border-navy/10 bg-white p-6">
          <div className="flex items-center justify-between">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-navy/45">Ballot progress</p>
            <Vote className="size-5 text-cobalt" />
          </div>
          <div className="mt-7 flex items-end gap-2">
            <span className="text-5xl font-semibold tracking-tight text-navy">{submitted ? activePositions : savedSelections}</span>
            <span className="mb-1 text-sm text-navy/45">of {activePositions} positions</span>
          </div>
          <div className="mt-5 h-1.5 bg-navy/8">
            <div className="h-full bg-cobalt" style={{ width: `${activePositions ? Math.min(100, (savedSelections / activePositions) * 100) : 0}%` }} />
          </div>
          <p className="mt-5 text-sm leading-6 text-navy/55">
            {submitted ? "Your ballot has been submitted." : savedSelections ? "Your draft is saved privately." : "No draft selections have been saved."}
          </p>
        </section>
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-3">
        <section className="border border-navy/10 bg-white p-6">
          <div className="flex items-center gap-3">
            <CircleAlert className="size-5 text-brass" />
            <h2 className="font-semibold text-navy">Election notices</h2>
          </div>
          {announcements.length ? (
            <div className="mt-4 space-y-4">
              {announcements.map((notice) => (
                <article key={notice.id} className="border-t border-navy/10 pt-4 first:border-0 first:pt-0">
                  <h3 className="text-sm font-semibold text-navy">{notice.title}</h3>
                  <p className="mt-1 text-sm leading-6 text-navy/55">{notice.message}</p>
                </article>
              ))}
            </div>
          ) : (
            <p className="mt-4 text-sm leading-6 text-navy/55">No active notices.</p>
          )}
        </section>
        <section className="border border-navy/10 bg-white p-6">
          <div className="flex items-center gap-3">
            <Clock3 className="size-5 text-cobalt" />
            <h2 className="font-semibold text-navy">Submission status</h2>
          </div>
          <p className="mt-4 text-sm text-navy/55">{submitted ? "Your participation is recorded." : "Your final ballot has not been submitted."}</p>
        </section>
        <section className="border border-navy/10 bg-white p-6">
          <h2 className="font-semibold text-navy">Voting eligibility</h2>
          <p className="mt-4 text-sm text-navy/55">
            <span className={`mr-2 inline-block size-2 rounded-full ${eligible ? "bg-[#4f9a72]" : "bg-brass"}`} />
            {eligible ? "Eligible student" : "Not currently eligible"}
          </p>
          <Link href="/portal/settings" className="mt-5 inline-flex text-sm font-bold text-cobalt">Account details <ArrowRight className="ml-1 size-4" /></Link>
        </section>
      </div>
    </main>
  );
}
