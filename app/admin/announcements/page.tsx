import { AdminAnnouncements } from "@/components/admin-announcements";
import { requireAdminPermission } from "@/lib/auth";

export default async function AnnouncementsPage() {
  const { supabase } = await requireAdminPermission("manage_announcements");
  const [electionsResult, announcementsResult] = await Promise.all([
    supabase.from("elections").select("id, title").order("created_at", { ascending: false }),
    supabase.from("announcements").select("id, election_id, title, message, type, published_at, expires_at, visible").order("created_at", { ascending: false }),
  ]);
  if (electionsResult.error) throw new Error(`Unable to load elections: ${electionsResult.error.message}`);
  if (announcementsResult.error) throw new Error(`Unable to load announcements: ${announcementsResult.error.message}`);

  return (
    <main className="px-5 py-8 sm:px-8 lg:px-10">
      <p className="text-xs font-bold uppercase tracking-[0.16em] text-cobalt">Administration</p>
      <h1 className="mt-2 text-3xl font-semibold text-navy">Election announcements</h1>
      <p className="mt-3 max-w-3xl text-sm leading-6 text-navy/55">All changes are audited; publication and expiry timestamps are enforced by public row-level security.</p>
      <AdminAnnouncements elections={electionsResult.data ?? []} announcements={announcementsResult.data ?? []} />
    </main>
  );
}
