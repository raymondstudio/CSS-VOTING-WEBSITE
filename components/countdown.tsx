"use client";

import { useEffect, useState } from "react";

function getRemaining(target: string) {
  const difference = Math.max(0, new Date(target).getTime() - Date.now());
  return {
    days: Math.floor(difference / 86_400_000),
    hours: Math.floor((difference / 3_600_000) % 24),
    minutes: Math.floor((difference / 60_000) % 60),
  };
}

export function Countdown({ target }: { target: string }) {
  const [remaining, setRemaining] = useState({ days: 0, hours: 0, minutes: 0 });

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => setRemaining(getRemaining(target)));
    const timer = window.setInterval(() => setRemaining(getRemaining(target)), 60_000);
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearInterval(timer);
    };
  }, [target]);

  return (
    <div className="grid grid-cols-3 divide-x divide-white/12">
      {[
        ["Days", remaining.days],
        ["Hours", remaining.hours],
        ["Minutes", remaining.minutes],
      ].map(([label, value]) => (
        <div key={String(label)} className="px-4 text-center sm:px-7">
          <div className="font-mono text-2xl font-semibold tabular-nums text-white sm:text-3xl">{String(value).padStart(2, "0")}</div>
          <div className="mt-1 text-[10px] font-bold uppercase tracking-[0.16em] text-white/50">{label}</div>
        </div>
      ))}
    </div>
  );
}
