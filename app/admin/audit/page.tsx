import { requireAdminPermission } from "@/lib/auth";

export default async function AuditLogsPage() {
  const { supabase } = await requireAdminPermission("view_audit_logs");
  const { data: logs, error } = await supabase
    .from("audit_logs")
    .select("id, admin_id, action, context, created_at")
    .order("created_at", { ascending: false })
    .limit(200);

  if (error) throw new Error(`Unable to load audit logs: ${error.message}`);

  return (
    <main className="px-5 py-8 sm:px-8 lg:px-10">
      <p className="text-xs font-bold uppercase tracking-[0.16em] text-cobalt">Security & oversight</p>
      <h1 className="mt-2 text-3xl font-semibold text-navy">Audit trail</h1>
      <p className="mt-3 max-w-3xl text-sm leading-6 text-navy/55">
        Read-only, append-only record of privileged actions. Audit logs cannot be modified or deleted by any administrator role.
      </p>

      <section className="mt-8 overflow-x-auto border border-navy/10 bg-white">
        <table className="w-full min-w-[780px] text-left text-sm">
          <thead className="bg-ivory text-xs uppercase tracking-wide text-navy/45">
            <tr>
              <th className="px-6 py-3">Timestamp</th>
              <th className="px-4 py-3">Action</th>
              <th className="px-4 py-3">Admin ID</th>
              <th className="px-4 py-3">Details</th>
            </tr>
          </thead>
          <tbody>
            {(logs ?? []).map((entry) => (
              <tr key={entry.id} className="border-t border-navy/8 align-top">
                <td className="px-6 py-3 text-xs text-navy/60 whitespace-nowrap">
                  {new Date(entry.created_at).toLocaleString()}
                </td>
                <td className="px-4 py-3 font-mono text-xs font-semibold text-navy">
                  {entry.action}
                </td>
                <td className="px-4 py-3 font-mono text-xs text-navy/50">
                  {String(entry.admin_id).slice(0, 8)}…
                </td>
                <td className="px-4 py-3 font-mono text-xs text-navy/65">
                  {JSON.stringify(entry.context)}
                </td>
              </tr>
            ))}
            {!logs?.length && (
              <tr>
                <td colSpan={4} className="px-6 py-8 text-center text-sm text-navy/50">
                  No audit events have been recorded yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>
    </main>
  );
}
