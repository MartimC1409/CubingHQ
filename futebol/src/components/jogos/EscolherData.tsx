"use client";

import { CalendarDays } from "lucide-react";
import { useRouter } from "next/navigation";

/** Calendário nativo (acessível e leve): escolher um dia leva à lista desse dia. */
export function EscolherData({ day, today }: { day: string; today: string }) {
  const router = useRouter();
  return (
    <label className="relative flex w-12 shrink-0 cursor-pointer items-center justify-center border-l border-linha text-texto-2 hover:text-texto">
      <span className="sr-only">Abrir calendário</span>
      <CalendarDays size={20} aria-hidden="true" />
      <input
        type="date"
        value={day}
        onChange={(e) => {
          const value = e.target.value;
          if (/^\d{4}-\d{2}-\d{2}$/.test(value)) router.push(value === today ? "/" : `/?dia=${value}`);
        }}
        className="absolute inset-0 cursor-pointer opacity-0"
      />
    </label>
  );
}
