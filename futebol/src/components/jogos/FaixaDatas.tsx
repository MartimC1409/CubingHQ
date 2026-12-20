import Link from "next/link";
import { addDays, dayStripLabel, formatLongDate } from "@/domain/time";
import { EscolherData } from "./EscolherData";

/** Faixa de datas: três dias para trás, o dia escolhido ao centro, três para a frente, e calendário. */
export function FaixaDatas({ day, today }: { day: string; today: string }) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(day, i - 3));
  return (
    <nav aria-label="Escolher dia" className="border-b border-linha bg-superficie">
      <div className="flex items-stretch">
        {/* «relative»: o texto para leitores de ecrã (posição absoluta) fica dentro da faixa, sem alargar a página. */}
        <ul className="relative flex min-w-0 flex-1 overflow-x-auto">
          {days.map((key) => {
            const label = dayStripLabel(key, today);
            const selected = key === day;
            return (
              <li key={key} className="min-w-[4.25rem] flex-1">
                <Link
                  href={key === today ? "/" : `/?dia=${key}`}
                  aria-current={selected ? "date" : undefined}
                  className={`flex min-h-14 flex-col items-center justify-center border-b-2 text-xs ${selected ? "border-destaque font-semibold text-destaque" : "border-transparent text-texto-2 hover:text-texto"}`}
                >
                  <span className={key === today ? "font-semibold" : ""}>{label.top}</span>
                  <span>{label.bottom}</span>
                  <span className="sr-only">, {formatLongDate(key)}</span>
                </Link>
              </li>
            );
          })}
        </ul>
        <EscolherData day={day} today={today} />
      </div>
    </nav>
  );
}
