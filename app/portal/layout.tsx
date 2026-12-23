import { Suspense } from "react";
import Link from "next/link";
import { Bell, LayoutDashboard, Settings, Vote, BarChart3, LogOut, Shield, type LucideIcon } from "lucide-react";
import { DepartmentBrand } from "@/components/brand";
import { getCurrentStudent } from "@/lib/auth";
import { redirect } from "next/navigation";
import { signOutStudent } from "./actions";

export const instant = false;

export default function PortalLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<PortalLoading />}>
      <AuthenticatedPortalLayout>{children}</AuthenticatedPortalLayout>
    </Suspense>
  );
}

function PortalLoading() {
  return (
    <main className="grid min-h-screen place-items-center bg-navy px-5 text-center text-white">
      <div>
        <p className="text-sm font-semibold">FUTMINNA Cyber Security Department</p>
        <p role="status" className="mt-3 text-sm text-white/65">Loading your secure student portal…</p>
      </div>
    </main>
  );
}

async function AuthenticatedPortalLayout({ children }: { children: React.ReactNode }) {
  const context = await getCurrentStudent();
  if (!context) redirect("/login");

  const { data: isAdmin, error: adminCheckError } = await context.supabase.rpc("is_admin");
  if (adminCheckError) {
    throw new Error(`Unable to verify administrator access: ${adminCheckError.message}`);
  }

  const navigationItems: { href: string; label: string; Icon: LucideIcon }[] = [
    { href: "/portal", label: "Overview", Icon: LayoutDashboard },
    { href: "/portal/ballot", label: "My ballot", Icon: Vote },
    { href: "/results", label: "Results", Icon: BarChart3 },
    { href: "/portal/settings", label: "Settings", Icon: Settings },
  ];
  if (isAdmin && !context.student.password_setup_required && !context.student.email_setup_required) {
    navigationItems.push({ href: "/admin", label: "Administration", Icon: Shield });
  }

  return (
    <div className="min-h-screen bg-ivory md:grid md:grid-cols-[240px_1fr]">
      <aside className="flex min-h-20 items-center bg-navy px-5 text-white md:min-h-screen md:flex-col md:items-stretch md:justify-between md:px-5 md:py-6">
        <div>
          <DepartmentBrand inverse />
          <nav className="mt-10 hidden space-y-1 md:block" aria-label="Student navigation">
            {navigationItems.map(({ href, label, Icon }) => (
              <Link key={href} href={href} className="flex h-11 items-center gap-3 px-3 text-sm text-white/60 transition hover:bg-gold/10 hover:text-gold">
                <Icon className="size-4" /> {label}
              </Link>
            ))}
          </nav>
        </div>
        {!context.student.password_setup_required && (
          <form action={signOutStudent} className="hidden md:block">
            <button type="submit" className="flex h-11 items-center gap-3 px-3 text-sm text-white/60 transition hover:text-gold">
              <LogOut className="size-4" /> Sign out
            </button>
          </form>
        )}
      </aside>
      <div className="min-w-0">
        <header className="flex h-20 items-center justify-between border-b border-navy/10 bg-white px-5 sm:px-8">
          <p className="hidden text-sm font-semibold text-navy sm:block">Student portal</p>
          <Link href="/portal" className="flex size-10 items-center justify-center border border-navy/10 text-navy/55">
            <Bell className="size-4" />
            <span className="sr-only">Announcements</span>
          </Link>
        </header>
        <nav className="flex items-center gap-1 overflow-x-auto border-b border-navy/10 bg-white px-3 py-2 md:hidden" aria-label="Student navigation">
          {navigationItems.map(({ href, label, Icon }) => (
            <Link key={href} href={href} className="inline-flex h-10 shrink-0 items-center gap-2 rounded-md px-3 text-xs font-semibold text-navy/65 transition hover:bg-gold-soft hover:text-navy">
              <Icon className="size-4" /> {label}
            </Link>
          ))}
          {!context.student.password_setup_required && (
            <form action={signOutStudent} className="ml-auto shrink-0">
              <button type="submit" className="inline-flex h-10 items-center gap-2 rounded-md px-3 text-xs font-semibold text-navy/55 transition hover:bg-navy/5 hover:text-navy">
                <LogOut className="size-4" /> Sign out
              </button>
            </form>
          )}
        </nav>
        {children}
      </div>
    </div>
  );
}
