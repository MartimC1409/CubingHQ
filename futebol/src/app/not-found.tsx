import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-xl space-y-3 px-4 py-12 text-center">
      <h1 className="text-xl font-semibold">Página não encontrada</h1>
      <p className="text-sm text-texto-2">O endereço pode estar errado. Se procuravas um jogo, pode ter mudado de data.</p>
      <Link href="/" className="inline-flex min-h-11 items-center rounded-full bg-destaque px-5 text-sm font-semibold text-superficie">
        Ver os jogos de hoje
      </Link>
    </div>
  );
}
