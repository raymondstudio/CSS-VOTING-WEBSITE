export default function ElectionsPage() {
  return (
    <main className="px-5 py-8 sm:px-8 lg:px-10">
      <p className="text-xs font-bold uppercase tracking-[0.16em] text-cobalt">Election management</p>
      <h1 className="mt-2 text-3xl font-semibold text-navy">Elections and positions</h1>
      <section className="mt-8 max-w-5xl border border-navy/10 bg-white p-6">
        <div className="flex flex-col justify-between gap-5 border-b border-navy/10 pb-6 sm:flex-row sm:items-start">
          <div>
            <p className="text-xs text-navy/45">2026 Departmental Executive Elections</p>
            <h2 className="mt-2 text-xl font-semibold text-navy">Election configuration</h2>
          </div>
          <span className="border border-brass/40 px-3 py-2 text-xs font-bold text-[#8a6738]">Upcoming</span>
        </div>
        <div className="grid gap-5 py-6 sm:grid-cols-2">
          {[
            ["Voting opens", "28 December 2026, 9:00 AM"],
            ["Voting closes", "4 January 2027, 6:00 PM"],
            ["Resume date", "Not configured"],
            ["Results visibility", "Hidden"],
          ].map(([label, value]) => (
            <div key={label}>
              <p className="text-xs font-bold uppercase tracking-[0.14em] text-navy/45">{label}</p>
              <p className="mt-2 text-sm font-semibold text-navy">{value}</p>
            </div>
          ))}
        </div>
        <p className="border-t border-navy/10 pt-5 text-sm leading-6 text-navy/45">Database-backed editing and state transitions are pending Supabase migration and server-action implementation.</p>
      </section>
    </main>
  );
}
