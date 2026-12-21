import type { Metadata } from "next";
import Link from "next/link";
import { RATING_FORMULA, RATING_TERM_LABEL, type RatingTerm } from "@/config/rating";
import {
  CHARACTERISTICS_MIN_GROUP,
  CHARACTERISTICS_MIN_MINUTES,
  GOALKEEPER_AXES,
  OUTFIELD_AXES,
  STRENGTH_PERCENTILE,
  WEAKNESS_PERCENTILE,
  type AxisDef,
} from "@/domain/caracteristicas";
import { MAX_OVERLAY, TEAM_MIN_MATCHES } from "@/domain/comparar";
import { PER90_MIN_MINUTES } from "@/domain/epoca";
import { formatDecimal } from "@/domain/formato";
import type { PositionGroup } from "@/domain/types";

export const metadata: Metadata = {
  title: "Como calculamos",
  description: "Como o Relvado calcula o rating próprio, as características dos jogadores e as estatísticas das equipas.",
  alternates: { canonical: "/como-calculamos" },
};

const POSITIONS: { id: PositionGroup; label: string }[] = [
  { id: "G", label: "Guarda-redes" },
  { id: "D", label: "Defesa" },
  { id: "M", label: "Médio" },
  { id: "A", label: "Avançado" },
];

/** Ordem de leitura da tabela de pesos (do ataque à disciplina). */
const TERM_ORDER: RatingTerm[] = [
  "goals",
  "assists",
  "key_passes",
  "shots_on_target",
  "shots_off_target",
  "passes_accurate",
  "passes_missed",
  "dribbles_success",
  "dribbles_failed",
  "tackles",
  "interceptions",
  "blocks",
  "duels_won",
  "duels_lost",
  "saves",
  "penalties_saved",
  "goals_conceded",
  "clean_sheet",
  "fouls_drawn",
  "fouls_committed",
  "yellow_cards",
  "red_cards",
];

/** «+0,25», «−1,5», «+1»: até três casas, sem zeros à direita. */
function signed(value: number): string {
  const text = formatDecimal(Math.abs(value), 3).replace(/0+$/, "").replace(/,$/, "");
  return `${value > 0 ? "+" : "−"}${text}`;
}

function metricText(m: AxisDef["metrics"][number]): string {
  const label = m.label.toLowerCase();
  const unit = m.unit === "por90" ? " por 90 min" : label.includes("%") || label.startsWith("percentagem") ? "" : " (%)";
  return `${label}${unit}${m.inverted ? ", menos é melhor" : ""}`;
}

function list(items: string[]): string {
  return items.length <= 1 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} e ${items.at(-1)}`;
}

export default function ComoCalculamosPage() {
  const f = RATING_FORMULA;
  const terms = TERM_ORDER.filter((t) => POSITIONS.some((p) => f.weights[p.id][t] !== undefined));
  const extra = (Object.keys(RATING_TERM_LABEL) as RatingTerm[]).filter((t) => !terms.includes(t) && POSITIONS.some((p) => f.weights[p.id][t] !== undefined));
  const allTerms = [...terms, ...extra];
  return (
    <article className="mx-auto max-w-3xl space-y-8 px-4 py-4 text-sm leading-relaxed">
      <header className="space-y-2">
        <h1 className="text-xl font-semibold">Como calculamos</h1>
        <p>
          Tudo o que o Relvado calcula a partir dos dados das fontes está explicado aqui, com os números que o código usa. Quando um dado falta, mostramos «–» ou escondemos o bloco: nunca
          preenchemos com estimativas.
        </p>
        <nav aria-label="Nesta página">
          <ul className="flex flex-wrap gap-x-4 gap-y-1">
            <li>
              <a href="#rating" className="inline-flex min-h-11 items-center underline">
                Rating
              </a>
            </li>
            <li>
              <a href="#caracteristicas" className="inline-flex min-h-11 items-center underline">
                Características
              </a>
            </li>
            <li>
              <a href="#equipas" className="inline-flex min-h-11 items-center underline">
                Estatísticas das equipas
              </a>
            </li>
            <li>
              <a href="#comparador" className="inline-flex min-h-11 items-center underline">
                Comparador
              </a>
            </li>
          </ul>
        </nav>
      </header>

      <section id="rating" aria-labelledby="titulo-rating" className="scroll-mt-20 space-y-3">
        <h2 id="titulo-rating" className="text-lg font-semibold">
          Rating dos jogadores
        </h2>
        <p>Há dois tipos de rating e nunca se misturam:</p>
        <ul className="list-disc space-y-1 pl-5">
          <li>
            <strong>Rating da fonte.</strong> Quando o fornecedor de dados dá um rating, mostramos esse e dizemos de onde vem.
          </li>
          <li>
            <strong>Rating do Relvado.</strong> Quando a fonte não dá rating mas dá estatísticas suficientes, calculamos o nosso, com a fórmula descrita abaixo. Aparece sempre identificado como
            «Rating do Relvado» e com a versão da fórmula.
          </li>
        </ul>
        <p>
          Num jogo, se a fonte deu rating a algum jogador, usamos só os da fonte. As médias de época juntam apenas ratings do mesmo tipo e da mesma versão; quando um jogador tem dos dois tipos,
          mostramos o que cobre mais jogos e dizemos qual é. O comparador só mostra o rating quando todos os jogadores o têm do mesmo tipo.
        </p>

        <h3 className="pt-2 text-base font-semibold">Fórmula do Relvado, versão {f.version}</h3>
        <ol className="list-decimal space-y-1 pl-5">
          <li>Cada jogador começa em {formatDecimal(f.base, 1)}.</li>
          <li>Cada ação soma ou tira pontos, com pesos diferentes para cada posição (tabela abaixo).</li>
          <li>
            O resultado fica entre {f.min} e {f.max} e arredonda-se à décima.
          </li>
          <li>
            Com menos de {f.minMinutes} minutos em campo não há rating: mostramos «–», porque poucas ações não chegam para avaliar.
          </li>
          <li>
            Sem as estatísticas mínimas também não há rating. Para guarda-redes: {list(f.required.G.map((k) => RATING_TERM_LABEL[k].toLowerCase()))}. Para os outros:{" "}
            {list(f.required.D.map((k) => RATING_TERM_LABEL[k].toLowerCase()))}.
          </li>
          <li>O jogo sem sofrer golos só conta a quem jogou pelo menos {f.cleanSheetMinMinutes} minutos.</li>
        </ol>
        <div tabIndex={0} role="region" aria-label="Pesos da fórmula" className="overflow-x-auto rounded-lg border border-linha bg-superficie">
          <table className="w-full border-collapse text-sm">
            <caption className="px-3 py-2 text-left text-xs text-texto-2">Pontos por unidade de cada ação, versão {f.version}. «–» quer dizer que não conta para essa posição.</caption>
            <thead className="text-xs text-texto-2">
              <tr className="border-y border-linha">
                <th scope="col" className="px-3 py-2 text-left font-medium">
                  Ação
                </th>
                {POSITIONS.map((p) => (
                  <th key={p.id} scope="col" className="px-2 py-2 text-right font-medium">
                    {p.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {allTerms.map((t) => (
                <tr key={t} className="border-b border-linha last:border-b-0">
                  <th scope="row" className="px-3 py-1.5 text-left font-normal">
                    {RATING_TERM_LABEL[t]}
                  </th>
                  {POSITIONS.map((p) => {
                    const w = f.weights[p.id][t];
                    return (
                      <td key={p.id} className="px-2 py-1.5 text-right tabular-nums">
                        {w === undefined ? "–" : signed(w)}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p>
          Exemplo: um médio que marca um golo, faz 40 passes certos e falha 5 fica com {formatDecimal(f.base, 1)} {signed(f.weights.M.goals ?? 0)} (golo) {signed((f.weights.M.passes_accurate ?? 0) * 40)}{" "}
          (passes certos) {signed((f.weights.M.passes_missed ?? 0) * 5)} (passes falhados), mais o que valerem as outras ações.
        </p>
        <p>
          Os pesos são nossos e não reproduzem a fórmula de nenhum outro serviço. Qualquer mudança aos pesos ou às regras cria uma nova versão, e ratings de versões diferentes não entram na
          mesma média.
        </p>
        <p>As cores dos ratings seguem cinco escalões: abaixo de 6,0; 6,0 a 6,4; 6,5 a 6,9; 7,0 a 7,9; 8,0 ou mais. O número está sempre escrito.</p>
      </section>

      <section id="caracteristicas" aria-labelledby="titulo-caracteristicas" className="scroll-mt-20 space-y-3">
        <h2 id="titulo-caracteristicas" className="text-lg font-semibold">
          Características
        </h2>
        <p>
          O radar mostra, em seis eixos, como um jogador se compara com os da <strong>mesma posição, competição e época</strong>. Cada eixo vai de 0 a 100: é um percentil. 80 quer dizer que
          o jogador está acima de 80% dos jogadores do grupo nesse eixo.
        </p>
        <ul className="list-disc space-y-1 pl-5">
          <li>Só entram no grupo jogadores com pelo menos {CHARACTERISTICS_MIN_MINUTES} minutos nessa competição. O próprio jogador também precisa deles.</li>
          <li>
            O grupo precisa de pelo menos {CHARACTERISTICS_MIN_GROUP} jogadores. Com menos, não desenhamos o radar e explicamos porquê: percentis num grupo pequeno não querem dizer nada.
          </li>
          <li>
            Os valores são por 90 minutos (ou taxas, em percentagem), para não favorecer quem joga mais. Nas estatísticas da época, a vista «por 90» só aparece com pelo menos {PER90_MIN_MINUTES}{" "}
            minutos.
          </li>
          <li>
            Percentil por posição média: conta-se quantos têm valor pior e soma-se metade dos que têm valor igual, a dividir pelo tamanho do grupo. Nos golos sofridos, menos é melhor.
          </li>
          <li>Cada eixo é a média dos percentis das suas métricas que a fonte dá. Uma métrica sem dados não entra; com menos de três eixos calculáveis, não há radar.</li>
          <li>
            Pontos fortes são métricas no percentil {STRENGTH_PERCENTILE} ou acima; pontos fracos, no {WEAKNESS_PERCENTILE} ou abaixo. Cada um mostra o número e o tamanho do grupo que o
            justificam.
          </li>
          <li>Mostramos sempre o tamanho da amostra e a data do jogo mais recente que conta.</li>
        </ul>
        <EixosTabela titulo="Jogadores de campo" axes={OUTFIELD_AXES} />
        <EixosTabela titulo="Guarda-redes (eixos próprios)" axes={GOALKEEPER_AXES} />
        <p>Não damos notas de «velocidade», «força» ou outros atributos de videojogo: só medimos o que a fonte regista em jogo.</p>
      </section>

      <section id="equipas" aria-labelledby="titulo-equipas" className="scroll-mt-20 space-y-3">
        <h2 id="titulo-equipas" className="text-lg font-semibold">
          Estatísticas das equipas
        </h2>
        <ul className="list-disc space-y-1 pl-5">
          <li>As médias por jogo contam só os jogos em que a fonte deu essa estatística, e dizemos quantos foram («N.º de M»).</li>
          <li>A posição em cada métrica compara a equipa com as outras da mesma competição. Equipas empatadas partilham a posição.</li>
          <li>
            Os golos por intervalo de 15 minutos usam só os jogos em que todos os golos têm minuto registado e batem certo com o resultado. Os descontos de cada parte contam no último intervalo
            dessa parte.
          </li>
          <li>A evolução da posição por jornada recalcula a classificação depois de cada jornada, com os critérios de desempate da competição.</li>
        </ul>
      </section>

      <section id="comparador" aria-labelledby="titulo-comparador" className="scroll-mt-20 space-y-3">
        <h2 id="titulo-comparador" className="text-lg font-semibold">
          Comparador
        </h2>
        <p>
          O <Link href="/comparar" className="underline">comparador</Link> junta 2 a 4 jogadores ou 2 equipas. Mostra a comparação sempre, mas avisa quando é pouco justa: posições diferentes,
          guarda-redes com jogadores de campo, menos de {CHARACTERISTICS_MIN_MINUTES} minutos, competições ou épocas diferentes, ratings de tipos diferentes, ou equipas com menos de{" "}
          {TEAM_MIN_MATCHES} jogos.
        </p>
        <p>
          Com até {MAX_OVERLAY} jogadores, os radares sobrepõem-se, com cores escolhidas para se distinguirem também com daltonismo. Com quatro, cada jogador tem o seu radar, porque a quarta cor
          já não se distingue com segurança. O nome de cada jogador está sempre escrito ao lado da cor, e a tabela mostra os mesmos números sem depender dela.
        </p>
      </section>
    </article>
  );
}

function EixosTabela({ titulo, axes }: { titulo: string; axes: AxisDef[] }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-linha bg-superficie">
      <table className="w-full border-collapse text-sm">
        <caption className="px-3 py-2 text-left font-semibold">{titulo}</caption>
        <thead className="text-xs text-texto-2">
          <tr className="border-y border-linha">
            <th scope="col" className="px-3 py-2 text-left font-medium">
              Eixo
            </th>
            <th scope="col" className="px-3 py-2 text-left font-medium">
              Métricas
            </th>
          </tr>
        </thead>
        <tbody>
          {axes.map((a) => (
            <tr key={a.id} className="border-b border-linha last:border-b-0">
              <th scope="row" className="px-3 py-1.5 text-left align-top font-normal">
                {a.label}
              </th>
              <td className="px-3 py-1.5">
                {list(a.metrics.map(metricText))}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
