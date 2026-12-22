import Link from "next/link";
import { ArrowLeft, LockKeyhole } from "lucide-react";
import { DepartmentBrand } from "@/components/brand";

export default function ResultsPage() {
  return (
    <main className="min-h-screen bg-ivory">
      <header className="bg-navy">
        <div className="mx-auto flex h-20 max-w-[1440px] items-center justify-between px-5 sm:px-8 lg:px-12">
          <DepartmentBrand inverse />
          <Link href="/" className="inline-flex items-center gap-2 text-sm font-semibold text-white/65 hover:text-white">
            <ArrowLeft className="size-4" /> Home
          </Link>
        </div>
      </header>
      <section className="mx-auto max-w-[1440px] px-5 py-16 sm:px-8 lg:px-12 lg:py-24">
        <p className="text-xs font-bold uppercase tracking-[0.16em] text-cobalt">Election results</p>
        <h1 className="mt-3 text-4xl font-semibold tracking-tight text-navy sm:text-5xl">Official result centre</h1>
        <div className="mt-10 grid min-h-72 place-items-center border border-navy/10 bg-white p-8 text-center">
          <div className="max-w-md">
            <div className="mx-auto grid size-12 place-items-center border border-navy/10 text-cobalt">
              <LockKeyhole className="size-5" />
            </div>
            <h2 className="mt-5 text-xl font-semibold text-navy">Results are not published</h2>
            <p className="mt-3 text-sm leading-6 text-navy/55">
              Totals are not available until the election administrator publishes them. This screen is driven by configured database visibility, not development fixture counts.
            </p>
          </div>
        </div>
      </section>
    </main>
  );
}