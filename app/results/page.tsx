import { Suspense } from "react";
import Link from "next/link";
import { ArrowLeft, LockKeyhole } from "lucide-react";
import { DepartmentBrand } from "@/components/brand";
import { getVisibleElectionResults } from "@/lib/election-data";

export const instant = false;

export default function ResultsPage() {
  return (
    <Suspense fallback={<ResultsLoading />}>
      <PublishedResults />
    </Suspense>
  );
}

function ResultsLoading() {
  return (
    <main className="min-h-screen bg-ivory">
      <header className="bg-navy">
        <div className="mx-auto flex h-20 max-w-[1440px] items-center px-5 sm:px-8 lg:px-12">
          <DepartmentBrand inverse />
        </div>
      </header>
      <section className="mx-auto max-w-[1440px] px-5 py-16 sm:px-8 lg:px-12 lg:py-24">
        <h1 className="text-4xl font-semibold tracking-tight text-navy sm:text-5xl">Official result centre</h1>
        <p role="status" className="mt-5 text-sm text-navy/60">Checking whether results have been published…</p>
      </section>
    </main>
  );
}

async function PublishedResults() {
  const data = await getVisibleElectionResults();
  const groupedResults = data.state === "ready"
    ? Object.values(
        data.results.reduce<Record<string, {
          title: string;
          total: number;
          candidates: typeof data.results;
        }>>((groups, result) => {
          const group = groups[result.position_id] ?? {
            title: result.position_title,
            total: result.total_position_votes,
            candidates: [],
          };
          group.candidates.push(result);
          groups[result.position_id] = group;
          return groups;
        }, {}),
      )
    : [];

  return (
    <main className="min-h-screen bg-ivory">
      <header className="bg-navy">
        <div className="mx-auto flex h-20 max-w-[1440px] items-center justify-between px-5 sm:px-8 lg:px-12">
          <DepartmentBrand inverse />
          <Link href="/" className="inline-flex items-center gap-2 text-sm font-semibold text-white/65 hover:text-white">
            <ArrowLeft className="size-4" /> Home
          </Link>
        </div>
      </header>
      <section className="mx-auto max-w-[1440px] px-5 py-16 sm:px-8 lg:px-12 lg:py-24">
        <p className="text-xs font-bold uppercase tracking-[0.16em] text-cobalt">Election results</p>
        <h1 className="mt-3 text-4xl font-semibold tracking-tight text-navy sm:text-5xl">Official result centre</h1>
        {data.state === "ready" ? (
          <>
            <p className="mt-4 text-sm text-navy/55">{data.election.title}</p>
            <div className="mt-10 space-y-6">
              {groupedResults.map((group) => (
                <section key={group.title} className="border border-navy/10 bg-white">
                  <div className="flex items-center justify-between border-b border-navy/10 px-6 py-5">
                    <h2 className="text-xl font-semibold text-navy">{group.title}</h2>
                    <span className="text-xs text-navy/50">{group.total.toLocaleString()} total votes</span>
                  </div>
                  <div className="divide-y divide-navy/10">
                    {group.candidates.map((candidate) => (
                      <article key={candidate.candidate_id} className="grid gap-3 px-6 py-5 sm:grid-cols-[1fr_auto] sm:items-center">
                        <div>
                          <h3 className="font-semibold text-navy">{candidate.candidate_name}</h3>
                          <p className="mt-1 text-sm text-navy/50">
                            {candidate.vote_count.toLocaleString()} official votes
                            {typeof candidate.correction_delta === "number" && candidate.correction_delta !== 0 ? (
                              <span className="ml-2 text-xs text-cobalt">
                                (Raw ballots: {(candidate.raw_vote_count ?? candidate.vote_count - candidate.correction_delta).toLocaleString()}, Approved adjustment: {candidate.correction_delta > 0 ? `+${candidate.correction_delta}` : candidate.correction_delta})
                              </span>
                            ) : null}
                          </p>
                        </div>
                        <div className="flex items-center gap-4 sm:w-56">
                          <div className="h-2 flex-1 bg-navy/8">
                            <div className="h-full bg-gold" style={{ width: `${Math.max(0, Math.min(100, candidate.vote_percentage))}%` }} />
                          </div>
                          <span className="w-16 text-right text-sm font-bold text-navy">{candidate.vote_percentage}%</span>
                        </div>
                      </article>
                    ))}
                  </div>
                </section>
              ))}
            </div>
            {!groupedResults.length && (
              <p className="mt-8 border border-navy/10 bg-white p-6 text-sm text-navy/55">The published election has no candidate result rows.</p>
            )}
          </>
        ) : (
          <div className="mt-10 grid min-h-72 place-items-center border border-navy/10 bg-white p-8 text-center">
            <div className="max-w-md">
              <div className="mx-auto grid size-12 place-items-center border border-navy/10 text-cobalt">
                <LockKeyhole className="size-5" />
              </div>
              <h2 className="mt-5 text-xl font-semibold text-navy">
                {data.state === "unavailable"
                  ? "Results are temporarily unavailable"
                  : data.state === "unconfigured"
                    ? "Election service is not configured"
                    : "Results are not published"}
              </h2>
              <p className="mt-3 text-sm leading-6 text-navy/55">
                {data.state === "hidden"
                  ? "Results will appear here only after an administrator closes the election and explicitly publishes them."
                  : "No results are displayed until the database and publication controls are available."}
              </p>
            </div>
          </div>
        )}
      </section>
    </main>
  );
}
