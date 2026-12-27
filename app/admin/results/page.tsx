import { AdminResults } from "@/components/admin-results";
import { requireAdminPermission } from "@/lib/auth";

export default async function AdminResultsPage({
  searchParams,
}: {
  searchParams: Promise<{ election?: string }>;
}) {
  const { supabase, adminProfile } = await requireAdminPermission("view_results");
  const params = await searchParams;

  const { data: elections, error: electionsError } = await supabase
    .from("elections")
    .select("id, title, status, results_visible")
    .order("created_at", { ascending: false });
  if (electionsError) throw new Error(`Unable to load elections: ${electionsError.message}`);

  const electionList = elections ?? [];
  const selectedElectionId =
    electionList.find((e) => e.id === params.election)?.id ?? electionList[0]?.id ?? "";

  let results = [];
  let corrections = [];
  if (selectedElectionId) {
    const [resultsRes, corrRes] = await Promise.all([
      supabase.rpc("get_admin_results_with_corrections", {
        p_election_id: selectedElectionId,
      }),
      supabase.rpc("list_result_corrections", {
        p_election_id: selectedElectionId,
      }),
    ]);
    if (resultsRes.error) {
      throw new Error(`Unable to load election results: ${resultsRes.error.message}`);
    }
    if (corrRes.error) {
      throw new Error(`Unable to load result corrections: ${corrRes.error.message}`);
    }
    results = resultsRes.data ?? [];
    corrections = corrRes.data ?? [];
  }

  return (
    <main className="px-5 py-8 sm:px-8 lg:px-10">
      <p className="text-xs font-bold uppercase tracking-[0.16em] text-cobalt">Results & reconciliation</p>
      <h1 className="mt-2 text-3xl font-semibold text-navy">Election results & approved corrections</h1>
      <p className="mt-3 max-w-3xl text-sm leading-6 text-navy/55">
        Original anonymous ballot counts are preserved separately from approved administrative adjustments. Only Main Administrators may request or approve corrections.
      </p>
      <AdminResults
        elections={electionList}
        selectedElectionId={selectedElectionId}
        results={results}
        corrections={corrections}
        isSuperAdmin={adminProfile.isSuperAdmin}
      />
    </main>
  );
}
