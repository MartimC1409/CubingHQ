"use client";

import { Monitor, Moon, Sun } from "lucide-react";
import { useRouter } from "next/navigation";
import { APP } from "@/config/app";
import { applyTheme, KEYS, usePreference, type ThemePreference } from "@/lib/preferencias";
import { TIME_ZONE_COOKIE } from "@/lib/tema";

export function Preferencias({ timeZone }: { timeZone: string }) {
  const router = useRouter();
  const [theme, setTheme] = usePreference<ThemePreference>(KEYS.theme, "auto");
  const [noSpoilers, setNoSpoilers] = usePreference<boolean>(KEYS.noSpoilers, false);
  const option = (active: boolean) =>
    `flex min-h-11 flex-1 items-center justify-center gap-2 rounded-md border text-sm ${active ? "border-destaque bg-destaque-fundo font-semibold text-destaque" : "border-linha bg-superficie"}`;
  return (
    <div className="space-y-6">
      <fieldset className="space-y-2">
        <legend className="mb-2 text-sm font-semibold">Tema</legend>
        <div className="flex gap-2">
          {(
            [
              ["auto", "Automático", Monitor],
              ["claro", "Claro", Sun],
              ["escuro", "Escuro", Moon],
            ] as const
          ).map(([value, label, Icon]) => (
            <button
              key={value}
              type="button"
              aria-pressed={theme === value}
              onClick={() => {
                setTheme(value);
                applyTheme(value);
              }}
              className={option(theme === value)}
            >
              <Icon size={16} aria-hidden="true" />
              {label}
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend className="mb-2 text-sm font-semibold">Fuso horário</legend>
        <div className="flex flex-col gap-2 sm:flex-row">
          {APP.timeZones.map((tz) => (
            <button
              key={tz.id}
              type="button"
              aria-pressed={timeZone === tz.id}
              onClick={() => {
                document.cookie = `${TIME_ZONE_COOKIE}=${encodeURIComponent(tz.id)}; path=/; max-age=31536000; samesite=lax`;
                router.refresh();
              }}
              className={option(timeZone === tz.id)}
            >
              {tz.label}
            </button>
          ))}
        </div>
        <p className="mt-2 text-xs text-texto-2">As horas dos jogos aparecem neste fuso. Guardamos as horas sempre em UTC.</p>
      </fieldset>

      <div className="flex items-start justify-between gap-4 rounded-lg border border-linha bg-superficie p-4">
        <div>
          <p id="sem-spoilers" className="text-sm font-semibold">
            Sem spoilers
          </p>
          <p className="text-xs text-texto-2">Esconde os resultados na lista de jogos até tocares em «Mostrar resultados».</p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={noSpoilers}
          aria-labelledby="sem-spoilers"
          onClick={() => setNoSpoilers(!noSpoilers)}
          className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${noSpoilers ? "bg-destaque" : "bg-linha-forte"}`}
        >
          <span aria-hidden="true" className={`absolute left-0 top-1 size-5 rounded-full bg-superficie transition-transform ${noSpoilers ? "translate-x-6" : "translate-x-1"}`} />
        </button>
      </div>
    </div>
  );
}
