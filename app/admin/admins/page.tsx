import { AdminRoles } from "@/components/admin-roles";
import { requireSuperAdmin } from "@/lib/auth";

export default async function AdminsPage() {
  const { supabase, user } = await requireSuperAdmin();
  const { data: accounts, error } = await supabase.rpc("list_admin_accounts");
  if (error) throw new Error(`Unable to load administrator accounts: ${error.message}`);

  return (
    <main className="px-5 py-8 sm:px-8 lg:px-10">
      <p className="text-xs font-bold uppercase tracking-[0.16em] text-cobalt">Main Administration</p>
      <h1 className="mt-2 text-3xl font-semibold text-navy">Administrator roles & permissions</h1>
      <p className="mt-3 max-w-3xl text-sm leading-6 text-navy/55">
        Manage Main Administrators and Regular Administrators. All privilege checks are enforced server-side and recorded in the immutable audit log.
      </p>
      <AdminRoles accounts={accounts ?? []} currentUserId={user.id} />
    </main>
  );
}
