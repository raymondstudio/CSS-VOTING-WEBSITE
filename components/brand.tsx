import Image from "next/image";
import Link from "next/link";

export function DepartmentBrand({ inverse = false }: { inverse?: boolean }) {
  return (
    <Link href="/" className="flex items-center gap-3" aria-label="FUTMINNA Department of Cyber Security home">
      <span className={`grid size-12 shrink-0 place-items-center rounded-full border bg-white p-0.5 shadow-sm ${inverse ? "border-white/35" : "border-navy/15"}`}>
        <Image
          src="/cyber-security-emblem.png"
          alt=""
          aria-hidden="true"
          width={48}
          height={48}
          className="size-full object-contain"
        />
      </span>
      <span className="leading-tight">
        <span className={`flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.18em] ${inverse ? "text-white/70" : "text-navy/55"}`}>
          <span className="size-1.5 rounded-full bg-gold" />
          FUTMINNA
        </span>
        <span className={`block text-sm font-semibold ${inverse ? "text-white" : "text-navy"}`}>
          Cyber Security Department
        </span>
      </span>
    </Link>
  );
}
