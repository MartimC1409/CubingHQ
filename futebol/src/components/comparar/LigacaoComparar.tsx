import { ArrowLeftRight } from "lucide-react";
import Link from "next/link";

/** Entrada no comparador a partir de uma página de jogador ou equipa. */
export function LigacaoComparar({ href }: { href: string }) {
  return (
    <Link href={href} className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full border border-linha bg-superficie px-4 text-sm font-medium hover:bg-superficie-2">
      <ArrowLeftRight size={16} aria-hidden="true" />
      Comparar
    </Link>
  );
}
