import Link from "next/link";

export function DepartmentBrand({ inverse = false }: { inverse?: boolean }) {
  return (
    <Link href="/" className="flex items-center gap-3" aria-label="FUTMINNA Department of Cyber Security home">
      <span className={`grid size-11 place-items-center border ${inverse ? "border-white/20 bg-white/10" : "border-navy/15 bg-navy"}`}>
        <svg viewBox="0 0 40 40" className="size-7" aria-hidden="true">
          <path d="M20 3 34 8v9c0 9.2-5.7 16.2-14 20-8.3-3.8-14-10.8-14-20V8l14-5Z" fill={inverse ? "#101B2D" : "#F5F3EE"} />
          <path d="M20 8v24M8.5 20h23" stroke={inverse ? "#4263EB" : "#4263EB"} strokeWidth="2" />
        </svg>
      </span>
      <span className="leading-tight">
        <span className={`block text-[11px] font-bold uppercase tracking-[0.18em] ${inverse ? "text-white/70" : "text-navy/55"}`}>
          FUTMINNA
        </span>
        <span className={`block text-sm font-semibold ${inverse ? "text-white" : "text-navy"}`}>
          Cyber Security Department
        </span>
      </span>
    </Link>
  );
}
