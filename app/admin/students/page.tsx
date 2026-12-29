import { AdminStudents } from "@/components/admin-students";
import { requireAdminPermission } from "@/lib/auth";

const PAGE_SIZE = 50;

export default async function StudentsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; page?: string }>;
}) {
  const { supabase } = await requireAdminPermission("manage_students");
  const params = await searchParams;
  const query = (params.q ?? "").trim().slice(0, 64);
  const currentPage = Math.max(1, Number.parseInt(params.page ?? "1", 10) || 1);
  const from = (currentPage - 1) * PAGE_SIZE;
  const to = from + PAGE_SIZE - 1;

  let request = supabase
    .from("authorized_students")
    .select(
      "id, full_name, matriculation_number, student_id_number, department, level, eligible, account_status, auth_user_id, password_setup_required, email_setup_required",
      { count: "exact" },
    )
    .order("matriculation_number")
    .range(from, to);

  if (query) {
    const safeQuery = query.replaceAll(",", " ").replaceAll("%", "");
    request = request.or(
      `full_name.ilike.%${safeQuery}%,matriculation_number.ilike.%${safeQuery}%,student_id_number.ilike.%${safeQuery}%`,
    );
  }

  const [{ data: students, count, error }, { count: readyToActivateCount }] = await Promise.all([
    request,
    supabase
      .from("authorized_students")
      .select("id", { count: "exact", head: true })
      .is("auth_user_id", null)
      .eq("eligible", true)
      .eq("account_status", "verified")
      .not("student_id_number", "is", null),
  ]);
  if (error) throw new Error(`Unable to load authorized student records: ${error.message}`);

  return (
    <main className="px-5 py-8 sm:px-8 lg:px-10">
      <p className="text-xs font-bold uppercase tracking-[0.16em] text-cobalt">Administration</p>
      <h1 className="mt-2 text-3xl font-semibold text-navy">Student management</h1>
      <p className="mt-3 max-w-3xl text-sm leading-6 text-navy/55">
        Add individual students, edit records, activate accounts individually or in bulk using stored Student IDs, manage eligibility, or bulk-import up to 10,000 CSV records.
      </p>
      <AdminStudents
        students={students ?? []}
        total={count ?? 0}
        readyToActivateCount={readyToActivateCount ?? 0}
        query={query}
        page={currentPage}
        pageSize={PAGE_SIZE}
      />
    </main>
  );
}
