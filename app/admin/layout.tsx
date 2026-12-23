import { Suspense } from "react";
import Link from "next/link";
import { BarChart3, Bell, ChevronLeft, Gavel, LogOut, Megaphone, Users, Vote } from "lucide-react";
import { DepartmentBrand } from "@/components/brand";
import { requireAdmin } from "@/lib/auth";
import { signOutAdmin } from "./actions";

export const instant = false;

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<AdminLoading />}>
      <AuthenticatedAdminLayout>{children}</AuthenticatedAdminLayout>
    </Suspense>
  );
}

function AdminLoading() {
  return (
    <main className="grid min-h-screen place-items-center bg-navy px-5 text-center text-white">
      <div>
        <p className="text-sm font-semibold">FUTMINNA Election Administration</p>
        <p role="status" className="mt-3 text-sm text-white/65">Verifying administrator access…</p>
      </div>
    </main>
  );
}

async function AuthenticatedAdminLayout({ children }: { children: React.ReactNode }) {
  await requireAdmin();

  return (
    <div className="min-h-screen bg-[#f0eee7] md:grid md:grid-cols-[250px_1fr]">
      <aside className="bg-navy px-5 py-5 text-white md:min-h-screen">
        <DepartmentBrand inverse />
        <nav className="mt-10 space-y-1" aria-label="Administration navigation">
          {[
            ["/admin", "Overview", BarChart3],
            ["/admin/elections", "Elections", Gavel],
            ["/admin/candidates", "Candidates", Vote],
            ["/admin/students", "Students", Users],
            ["/admin/announcements", "Announcements", Megaphone],
          ].map(([href, label, Icon]) => (
            <Link key={String(href)} href={String(href)} className="flex h-11 items-center gap-3 px-3 text-sm text-white/60 transition hover:bg-gold/10 hover:text-gold">
              <Icon className="size-4" /> {String(label)}
            </Link>
          ))}
        </nav>
        <Link href="/" className="mt-10 hidden items-center gap-2 px-3 text-xs text-white/45 md:flex">
          <ChevronLeft className="size-4" /> Public site
        </Link>
        <form action={signOutAdmin} className="mt-3">
          <button type="submit" className="flex h-11 items-center gap-2 px-3 text-sm text-white/60 transition hover:text-gold">
            <LogOut className="size-4" /> Sign out
          </button>
        </form>
      </aside>
      <div>
        <header className="flex h-20 items-center justify-between border-b border-navy/10 bg-white px-5 sm:px-8">
          <p className="text-sm font-semibold text-navy">Election administration</p>
          <Bell className="size-4 text-navy/45" />
        </header>
        {children}
      </div>
    </div>
  );
}
