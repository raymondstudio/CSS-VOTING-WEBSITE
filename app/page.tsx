import { Suspense } from "react";
import Link from "next/link";
import { ArrowRight, CalendarDays, ChevronRight, LockKeyhole, UserRoundCheck } from "lucide-react";
import { DepartmentBrand } from "@/components/brand";
import { Countdown } from "@/components/countdown";
import { getElectionOverview } from "@/lib/election-data";

export const instant = false;

function formatDate(value: string) {
  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "long",
    timeStyle: "short",
    timeZone: "Africa/Lagos",
  }).format(new Date(value));
}

export default function Home() {
  return (
    <Suspense fallback={<HomeLoading />}>
      <ElectionHome />
    </Suspense>
  );
}

function HomeLoading() {
  return (
    <main className="min-h-screen bg-ivory">
      <header className="bg-navy text-white">
        <div className="mx-auto flex h-20 max-w-[1440px] items-center justify-between px-5 sm:px-8 lg:px-12">
          <DepartmentBrand inverse />
          <Link href="/login" className="action-primary inline-flex h-11 items-center px-4 text-sm font-bold">
            Student sign in
          </Link>
        </div>
      </header>
      <section className="mx-auto max-w-[1440px] px-5 py-20 sm:px-8 lg:px-12">
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-cobalt">Election information</p>
        <h1 className="mt-3 max-w-2xl text-4xl font-semibold tracking-tight text-navy sm:text-5xl">
          Your vote. Your voice. Your future.
        </h1>
        <p role="status" className="mt-6 text-sm text-navy/60">Loading the current election details…</p>
      </section>
    </main>
  );
}

async function ElectionHome() {
  const overview = await getElectionOverview();
  const election = overview.state === "ready" ? overview.election : null;
  const positions = overview.state === "ready" ? overview.positions : [];

  return (
    <main className="min-h-screen bg-ivory">
      <header className="bg-navy text-white">
        <div className="mx-auto flex h-20 max-w-[1440px] items-center justify-between px-5 sm:px-8 lg:px-12">
          <DepartmentBrand inverse />
          <nav className="hidden items-center gap-7 md:flex" aria-label="Primary navigation">
            <Link className="nav-link" href="#election">Election</Link>
            <Link className="nav-link" href="#candidates">Candidates</Link>
            <Link className="nav-link" href="#how-to-vote">How to vote</Link>
          </nav>
          <Link href="/login" className="inline-flex h-11 items-center gap-2 border border-white/20 px-4 text-sm font-semibold transition hover:border-white/50 hover:bg-white/10">
            Sign in <ArrowRight className="size-4" />
          </Link>
        </div>
      </header>

      <section className="relative overflow-hidden bg-navy text-white">
        <div className="absolute inset-0 opacity-[0.08] [background-image:linear-gradient(rgba(255,255,255,.5)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,.5)_1px,transparent_1px)] [background-size:48px_48px]" />
        <div className="relative mx-auto grid min-h-[620px] max-w-[1440px] items-center px-5 py-16 sm:px-8 lg:grid-cols-[1.18fr_.82fr] lg:px-12">
          <div className="max-w-3xl">
            <div className="mb-8 flex items-center gap-3">
              <span className="h-px w-10 bg-gold" />
              <span className="text-xs font-bold uppercase tracking-[0.22em] text-white/70">{election?.title ?? "Departmental Election"}</span>
            </div>
            <h1 className="display-title max-w-4xl font-semibold">
              Your Vote.<br />
              <span className="text-gold">Your Voice.</span><br />
              Your Future.
            </h1>
            <p className="mt-8 max-w-xl text-lg leading-8 text-white/68">
              Take part in choosing the student representatives who will lead the Cyber Security Department forward.
            </p>
            <div className="mt-10 flex flex-col gap-3 sm:flex-row">
              <Link href="/login" className="action-primary inline-flex h-13 items-center justify-center gap-3 px-6 text-sm font-bold">
                Sign in to vote <ArrowRight className="size-4" />
              </Link>
              <Link href="#how-to-vote" className="inline-flex h-13 items-center justify-center gap-3 border border-white/20 px-6 text-sm font-bold text-white transition hover:bg-white/8">
                How to vote
              </Link>
            </div>
          </div>

          <div className="mt-14 hidden justify-end lg:flex">
            <div className="relative w-[410px] border border-white/12 bg-white/[0.035] p-5">
              <div className="absolute -left-5 -top-5 size-10 border-l border-t border-gold" />
              <div className="border border-white/10 bg-navy p-7">
                <div className="flex items-center justify-between border-b border-white/10 pb-5">
                  <span className="text-xs font-bold uppercase tracking-[0.18em] text-white/50">Official ballot</span>
                  <LockKeyhole className="size-5 text-gold" />
                </div>
                <div className="py-7">
                  <span className="text-xs text-white/45">Election status</span>
                  <div className="mt-2 flex items-center gap-2 text-xl font-semibold">
                    <span className="size-2 rounded-full bg-gold" />
                    {election?.status.replaceAll("_", " ") ?? "Not configured"}
                  </div>
                </div>
                <div className="space-y-3">
                  {positions.map((position, index) => (
                    <div key={position.id} className="flex items-center gap-4 border-t border-white/10 py-4">
                      <span className="font-mono text-xs text-white/35">0{index + 1}</span>
                      <span className="text-sm font-medium">{position.title}</span>
                      <ChevronRight className="ml-auto size-4 text-white/30" />
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section id="election" className="border-b border-navy/10 bg-white">
        <div className="mx-auto grid max-w-[1440px] md:grid-cols-[1fr_auto]">
          <div className="grid border-b border-navy/10 md:grid-cols-3 md:border-b-0 md:border-r md:border-navy/10">
            <div className="border-b border-navy/10 p-6 md:border-b-0 md:border-r md:border-navy/10 sm:p-8">
              <CalendarDays className="mb-5 size-5 text-cobalt" />
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-navy/45">Voting opens</p>
              <p className="mt-2 font-semibold text-navy">{election ? formatDate(election.starts_at) : "Not configured"}</p>
            </div>
            <div className="border-b border-navy/10 p-6 md:border-b-0 md:border-r md:border-navy/10 sm:p-8">
              <CalendarDays className="mb-5 size-5 text-cobalt" />
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-navy/45">Voting closes</p>
              <p className="mt-2 font-semibold text-navy">{election ? formatDate(election.ends_at) : "Not configured"}</p>
            </div>
            <div className="p-6 sm:p-8">
              <UserRoundCheck className="mb-5 size-5 text-cobalt" />
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-navy/45">Election status</p>
              <p className="mt-2 font-semibold text-navy">{election?.status.replaceAll("_", " ") ?? "Not configured"}</p>
            </div>
          </div>
          <div className="flex min-h-36 items-center justify-center bg-navy px-3 text-white">
            {election ? <Countdown target={election.ends_at} /> : <p className="text-sm text-white/60">Election schedule pending</p>}
          </div>
        </div>
      </section>

      <section id="candidates" className="paper-grid py-20 sm:py-28">
        <div className="mx-auto max-w-[1440px] px-5 sm:px-8 lg:px-12">
          <div className="flex flex-col justify-between gap-5 border-b border-navy/12 pb-7 sm:flex-row sm:items-end">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-cobalt">Election slate</p>
              <h2 className="mt-3 text-4xl font-semibold tracking-tight text-navy sm:text-5xl">Meet the candidates</h2>
            </div>
            <Link href="/login" className="inline-flex items-center gap-2 text-sm font-bold text-navy">
              View full candidate list <ArrowRight className="size-4" />
            </Link>
          </div>
          <div className="mt-10 grid gap-5 md:grid-cols-2">
            {(positions[0]?.candidates ?? []).map((candidate) => (
              <article key={candidate.id} className="grid grid-cols-[130px_1fr] border border-navy/10 bg-white sm:grid-cols-[180px_1fr]">
                <div className="grid min-h-64 place-items-center bg-navy text-5xl font-semibold text-white/90">
                  {candidate.full_name.split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase()}
                </div>
                <div className="flex flex-col p-6 sm:p-8">
                  <p className="text-xs font-bold uppercase tracking-[0.16em] text-cobalt">{positions[0]?.title}</p>
                  <h3 className="mt-3 text-2xl font-semibold text-navy">{candidate.full_name}</h3>
                  <p className="mt-4 text-sm leading-6 text-navy/60">{candidate.biography ?? "Candidate profile information has not been published."}</p>
                  <Link href="/login" className="mt-auto pt-6 text-sm font-bold text-navy">View profile <ChevronRight className="inline size-4" /></Link>
                </div>
              </article>
            ))}
          </div>
          <div className="mt-5 border-l-2 border-navy/15 bg-ivory px-6 py-4 text-sm text-navy/65">
            {overview.state === "ready"
              ? "Live results are hidden until an administrator closes the election and publishes them."
              : overview.state === "none"
                ? "There is currently no open election. Check back here for upcoming election schedules."
                : overview.state === "unconfigured"
                  ? "Election information is unavailable until Supabase is configured."
                  : "Election information is temporarily unavailable."}
          </div>
        </div>
      </section>

      <section id="how-to-vote" className="bg-white py-20 sm:py-28">
        <div className="mx-auto max-w-[1440px] px-5 sm:px-8 lg:px-12">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-cobalt">Voting guide</p>
          <h2 className="mt-3 max-w-2xl text-4xl font-semibold tracking-tight text-navy sm:text-5xl">A clear process, from sign-in to confirmation.</h2>
          <div className="mt-12 grid gap-px bg-navy/10 sm:grid-cols-2 lg:grid-cols-4">
            {[
              ["01", "Sign in", "Use your matriculation number and administrator-issued password."],
              ["02", "Choose", "Review candidates and save one selection per position."],
              ["03", "Review", "Check every choice and return to change it if needed."],
              ["04", "Submit", "Confirm your complete ballot. Saved choices are not official votes."],
            ].map(([number, title, text]) => (
              <article key={number} className="min-h-52 bg-white p-7">
                <span className="font-mono text-xs text-cobalt">{number}</span>
                <h3 className="mt-12 text-xl font-semibold text-navy">{title}</h3>
                <p className="mt-3 text-sm leading-6 text-navy/60">{text}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <footer className="bg-navy text-white">
        <div className="mx-auto flex max-w-[1440px] flex-col gap-8 px-5 py-10 sm:px-8 md:flex-row md:items-center md:justify-between lg:px-12">
          <DepartmentBrand inverse />
          <div className="flex items-center gap-6">
            <p className="text-xs text-white/45">Official departmental election platform</p>
            <Link href="/admin-login" className="text-xs text-white/45 hover:text-white">Administrator sign in</Link>
          </div>
        </div>
      </footer>
    </main>
  );
}
