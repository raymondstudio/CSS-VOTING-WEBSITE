import Link from "next/link";
import { ArrowRight, CircleAlert, Clock3, Users, Vote } from "lucide-react";
import { requireAdmin } from "@/lib/auth";

export default async function AdminPage() {
  const { supabase } = await requireAdmin();
  const { data: election, error: electionError } = await supabase
    .from("elections")
    .select("id, title, status")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (electionError) throw new Error(`Unable to load election overview: ${electionError.message}`);

  let stats: {
    election_status: string;
    eligible_voters: number;
    finalized_ballots: number;
    draft_ballots: number;
    turnout_percentage: number;
  } | null = null;
  if (election) {
    const { data, error } = await supabase.rpc("get_admin_election_stats", {
      p_election_id: election.id,
    });
    if (error) throw new Error(`Unable to load election statistics: ${error.message}`);
    stats = data?.[0] ?? null;
  }

  const { data: auditLogs, error: auditError } = await supabase
    .from("audit_logs")
    .select("id, action, created_at")
    .order("created_at", { ascending: false })
    .limit(8);
  if (auditError) throw new Error(`Unable to load administrator audit history: ${auditError.message}`);

  const metrics = [
    ["Election status", stats?.election_status.replaceAll("_", " ") ?? "No election", Clock3],
    ["Eligible students", stats?.eligible_voters.toLocaleString() ?? "—", Users],
    ["Finalized ballots", stats?.finalized_ballots.toLocaleString() ?? "—", Vote],
    ["Draft ballots", stats?.draft_ballots.toLocaleString() ?? "—", CircleAlert],
    ["Turnout", stats ? `${stats.turnout_percentage}%` : "—", CircleAlert],
  ] as const;

  return (
    <main className="px-5 py-8 sm:px-8 lg:px-10">
      <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-cobalt">Administration overview</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-navy">Election monitoring</h1>
          {election && <p className="mt-2 text-sm text-navy/50">{election.title}</p>}
        </div>
        <Link href="/admin/elections" className="inline-flex h-12 items-center gap-2 bg-cobalt px-5 text-sm font-bold text-white">
          Manage election <ArrowRight className="size-4" />
        </Link>
      </div>

      <div className="mt-8 grid gap-px border border-navy/10 bg-navy/10 sm:grid-cols-2 xl:grid-cols-5">
        {metrics.map(([label, value, Icon]) => (
          <section key={label} className="bg-white p-6">
            <Icon className="size-5 text-cobalt" />
            <p className="mt-7 text-xs font-bold uppercase tracking-[0.14em] text-navy/45">{label}</p>
            <p className="mt-2 text-2xl font-semibold capitalize text-navy">{value}</p>
          </section>
        ))}
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-[1.4fr_.6fr]">
        <section className="border border-navy/10 bg-white p-6">
          <h2 className="font-semibold text-navy">Administration modules</h2>
          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            {[
              ["/admin/elections", "Election schedule and state"],
              ["/admin/candidates", "Candidates and positions"],
              ["/admin/students", "Roster and eligibility"],
              ["/admin/announcements", "Public notices"],
            ].map(([href, label]) => (
              <Link key={href} href={href} className="flex h-12 items-center justify-between border border-navy/10 px-4 text-sm font-semibold text-navy hover:border-cobalt">
                {label} <ArrowRight className="size-4 text-navy/35" />
              </Link>
            ))}
          </div>
          <p className="mt-5 text-xs leading-5 text-navy/45">Administrative changes require a verified admin role and are recorded in the database audit log.</p>
        </section>
        <section className="border border-navy/10 bg-white p-6">
          <h2 className="font-semibold text-navy">Recent audit events</h2>
          {auditLogs?.length ? (
            <div className="mt-4 divide-y divide-navy/8">
              {auditLogs.map((entry) => (
                <div key={entry.id} className="py-3 first:pt-0">
                  <p className="text-sm font-semibold text-navy">{entry.action.replaceAll(".", " ")}</p>
                  <p className="mt-1 text-xs text-navy/45">{new Date(entry.created_at).toLocaleString()}</p>
                </div>
              ))}
            </div>
          ) : (
            <p className="mt-4 text-sm text-navy/55">No administrator actions have been recorded.</p>
          )}
        </section>
      </div>
    </main>
  );
}
