import { AdminResults } from "@/components/admin-results";
import { requireAdminPermission } from "@/lib/auth";

export default async function AdminResultsPage({
  searchParams,
}: {
  searchParams: Promise<{ election?: string }>;
}) {
  const { supabase, adminProfile } = await requireAdminPermission("view_results");
  const params = await searchParams;
  const isSuperAdmin = adminProfile.isSuperAdmin;

  const { data: elections, error: electionsError } = await supabase
    .from("elections")
    .select("id, title, status, results_visible")
    .order("created_at", { ascending: false });
  if (electionsError) throw new Error(`Unable to load elections: ${electionsError.message}`);

  const electionList = elections ?? [];
  const selectedElectionId =
    electionList.find((e) => e.id === params.election)?.id ?? electionList[0]?.id ?? "";

  let results: {
    position_id: string;
    position_title: string;
    candidate_id: string;
    candidate_name: string;
    raw_vote_count: number;
    approved_correction_delta: number;
    pending_correction_delta: number;
    corrected_vote_count: number;
    total_position_corrected_votes: number;
    vote_percentage: number;
  }[] = [];
  let corrections: {
    id: string;
    position_id: string;
    position_title: string;
    candidate_id: string;
    candidate_name: string;
    adjustment_delta: number;
    category: string;
    explanation: string;
    status: string;
    requested_by: string;
    reviewed_by: string | null;
    requested_at: string;
    reviewed_at: string | null;
    review_note: string | null;
  }[] = [];

  if (selectedElectionId) {
    if (isSuperAdmin) {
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
        throw new Error(`Unable to load result adjustments: ${corrRes.error.message}`);
      }
      results = resultsRes.data ?? [];
      corrections = corrRes.data ?? [];
    } else {
      const summaryRes = await supabase.rpc("get_admin_results_summary", {
        p_election_id: selectedElectionId,
      });
      if (summaryRes.error) {
        throw new Error(`Unable to load election results: ${summaryRes.error.message}`);
      }
      results = (summaryRes.data ?? []).map(
        (row: {
          position_id: string;
          position_title: string;
          candidate_id: string;
          candidate_name: string;
          vote_count: number;
          total_position_votes: number;
          vote_percentage: number;
        }) => ({
          position_id: row.position_id,
          position_title: row.position_title,
          candidate_id: row.candidate_id,
          candidate_name: row.candidate_name,
          raw_vote_count: 0,
          approved_correction_delta: 0,
          pending_correction_delta: 0,
          corrected_vote_count: row.vote_count,
          total_position_corrected_votes: row.total_position_votes,
          vote_percentage: row.vote_percentage,
        }),
      );
    }
  }

  return (
    <main className="px-5 py-8 sm:px-8 lg:px-10">
      <p className="text-xs font-bold uppercase tracking-[0.16em] text-cobalt">
        {isSuperAdmin ? "Results & adjustments" : "Election results"}
      </p>
      <h1 className="mt-2 text-3xl font-semibold text-navy">
        {isSuperAdmin ? "Election results & adjustments" : "Election results"}
      </h1>
      <p className="mt-3 max-w-3xl text-sm leading-6 text-navy/55">
        {isSuperAdmin
          ? "Original anonymous ballot counts are preserved separately from presentation adjustments. Review, preview, and apply adjustments below."
          : "View live vote totals and candidate shares for the selected election."}
      </p>
      <AdminResults
        elections={electionList}
        selectedElectionId={selectedElectionId}
        results={results}
        corrections={corrections}
        isSuperAdmin={isSuperAdmin}
      />
    </main>
  );
}
