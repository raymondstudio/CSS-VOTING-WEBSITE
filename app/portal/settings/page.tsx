import { student } from "@/lib/fixtures";

export default function SettingsPage() {
  return (
    <main className="px-5 py-8 sm:px-8 lg:px-10">
      <p className="text-xs font-bold uppercase tracking-[0.16em] text-cobalt">Account</p>
      <h1 className="mt-2 text-3xl font-semibold text-navy">Profile and eligibility</h1>
      <section className="mt-8 max-w-3xl border border-navy/10 bg-white">
        {[
          ["Full name", student.name],
          ["Matriculation number", student.matriculation],
          ["Institutional email", student.email],
          ["Account status", student.status],
          ["Voting eligibility", student.eligibility],
        ].map(([label, value]) => (
          <div key={label} className="grid border-b border-navy/10 px-6 py-5 last:border-b-0 sm:grid-cols-[220px_1fr]">
            <span className="text-sm text-navy/45">{label}</span>
            <span className="mt-1 text-sm font-semibold text-navy sm:mt-0">{value}</span>
          </div>
        ))}
      </section>
      <p className="mt-4 max-w-3xl text-sm leading-6 text-navy/45">Verified identity fields are managed by departmental administrators and cannot be edited here.</p>
    </main>
  );
}
