import Link from "next/link";
import { POSITION_LABEL } from "@/config/estatisticas";
import type { SquadEntry } from "@/data/tipos";
import { formatDecimal } from "@/domain/formato";
import { ageOn } from "@/domain/time";

/**
 * Plantel por posição: número, idade, nacionalidade, jogos, golos e rating médio da época.
 * A coluna do rating mostra um só tipo (o mais frequente no plantel): nunca se misturam.
 */
export function PlantelEquipa({ squad, today }: { squad: SquadEntry[]; today: string }) {
  const kinds = squad.map((p) => p.season?.rating).filter((r) => r !== null && r !== undefined);
  const fromSource = kinds.filter((r) => r.kind === "fornecedor").length;
  const tableKind = kinds.length === 0 ? null : fromSource >= kinds.length - fromSource ? "fornecedor" : "proprio";
  const hidden = kinds.filter((r) => r.kind !== tableKind).length;
  const showStats = squad.some((p) => p.season !== null);
  const groups = (["G", "D", "M", "A"] as const).map((pos) => ({ pos, players: squad.filter((p) => p.position === pos) })).filter((g) => g.players.length > 0);
  const other = squad.filter((p) => p.position === null);
  if (other.length > 0) groups.push({ pos: null as never, players: other });
  return (
    <div className="space-y-3">
      <div className="relative overflow-x-auto rounded-lg border border-linha bg-superficie">
        <table className="w-full border-collapse text-sm">
          <caption className="sr-only">Plantel por posição</caption>
          <thead className="text-xs text-texto-2">
            <tr className="border-b border-linha">
              <th scope="col" className="w-8 px-2 py-2 text-right font-medium" title="Número">
                N.º
              </th>
              <th scope="col" className="px-2 py-2 text-left font-medium">
                Jogador
              </th>
              <th scope="col" className="px-2 py-2 text-center font-medium">
                Idade
              </th>
              {showStats ? (
                <>
                  <th scope="col" className="px-2 py-2 text-center font-medium" title="Jogos">
                    J
                  </th>
                  <th scope="col" className="px-2 py-2 text-center font-medium" title="Golos">
                    G
                  </th>
                  <th scope="col" className="px-2 py-2 text-center font-medium">
                    Rating
                  </th>
                </>
              ) : null}
            </tr>
          </thead>
          {groups.map((g) => (
            <tbody key={g.pos ?? "outros"} className="border-b border-linha last:border-b-0">
              <tr>
                <th scope="rowgroup" colSpan={showStats ? 6 : 3} className="bg-superficie-2 px-3 py-1 text-left text-xs font-semibold uppercase tracking-wide text-texto-2">
                  {g.pos ? POSITION_LABEL[g.pos].long : "Posição por indicar"}
                </th>
              </tr>
              {g.players.map((p) => {
                const age = p.birthDate ? ageOn(p.birthDate, today) : null;
                const rating = p.season?.rating && p.season.rating.kind === tableKind ? p.season.rating : null;
                return (
                  <tr key={p.player.id} className="border-t border-linha first:border-t-0">
                    <td className="px-2 py-2 text-right text-xs text-texto-2 tabular-nums">{p.number ?? ""}</td>
                    <th scope="row" className="px-2 py-2 text-left font-normal">
                      {p.player.slug ? (
                        <Link href={`/jogador/${p.player.slug}`} className="hover:underline">
                          {p.player.name}
                        </Link>
                      ) : (
                        p.player.name
                      )}
                      {p.nationality ? <span className="block text-xs text-texto-2">{p.nationality}</span> : null}
                    </th>
                    <td className="px-2 py-2 text-center tabular-nums">{age ?? "–"}</td>
                    {showStats ? (
                      <>
                        <td className="px-2 py-2 text-center tabular-nums">{p.season?.appearances ?? 0}</td>
                        <td className="px-2 py-2 text-center tabular-nums">{p.season ? (p.season.goals ?? "–") : 0}</td>
                        <td className="px-2 py-2 text-center tabular-nums">{rating ? formatDecimal(rating.value, 2) : "–"}</td>
                      </>
                    ) : null}
                  </tr>
                );
              })}
            </tbody>
          ))}
        </table>
      </div>
      {showStats ? (
        <p className="text-xs text-texto-2">
          Jogos e golos nas competições com estatísticas de jogadores.{" "}
          {tableKind ? `Rating médio: ${tableKind === "fornecedor" ? "o da fonte" : "o calculado pelo Relvado"}.` : ""}
          {hidden > 0 ? ` ${hidden} ${hidden === 1 ? "jogador só tem" : "jogadores só têm"} o outro tipo de rating e ${hidden === 1 ? "aparece" : "aparecem"} com «–», para não misturar.` : ""}
        </p>
      ) : null}
    </div>
  );
}
