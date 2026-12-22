import Link from "next/link";
import { Bell, LayoutDashboard, Settings, Vote, BarChart3, LogOut, Shield } from "lucide-react";
import { DepartmentBrand } from "@/components/brand";
import { getCurrentStudent } from "@/lib/auth";
import { redirect } from "next/navigation";
import { signOutStudent } from "./actions";

export const instant = false;

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const context = await getCurrentStudent();
  if (!context) redirect("/login");

  const { data: isAdmin, error: adminCheckError } = await context.supabase.rpc("is_admin");
  if (adminCheckError) {
    throw new Error(`Unable to verify administrator access: ${adminCheckError.message}`);
  }

  return (
    <div className="min-h-screen bg-ivory md:grid md:grid-cols-[240px_1fr]">
      <aside className="flex min-h-20 items-center bg-navy px-5 text-white md:min-h-screen md:flex-col md:items-stretch md:justify-between md:px-5 md:py-6">
        <div>
          <DepartmentBrand inverse />
          <nav className="mt-10 hidden space-y-1 md:block" aria-label="Student navigation">
            {[
              ["/portal", "Overview", LayoutDashboard],
              ["/portal/ballot", "My ballot", Vote],
              ["/results", "Results", BarChart3],
              ["/portal/settings", "Settings", Settings],
              ...(isAdmin && !context.student.password_setup_required && !context.student.email_setup_required
                ? [["/admin", "Administration", Shield] as const]
                : []),
            ].map(([href, label, Icon]) => (
              <Link key={String(href)} href={String(href)} className="flex h-11 items-center gap-3 px-3 text-sm text-white/60 transition hover:bg-white/8 hover:text-white">
                <Icon className="size-4" /> {String(label)}
              </Link>
            ))}
          </nav>
        </div>
        {!context.student.password_setup_required && (
          <form action={signOutStudent} className="hidden md:block">
            <button type="submit" className="flex h-11 items-center gap-3 px-3 text-sm text-white/50">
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
        {children}
      </div>
    </div>
  );
}
