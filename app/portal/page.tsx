import Link from "next/link";
import { ArrowRight, CircleAlert, Clock3, Vote } from "lucide-react";
import { Countdown } from "@/components/countdown";
import { election, student } from "@/lib/fixtures";

export default function PortalPage() {
  return (
    <main className="px-5 py-8 sm:px-8 lg:px-10">
      <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-cobalt">Student overview</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-navy">Welcome, {student.name}</h1>
        </div>
        <Link href="/portal/ballot" className="inline-flex h-12 items-center gap-3 bg-cobalt px-5 text-sm font-bold text-white">
          Continue voting <ArrowRight className="size-4" />
        </Link>
      </div>

      <div className="mt-8 grid gap-5 xl:grid-cols-[1.4fr_.6fr]">
        <section className="border border-navy/10 bg-navy p-6 text-white sm:p-8">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-white/45">Election status</p>
          <div className="mt-5 flex items-start justify-between gap-5">
            <div>
              <h2 className="text-2xl font-semibold">{election.title}</h2>
              <p className="mt-2 text-sm text-white/55">Voting opens 28 December 2026 at 9:00 AM</p>
            </div>
            <span className="shrink-0 border border-brass/40 px-3 py-2 text-xs font-bold text-brass">{election.status}</span>
          </div>
          <div className="mt-8 border-t border-white/10 pt-7">
            <Countdown target={election.endsAt} />
          </div>
        </section>

        <section className="border border-navy/10 bg-white p-6">
          <div className="flex items-center justify-between">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-navy/45">Ballot progress</p>
            <Vote className="size-5 text-cobalt" />
          </div>
          <div className="mt-7 flex items-end gap-2">
            <span className="text-5xl font-semibold tracking-tight text-navy">0</span>
            <span className="mb-1 text-sm text-navy/45">of 2 positions</span>
          </div>
          <div className="mt-5 h-1.5 bg-navy/8">
            <div className="h-full w-0 bg-cobalt" />
          </div>
          <p className="mt-5 text-sm leading-6 text-navy/55">You have not saved a candidate selection yet.</p>
        </section>
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-3">
        <section className="border border-navy/10 bg-white p-6">
          <div className="flex items-center gap-3">
            <CircleAlert className="size-5 text-brass" />
            <h2 className="font-semibold text-navy">Election notice</h2>
          </div>
          <p className="mt-4 text-sm leading-6 text-navy/55">No active notices. Election information will appear here if conditions change.</p>
        </section>
        <section className="border border-navy/10 bg-white p-6">
          <div className="flex items-center gap-3">
            <Clock3 className="size-5 text-cobalt" />
            <h2 className="font-semibold text-navy">Submission status</h2>
          </div>
          <p className="mt-4 text-sm text-navy/55">Your final ballot has not been submitted.</p>
        </section>
        <section className="border border-navy/10 bg-white p-6">
          <h2 className="font-semibold text-navy">Voting eligibility</h2>
          <p className="mt-4 text-sm text-navy/55"><span className="mr-2 inline-block size-2 rounded-full bg-[#4f9a72]" />Eligible student</p>
          <Link href="/portal/settings" className="mt-5 inline-flex text-sm font-bold text-cobalt">Account details <ArrowRight className="ml-1 size-4" /></Link>
        </section>
      </div>
    </main>
  );
}
