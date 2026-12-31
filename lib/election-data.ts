import { createClient } from "@/lib/supabase/server";

export type PublicCandidate = {
  id: string;
  full_name: string;
  portrait_url: string | null;
  level: string | null;
  biography: string | null;
  manifesto: string | null;
};

export type PublicPosition = {
  id: string;
  title: string;
  description?: string | null;
  sort_order: number;
  max_selections?: number;
  candidates: PublicCandidate[];
};

export type ElectionSummary = {
  id: string;
  title: string;
  description?: string | null;
  status: string;
  starts_at: string;
  ends_at: string;
  results_visible: boolean;
};

export type ElectionOverview =
  | { state: "unconfigured" }
  | { state: "unavailable" }
  | { state: "none" }
  | {
      state: "ready";
      election: ElectionSummary;
      upcomingElections: ElectionSummary[];
      positions: PublicPosition[];
    };

const ELECTION_STATUS_PRIORITY: Record<string, number> = {
  open: 0,
  paused: 1,
  upcoming: 2,
  closed: 3,
  results_published: 4,
};

export async function getElectionOverview(): Promise<ElectionOverview> {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    return { state: "unconfigured" };
  }

  const supabase = await createClient();
  const { data: elections, error: electionError } = await supabase
    .from("elections")
    .select("id, title, description, status, starts_at, ends_at, results_visible, created_at")
    .eq("is_visible", true)
    .not("status", "in", "(draft,archived)")
    .order("created_at", { ascending: false })
    .limit(20);

  if (electionError) {
    console.error("Public election query failed.", electionError.message);
    return { state: "unavailable" };
  }
  if (!elections || elections.length === 0) return { state: "none" };

  const sorted = [...elections].sort((a, b) => {
    const rankA = ELECTION_STATUS_PRIORITY[a.status] ?? 99;
    const rankB = ELECTION_STATUS_PRIORITY[b.status] ?? 99;
    if (rankA !== rankB) return rankA - rankB;
    return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
  });

  const election = sorted[0];
  const upcomingElections = elections
    .filter((item) => item.status === "upcoming" && item.id !== election.id)
    .sort((a, b) => new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime())
    .map(({ id, title, description, status, starts_at, ends_at, results_visible }) => ({
      id,
      title,
      description,
      status,
      starts_at,
      ends_at,
      results_visible,
    }));

  const { data: positions, error: positionsError } = await supabase
    .from("positions")
    .select("id, title, description, sort_order, max_selections")
    .eq("election_id", election.id)
    .eq("active", true)
    .order("sort_order");

  if (positionsError) {
    console.error("Public position query failed.", positionsError.message);
    return { state: "unavailable" };
  }

  const { data: candidates, error: candidatesError } = await supabase
    .from("candidates")
    .select("id, position_id, full_name, portrait_url, level, biography, manifesto")
    .eq("election_id", election.id)
    .eq("active", true)
    .eq("disqualified", false)
    .order("full_name");

  if (candidatesError) {
    console.error("Public candidate query failed.", candidatesError.message);
    return { state: "unavailable" };
  }

  return {
    state: "ready",
    election: {
      id: election.id,
      title: election.title,
      description: election.description,
      status: election.status,
      starts_at: election.starts_at,
      ends_at: election.ends_at,
      results_visible: election.results_visible,
    },
    upcomingElections,
    positions: (positions ?? []).map((position) => ({
      ...position,
      max_selections: position.max_selections ?? 1,
      candidates: (candidates ?? []).filter((candidate) => candidate.position_id === position.id),
    })),
  };
}

export type PublishedResult = {
  position_id: string;
  position_title: string;
  candidate_id: string;
  candidate_name: string;
  portrait_url: string | null;
  vote_count: number;
  total_position_votes: number;
  vote_percentage: number;
};

export async function getVisibleElectionResults() {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    return { state: "unconfigured" as const };
  }

  const supabase = await createClient();
  const { data: election, error: electionError } = await supabase
    .from("elections")
    .select("id, title")
    .eq("status", "results_published")
    .eq("results_visible", true)
    .eq("is_visible", true)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (electionError) {
    console.error("Published election lookup failed.", electionError.message);
    return { state: "unavailable" as const };
  }
  if (!election) return { state: "hidden" as const };

  const { data: results, error: resultsError } = await supabase.rpc(
    "get_published_results",
    { p_election_id: election.id },
  );
  if (resultsError) {
    console.error("Published results query failed.", resultsError.message);
    return { state: "unavailable" as const };
  }

  return { state: "ready" as const, election, results: (results ?? []) as PublishedResult[] };
}
