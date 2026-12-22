import Link from "next/link";
import { ArrowRight, CircleAlert, Clock3, Users, Vote } from "lucide-react";

export default function AdminPage() {
  return (
    <main className="px-5 py-8 sm:px-8 lg:px-10">
      <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-cobalt">Administration overview</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-navy">Election monitoring</h1>
        </div>
        <Link href="/admin/elections" className="inline-flex h-12 items-center gap-2 bg-cobalt px-5 text-sm font-bold text-white">
          Manage election <ArrowRight className="size-4" />
        </Link>
      </div>

      <div className="mt-8 grid gap-px border border-navy/10 bg-navy/10 sm:grid-cols-2 xl:grid-cols-4">
        {[
          ["Election status", "Upcoming", Clock3],
          ["Eligible students", "—", Users],
          ["Finalized ballots", "—", Vote],
          ["Turnout", "—", CircleAlert],
        ].map(([label, value, Icon]) => (
          <section key={String(label)} className="bg-white p-6">
            <Icon className="size-5 text-cobalt" />
            <p className="mt-7 text-xs font-bold uppercase tracking-[0.14em] text-navy/45">{String(label)}</p>
            <p className="mt-2 text-2xl font-semibold text-navy">{String(value)}</p>
          </section>
        ))}
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-[1.4fr_.6fr]">
        <section className="border border-navy/10 bg-white p-6">
          <h2 className="font-semibold text-navy">Election operations</h2>
          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            {["Open voting", "Pause voting", "Close voting", "Publish results"].map((action) => (
              <button key={action} type="button" className="flex h-12 items-center justify-between border border-navy/10 px-4 text-sm font-semibold text-navy hover:border-cobalt">
                {action} <ArrowRight className="size-4 text-navy/35" />
              </button>
            ))}
          </div>
          <p className="mt-5 text-xs leading-5 text-navy/45">Administrative actions require server authorization and will be recorded in the audit log.</p>
        </section>
        <section className="border border-navy/10 bg-white p-6">
          <h2 className="font-semibold text-navy">Active announcement</h2>
          <p className="mt-5 text-sm text-navy/55">No active announcement.</p>
          <Link href="/admin/announcements" className="mt-5 inline-flex text-sm font-bold text-cobalt">Manage announcements <ArrowRight className="ml-1 size-4" /></Link>
        </section>
      </div>
    </main>
  );
}
