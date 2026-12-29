import { Suspense } from "react";
import Link from "next/link";
import {
  BarChart3,
  Bell,
  ChevronLeft,
  ClipboardCheck,
  Gavel,
  LogOut,
  Megaphone,
  ScrollText,
  Shield,
  Users,
  Vote,
} from "lucide-react";
import { DepartmentBrand } from "@/components/brand";
import { canPerformAdminAction } from "@/lib/admin-permissions";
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
  const { adminProfile } = await requireAdmin();

  const navItems = [
    { href: "/admin", label: "Overview", Icon: BarChart3, visible: true },
    { href: "/admin/elections", label: "Elections", Icon: Gavel, visible: canPerformAdminAction(adminProfile, "manage_elections") },
    { href: "/admin/candidates", label: "Candidates", Icon: Vote, visible: canPerformAdminAction(adminProfile, "manage_candidates") },
    { href: "/admin/students", label: "Students", Icon: Users, visible: canPerformAdminAction(adminProfile, "manage_students") },
    { href: "/admin/announcements", label: "Announcements", Icon: Megaphone, visible: canPerformAdminAction(adminProfile, "manage_announcements") },
    {
      href: "/admin/results",
      label: adminProfile.isSuperAdmin ? "Results & Adjustments" : "Results",
      Icon: ClipboardCheck,
      visible: canPerformAdminAction(adminProfile, "view_results"),
    },
    { href: "/admin/audit", label: "Audit Trail", Icon: ScrollText, visible: canPerformAdminAction(adminProfile, "view_audit_logs") },
    { href: "/admin/admins", label: "Admin Roles", Icon: Shield, visible: adminProfile.isSuperAdmin },
  ].filter((item) => item.visible);

  return (
    <div className="min-h-screen bg-[#f0eee7] md:grid md:grid-cols-[250px_1fr]">
      <aside className="bg-navy px-5 py-5 text-white md:min-h-screen">
        <DepartmentBrand inverse />
        <nav className="mt-10 space-y-1" aria-label="Administration navigation">
          {navItems.map(({ href, label, Icon }) => (
            <Link key={href} href={href} className="flex h-11 items-center gap-3 px-3 text-sm text-white/65 transition hover:bg-gold/10 hover:text-gold">
              <Icon className="size-4" /> {label}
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
          <div className="flex items-center gap-3">
            <p className="text-sm font-semibold text-navy">Election administration</p>
            {adminProfile.isSuperAdmin ? (
              <span className="bg-gold-soft px-2.5 py-1 text-xs font-bold text-navy">
                Main Admin
              </span>
            ) : null}
          </div>
          <Bell className="size-4 text-navy/45" />
        </header>
        {children}
      </div>
    </div>
  );
}
