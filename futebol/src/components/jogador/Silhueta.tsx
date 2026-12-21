/** Silhueta genérica: sem foto com direitos de utilização, nunca mostramos a cara de ninguém (secção 11). */
export function Silhueta({ size = 64 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" focusable="false" className="shrink-0 rounded-full">
      <rect width="64" height="64" rx="32" fill="var(--superficie-2)" />
      <circle cx="32" cy="25" r="11" fill="var(--linha-forte)" />
      <path d="M11 56c2.5-11 11-17 21-17s18.5 6 21 17a31.6 31.6 0 0 1-42 0Z" fill="var(--linha-forte)" />
    </svg>
  );
}
