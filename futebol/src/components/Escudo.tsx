import type { TeamRef } from "@/domain/types";
import { initials } from "@/lib/text";

function luminance(hex: string): number {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return 0;
  const n = parseInt(m[1]!, 16);
  const channel = (v: number) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
}

/**
 * Escudo genérico com as iniciais e as cores da equipa. Não usamos emblemas oficiais
 * sem direitos de utilização (secção 11): este desenho é nosso.
 */
export function Escudo({ team, size = 20 }: { team: Pick<TeamRef, "name" | "colors">; size?: number }) {
  const primary = team.colors?.primary ?? "#8a8f98";
  const secondary = team.colors?.secondary ?? "#ffffff";
  const text = luminance(primary) > 0.45 ? "#16181b" : "#ffffff";
  const label = initials(team.name).slice(0, 3);
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" focusable="false" className="shrink-0">
      <path d="M16 1.5 3.5 6v9.2c0 7.4 5.3 13.3 12.5 15.3 7.2-2 12.5-7.9 12.5-15.3V6L16 1.5Z" fill={primary} stroke={secondary === primary ? "#00000033" : secondary} strokeWidth="1.5" />
      <text x="16" y="19.5" textAnchor="middle" fontSize={label.length > 2 ? 8.5 : 10.5} fontWeight="700" fill={text} fontFamily="system-ui, sans-serif">
        {label}
      </text>
    </svg>
  );
}
