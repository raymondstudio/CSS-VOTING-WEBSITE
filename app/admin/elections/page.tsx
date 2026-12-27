import { AdminElections } from "@/components/admin-elections";
import { requireAdminPermission } from "@/lib/auth";

export default async function ElectionsPage() {
  const { supabase } = await requireAdminPermission("manage_elections");
  const [{ data: elections, error: electionsError }, { data: positions, error: positionsError }] = await Promise.all([
    supabase
      .from("elections")
      .select("id, title, description, status, starts_at, ends_at, resume_at, results_visible, is_visible")
      .order("created_at", { ascending: false }),
    supabase
      .from("positions")
      .select("id, election_id, title, description, sort_order, max_selections, active")
      .order("sort_order"),
  ]);
  if (electionsError) throw new Error(`Unable to load elections: ${electionsError.message}`);
  if (positionsError) throw new Error(`Unable to load positions: ${positionsError.message}`);

  return (
    <main className="px-5 py-8 sm:px-8 lg:px-10">
      <p className="text-xs font-bold uppercase tracking-[0.16em] text-cobalt">Election administration</p>
      <h1 className="mt-2 text-3xl font-semibold text-navy">Elections and positions</h1>
      <p className="mt-3 max-w-3xl text-sm leading-6 text-navy/55">
        Create elections as Drafts or publish them as Upcoming. Configure custom positions, descriptions, ordering, and selection limits. All state changes are audited and enforced server-side.
      </p>
      <AdminElections elections={elections ?? []} positions={positions ?? []} />
    </main>
  );
}
