import { requireStudent } from "@/lib/auth";

export default async function SettingsPage() {
  const { student } = await requireStudent();

  return (
    <main className="px-5 py-8 sm:px-8 lg:px-10">
      <p className="text-xs font-bold uppercase tracking-[0.16em] text-cobalt">Account</p>
      <h1 className="mt-2 text-3xl font-semibold text-navy">Profile and eligibility</h1>
      <section className="mt-8 max-w-3xl border border-navy/10 bg-white">
        {[
          ["Full name", student.full_name],
          ["Matriculation number", student.matriculation_number],
          ["Account status", student.account_status],
          ["Voting eligibility", student.eligible ? "Eligible" : "Not eligible"],
        ].map(([label, value]) => (
          <div key={label} className="grid border-b border-navy/10 px-6 py-5 last:border-b-0 sm:grid-cols-[220px_1fr]">
            <span className="text-sm text-navy/45">{label}</span>
            <span className="mt-1 text-sm font-semibold capitalize text-navy sm:mt-0">{value}</span>
          </div>
        ))}
      </section>
      <p className="mt-4 max-w-3xl text-sm leading-6 text-navy/45">Identity and eligibility are managed by election administrators. Contact them to correct your record.</p>
    </main>
  );
}
