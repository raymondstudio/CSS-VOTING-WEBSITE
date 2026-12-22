import { AdminStudents } from "@/components/admin-students";
import { requireAdmin } from "@/lib/auth";

export default async function StudentsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const { supabase } = await requireAdmin();
  const params = await searchParams;
  const query = (params.q ?? "").trim().slice(0, 64);
  let request = supabase
    .from("authorized_students")
    .select("id, full_name, matriculation_number, eligible, account_status, auth_user_id, password_setup_required, email_setup_required", { count: "exact" })
    .order("matriculation_number")
    .limit(100);
  if (query) request = request.ilike("matriculation_number", `%${query}%`);

  const { data: students, count, error } = await request;
  if (error) throw new Error(`Unable to load authorized student records: ${error.message}`);

  return (
    <main className="px-5 py-8 sm:px-8 lg:px-10">
      <p className="text-xs font-bold uppercase tracking-[0.16em] text-cobalt">Administration</p>
      <h1 className="mt-2 text-3xl font-semibold text-navy">Authorized students</h1>
      <p className="mt-3 max-w-3xl text-sm leading-6 text-navy/55">
        Student identity is limited to the approved roster fields: full name and matriculation number. Student IDs are entered only when provisioning an account and are not imported or stored as roster data.
      </p>
      <AdminStudents students={students ?? []} total={count ?? 0} query={query} />
    </main>
  );
}
