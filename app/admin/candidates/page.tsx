import { AdminCandidates } from "@/components/admin-candidates";
import { requireAdminPermission } from "@/lib/auth";

export default async function CandidatesPage() {
  const { supabase } = await requireAdminPermission("manage_candidates");
  const [electionsResult, positionsResult, candidatesResult] = await Promise.all([
    supabase.from("elections").select("id, title, status").order("created_at", { ascending: false }),
    supabase.from("positions").select("id, election_id, title, active").order("sort_order"),
    supabase.from("candidates").select("id, election_id, position_id, full_name, portrait_url, level, biography, manifesto, active, disqualified").order("full_name"),
  ]);
  if (electionsResult.error) throw new Error(`Unable to load elections: ${electionsResult.error.message}`);
  if (positionsResult.error) throw new Error(`Unable to load positions: ${positionsResult.error.message}`);
  if (candidatesResult.error) throw new Error(`Unable to load candidates: ${candidatesResult.error.message}`);

  return (
    <main className="px-5 py-8 sm:px-8 lg:px-10">
      <p className="text-xs font-bold uppercase tracking-[0.16em] text-cobalt">Administration</p>
      <h1 className="mt-2 text-3xl font-semibold text-navy">Candidate management</h1>
      <p className="mt-3 max-w-3xl text-sm leading-6 text-navy/55">
        Changes are audited. Candidate identity and ballot assignments are frozen after voting opens; disqualification remains available to administrators during open or paused voting.
      </p>
      <AdminCandidates
        elections={electionsResult.data ?? []}
        positions={positionsResult.data ?? []}
        candidates={candidatesResult.data ?? []}
      />
    </main>
  );
}
