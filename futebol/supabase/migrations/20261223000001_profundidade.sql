-- Relvado — Fase 3 (profundidade) em modo real.
--
-- 1. Gravação das estatísticas de jogo (equipa e jogador) que o adaptador da fonte entregar
--    (ingest_match_stats). Hoje nenhum adaptador as mapeia: a forma exata da resposta só se
--    confirma com uma chave (docs/COBERTURA.md). A função fica pronta e testada com o formato
--    neutro do projeto (src/providers/types.ts: IngestTeamStats, IngestPlayerStats).
-- 2. Leitura dos ingredientes de uma época (api_season_data): jogos terminados, estatísticas por
--    jogo de equipas e jogadores e golos. Os cálculos (rating próprio, agregação da época,
--    características, estatísticas de equipa, posição por jornada) fazem-se na app com o MESMO
--    código da demonstração (src/domain): uma só definição de cada regra.
-- 3. Página do jogador (api_player_page), estatísticas de jogador de um jogo (api_match_players)
--    e pesquisa com ligação à página do jogador.
--
-- Regras que se mantêm:
-- - Nunca 0 por omissão: uma estatística que a fonte não deu não é gravada (fica desconhecida).
-- - O rating guardado é só o da fonte. O nosso calcula-se na leitura, com a fórmula em vigor,
--   e por isso nunca fica desatualizado quando a fórmula muda de versão.
-- - Competições de formação: nada de estatísticas de jogadores (secção 11).
-- - Fichas escondidas a pedido: não aparecem; fichas criadas pela comunidade não têm página.

-- ———————————————————————————————————————————————————————————————
-- Gravação
-- ———————————————————————————————————————————————————————————————

-- Só valores numéricos: tudo o resto (null, texto) é desconhecido e não se grava.
create or replace function public.known_numbers(p_stats jsonb)
returns jsonb
language sql
immutable
parallel safe
set search_path = ''
as $$
  select coalesce(jsonb_object_agg(k.key, k.value), '{}'::jsonb)
  from jsonb_each(case when jsonb_typeof(p_stats) = 'object' then p_stats else '{}'::jsonb end) k
  where jsonb_typeof(k.value) = 'number'
$$;

create or replace function public.ingest_match_stats(p_source text, p_external_match_id text, p_detail jsonb, p_fetched_at timestamptz default now())
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_match uuid;
  v_season uuid;
  v_minors boolean;
  v_row jsonb;
  v_teams int := 0;
  v_players int := 0;
begin
  select e.entity_id into v_match from public.external_ids e
  where e.entity_type = 'match' and e.source = p_source::public.data_source and e.external_id = p_external_match_id;
  if v_match is null then
    return jsonb_build_object('skipped', 'jogo desconhecido');
  end if;
  select m.season_id, c.minors into v_season, v_minors
  from public.matches m join public.seasons s on s.id = m.season_id join public.competitions c on c.id = s.competition_id
  where m.id = v_match;
  if v_minors then
    return jsonb_build_object('skipped', 'competição de formação');
  end if;

  if jsonb_typeof(p_detail -> 'teamStats') = 'array' then
    for v_row in select * from jsonb_array_elements(p_detail -> 'teamStats') loop
      continue when v_row ->> 'side' not in ('home', 'away');
      insert into public.team_match_stats as t (match_id, side, period, stats, source, updated_at)
      values (
        v_match, v_row ->> 'side',
        case v_row ->> 'period' when '1H' then 'first_half' when '2H' then 'second_half' else 'total' end,
        public.known_numbers(v_row -> 'stats'), p_source::public.data_source, p_fetched_at
      )
      on conflict (match_id, side, period) do update set
        stats = excluded.stats, source = excluded.source, updated_at = excluded.updated_at;
      v_teams := v_teams + 1;
    end loop;
  end if;

  if jsonb_typeof(p_detail -> 'playerStats') = 'array' then
    -- As estatísticas de jogadores de um jogo chegam sempre completas: substituem-se.
    delete from public.player_match_stats where match_id = v_match and source = p_source::public.data_source;
    insert into public.player_match_stats (match_id, player_id, player_name, side, minutes, rating, rating_kind, stats, source, updated_at)
    select v_match,
           public.ingest_player(p_source, x -> 'player' -> 'ref' ->> 'id', x -> 'player' ->> 'name'),
           trim(x -> 'player' ->> 'name'),
           x ->> 'side',
           case when jsonb_typeof(x -> 'stats' -> 'minutes') = 'number' and (x -> 'stats' ->> 'minutes')::numeric between 0 and 130
             then round((x -> 'stats' ->> 'minutes')::numeric)::int end,
           r.rating,
           case when r.rating is not null then 'fornecedor' end,
           public.known_numbers(x -> 'stats') - 'minutes',
           p_source::public.data_source, p_fetched_at
    from jsonb_array_elements(p_detail -> 'playerStats') x
    cross join lateral (
      select case when jsonb_typeof(x -> 'rating') = 'number' and (x ->> 'rating')::numeric between 1 and 10
        then round((x ->> 'rating')::numeric, 1) end as rating
    ) r
    where coalesce(trim(x -> 'player' ->> 'name'), '') <> '' and x ->> 'side' in ('home', 'away')
    on conflict do nothing;
    get diagnostics v_players = row_count;
  end if;

  perform public.refresh_coverage(v_season);
  return jsonb_build_object('matchId', v_match, 'teams', v_teams, 'players', v_players);
end;
$$;

-- ———————————————————————————————————————————————————————————————
-- Leitura: ingredientes de uma época
-- ———————————————————————————————————————————————————————————————

-- Formato compacto (uma época da Liga pode ter perto de 10 000 linhas de jogador):
-- - jogos numa lista; as linhas apontam para o índice do jogo («m») e do jogador («p»);
-- - as estatísticas de jogador vêm em lista («x»), na ordem de «keys» (null = a fonte não deu).
-- Só jogos terminados com resultado: o que muda durante os jogos não entra aqui, e a cache desta
-- leitura só se invalida quando um jogo termina ou recebe estatísticas (etiqueta «epoca:»).
create or replace function public.api_season_data(p_competition_slug text, p_season_label text default null)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with season as (
    select s.id, s.label, s.standings_rules, c.id as competition_id, c.type
    from public.competitions c
    join public.seasons s on s.competition_id = c.id
    where c.slug = p_competition_slug and c.active and not c.minors
      and case when p_season_label is null then s.id = public.api_display_season(c.id) else s.label = p_season_label end
  ),
  ms as (
    select m.id, m.slug, m.kickoff, m.status, m.home_team_id, m.away_team_id, m.home_score, m.away_score,
           m.round, m.matchday, m.trust, m.fetched_at, m.updated_at,
           (row_number() over (order by m.kickoff nulls last, m.id) - 1)::int as idx
    from public.matches m join season on m.season_id = season.id
    where public.api_finished_status(m.status) and m.home_score is not null and m.away_score is not null
  ),
  -- Linhas de jogador visíveis: as de fichas escondidas a pedido ficam de fora (o RLS esconde a ficha).
  pl as (
    select ps.*, ms.idx, p.id as visible_id
    from public.player_match_stats ps
    join ms on ms.id = ps.match_id
    left join public.players p on p.id = ps.player_id
    where ps.player_id is null or p.id is not null
  ),
  people as (
    select (row_number() over (order by k.key) - 1)::int as pidx, k.key, k.player_id, k.player_name
    from (
      select distinct coalesce(pl.player_id::text, 'nome:' || lower(trim(pl.player_name))) as key,
             pl.player_id, case when pl.player_id is null then trim(pl.player_name) end as player_name
      from pl
    ) k
  ),
  keys as (
    select coalesce(array_agg(distinct k order by k), '{}') as list
    from pl, jsonb_object_keys(pl.stats) k
  )
  select jsonb_build_object(
    'competition', public.api_competition_ref(season.competition_id),
    'type', season.type,
    'seasonId', season.id,
    'seasonLabel', season.label,
    'rules', season.standings_rules,
    'teams', coalesce((
      select jsonb_agg(public.api_team_ref(t.team_id) order by t.team_id)
      from (select ms.home_team_id as team_id from ms union select ms.away_team_id from ms) t
    ), '[]'::jsonb),
    'matches', coalesce((
      select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'id', ms.id, 'slug', ms.slug, 'kickoff', public.api_ts(ms.kickoff), 'status', ms.status,
        'home', ms.home_team_id, 'away', ms.away_team_id,
        'score', jsonb_build_object('home', ms.home_score, 'away', ms.away_score),
        'round', ms.round, 'matchday', ms.matchday, 'trust', ms.trust,
        -- Há eventos deste jogo? (sem eventos, os golos por intervalo são desconhecidos, não zero)
        'events', exists (select 1 from public.match_events e where e.match_id = ms.id)
      )) order by ms.idx)
      from ms
    ), '[]'::jsonb),
    'teamStats', coalesce((
      select jsonb_agg(jsonb_build_object('m', ms.idx, 'side', t.side, 'stats', t.stats) order by ms.idx, t.side)
      from public.team_match_stats t join ms on ms.id = t.match_id
      where t.period = 'total'
    ), '[]'::jsonb),
    'goals', coalesce((
      select jsonb_agg(jsonb_build_object(
        'm', ms.idx, 'type', e.type, 'side', e.side, 'minute', e.minute,
        'period', case e.period when 'first_half' then '1H' when 'second_half' then '2H' when 'extra_time' then 'ET' when 'penalties' then 'PEN' end
      ) order by ms.idx, e.minute nulls last)
      from public.match_events e join ms on ms.id = e.match_id
      where e.type in ('goal', 'own_goal', 'penalty_goal') and not e.cancelled
    ), '[]'::jsonb),
    'players', coalesce((
      select jsonb_agg(case
        when pe.player_id is not null then (
          select jsonb_strip_nulls(jsonb_build_object('id', p.id, 'slug', p.slug, 'name', p.name, 'shortName', p.short_name, 'position', p.position))
          from public.players p where p.id = pe.player_id
        )
        else jsonb_build_object('id', 'nome-' || md5(lower(pe.player_name)), 'name', pe.player_name)
      end order by pe.pidx)
      from people pe
    ), '[]'::jsonb),
    'keys', to_jsonb((select keys.list from keys)),
    'rows', coalesce((
      select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'm', pl.idx,
        'side', pl.side,
        'p', pe.pidx,
        'pos', lp.position,
        -- Titular: só se sabe quando há onze desse lado; sem onze, desconhecido.
        'st', case when l.id is not null then coalesce(lp.is_starter, false) end,
        'min', pl.minutes,
        'r', case when pl.rating_kind = 'fornecedor' then pl.rating end,
        'src', pl.source,
        'x', (select jsonb_agg(pl.stats -> k order by o) from unnest((select keys.list from keys)) with ordinality u(k, o))
      )) order by pl.idx, pl.side, pe.pidx)
      from pl
      join people pe on pe.key = coalesce(pl.player_id::text, 'nome:' || lower(trim(pl.player_name)))
      left join public.lineups l on l.match_id = pl.match_id and l.side = pl.side
      left join lateral (
        select x.position, x.is_starter from public.lineup_players x
        where x.lineup_id = l.id
          and (x.player_id = pl.player_id or (pl.player_id is null and lower(trim(x.player_name)) = lower(trim(pl.player_name))))
        limit 1
      ) lp on true
    ), '[]'::jsonb),
    'adjustments', coalesce((
      select jsonb_agg(jsonb_build_object('teamId', x.team_id, 'points', x.points_adjustment, 'reason', coalesce(x.note, '')))
      from public.standings x
      where x.season_id = season.id and x.kind = 'total' and x.stage_id is null and x.group_id is null and x.points_adjustment <> 0
    ), '[]'::jsonb),
    'updatedAt', public.api_ts(greatest(
      (select max(coalesce(ms.fetched_at, ms.updated_at)) from ms),
      (select max(pl.updated_at) from pl),
      (select max(t.updated_at) from public.team_match_stats t join ms on ms.id = t.match_id)
    ))
  )
  from season
$$;

-- ———————————————————————————————————————————————————————————————
-- Leitura: estatísticas de jogador de um jogo (separador «Jogadores» da página do jogo)
-- ———————————————————————————————————————————————————————————————

create or replace function public.api_match_players(p_slug text)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select case when exists (select 1 from public.player_match_stats ps where ps.match_id = m.id) then jsonb_build_object(
    'players', coalesce((
      select jsonb_agg(jsonb_build_object(
        'player', public.api_player_ref(ps.player_id, ps.player_name),
        'side', ps.side,
        'position', coalesce(lp.position, p.position),
        'rating', case when ps.rating_kind = 'fornecedor' then ps.rating end,
        'source', ps.source,
        'stats', ps.stats || case when ps.minutes is not null then jsonb_build_object('minutes', ps.minutes) else '{}'::jsonb end
      ) order by case ps.side when 'home' then 1 else 2 end, case coalesce(lp.position, p.position) when 'G' then 1 when 'D' then 2 when 'M' then 3 when 'A' then 4 else 5 end,
                 ps.minutes desc nulls last, ps.player_name)
      from public.player_match_stats ps
      left join public.players p on p.id = ps.player_id
      left join public.lineups l on l.match_id = ps.match_id and l.side = ps.side
      left join lateral (
        select x.position from public.lineup_players x
        where x.lineup_id = l.id
          and (x.player_id = ps.player_id or (ps.player_id is null and lower(trim(x.player_name)) = lower(trim(ps.player_name))))
        limit 1
      ) lp on true
      where ps.match_id = m.id and (ps.player_id is null or p.id is not null)
    ), '[]'::jsonb),
    'updatedAt', public.api_ts((select max(ps.updated_at) from public.player_match_stats ps where ps.match_id = m.id))
  ) end
  from public.matches m
  join public.seasons s on s.id = m.season_id
  join public.competitions c on c.id = s.competition_id
  where m.slug = p_slug and c.active and not c.minors
$$;

-- ———————————————————————————————————————————————————————————————
-- Leitura: página do jogador
-- ———————————————————————————————————————————————————————————————

-- Identidade, equipa atual e as épocas com jogos; as estatísticas de cada época chegam por
-- api_season_data (partilhada com as outras páginas e guardada em cache uma vez por época).
-- Fichas criadas pela comunidade não têm página (secção 11): no máximo, o nome na ficha do jogo.
create or replace function public.api_player_page(p_slug text)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with player as (
    select p.* from public.players p where p.slug = p_slug and not p.community_created
  ),
  apps as (
    select ps.match_id, ps.side, ps.source, ps.updated_at, m.kickoff, m.home_team_id, m.away_team_id,
           s.id as season_id, s.label as season_label, c.slug as competition_slug, c.sort_order
    from public.player_match_stats ps
    join player on ps.player_id = player.id
    join public.matches m on m.id = ps.match_id
    join public.seasons s on s.id = m.season_id
    join public.competitions c on c.id = s.competition_id and c.active and not c.minors
    where public.api_finished_status(m.status)
  ),
  membership as (
    select sm.team_id, sm.shirt_number
    from public.squad_memberships sm
    join player on sm.player_id = player.id
    join public.seasons s on s.id = sm.season_id
    join public.competitions c on c.id = s.competition_id and c.active and not c.minors and s.id = public.api_display_season(c.id)
    where sm.left_on is null
    order by sm.joined_on desc nulls last
    limit 1
  ),
  last_app as (
    select case a.side when 'home' then a.home_team_id else a.away_team_id end as team_id, a.match_id, a.side
    from apps a order by a.kickoff desc nulls last limit 1
  ),
  -- Quem só aparece nos onzes de uma fonte (sem estatísticas gravadas) também tem equipa e origem.
  last_lineup as (
    select case l.side when 'home' then m.home_team_id else m.away_team_id end as team_id,
           lp.shirt_number, lp.position, l.source, l.updated_at
    from public.lineup_players lp
    join player on lp.player_id = player.id
    join public.lineups l on l.id = lp.lineup_id
    join public.matches m on m.id = l.match_id
    join public.seasons s on s.id = m.season_id
    join public.competitions c on c.id = s.competition_id and c.active and not c.minors
    order by m.kickoff desc nulls last
    limit 1
  )
  select jsonb_build_object(
    'player', jsonb_build_object(
      'id', player.id, 'slug', player.slug, 'name', player.name, 'shortName', player.short_name,
      'birthDate', to_char(player.birth_date, 'YYYY-MM-DD'), 'nationality', player.nationality,
      'position', coalesce(player.position, (select last_lineup.position from last_lineup)),
      'heightCm', player.height_cm, 'foot', player.foot,
      -- Fotos só com direitos de uso confirmados (secção 11): por agora, nenhuma.
      'photoUrl', null,
      'provenance', jsonb_build_object(
        'source', coalesce(
          (select a.source::text from apps a order by a.updated_at desc limit 1),
          (select last_lineup.source::text from last_lineup),
          'manual'),
        'sourceUpdatedAt', null,
        'fetchedAt', public.api_ts(greatest(player.updated_at, (select max(a.updated_at) from apps a), (select last_lineup.updated_at from last_lineup)))
      )
    ),
    'team', public.api_team_ref(coalesce(
      (select membership.team_id from membership),
      (select last_app.team_id from last_app),
      (select last_lineup.team_id from last_lineup))),
    'number', coalesce(
      (select membership.shirt_number from membership),
      (select lp.shirt_number from last_app
        join public.lineups l on l.match_id = last_app.match_id and l.side = last_app.side
        join public.lineup_players lp on lp.lineup_id = l.id and lp.player_id = player.id
        limit 1),
      (select last_lineup.shirt_number from last_lineup)
    ),
    'seasons', coalesce((
      select jsonb_agg(jsonb_build_object('competition', k.competition_slug, 'seasonLabel', k.season_label) order by k.last desc, k.sort_order)
      from (
        select a.competition_slug, a.season_label, a.sort_order, max(a.kickoff) as last
        from apps a group by a.competition_slug, a.season_label, a.sort_order
        order by max(a.kickoff) desc
        limit 8
      ) k
    ), '[]'::jsonb)
  )
  from player
$$;

-- ———————————————————————————————————————————————————————————————
-- Pesquisa: os jogadores passam a levar à sua página
-- ———————————————————————————————————————————————————————————————

create or replace function public.api_search(p_query text)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with hits as (
    select h.* from public.search_entities(left(coalesce(p_query, ''), 80), 40) h
  )
  select coalesce(jsonb_agg(x.hit order by x.score desc, x.name), '[]'::jsonb)
  from (
    select h.score, t.short_name as name, jsonb_build_object(
      'type', 'team', 'slug', t.slug, 'name', t.short_name, 'detail', t.name, 'href', '/equipa/' || t.slug, 'score', h.score
    ) as hit
    from hits h join public.teams t on t.id = h.entity_id
    where h.entity_type = 'team'
    union all
    select h.score, c.name, jsonb_build_object(
      'type', 'competition', 'slug', c.slug, 'name', c.name, 'detail', coalesce(c.area, ''), 'href', '/competicao/' || c.slug, 'score', h.score
    )
    from hits h join public.competitions c on c.id = h.entity_id
    where h.entity_type = 'competition' and c.active
    union all
    -- Jogadores com página (fonte licenciada) levam à página; fichas da comunidade, ao plantel da equipa.
    -- Equipa atual: a do plantel da época mostrada; sem plantel, a do jogo mais recente com
    -- estatísticas; sem estas, a do onze mais recente.
    select h.score * 0.98, p.name, jsonb_build_object(
      'type', 'player', 'slug', p.slug, 'name', p.name, 'detail', cur.short_name,
      'href', case when p.community_created then '/equipa/' || cur.slug || '#plantel' else '/jogador/' || p.slug end,
      'score', h.score * 0.98
    )
    from hits h
    join public.players p on p.id = h.entity_id
    join lateral (
      select z.slug, z.short_name from (
        select t.slug, t.short_name, 1 as pref, null::timestamptz as at
        from public.squad_memberships sm
        join public.teams t on t.id = sm.team_id
        join public.seasons s on s.id = sm.season_id
        join public.competitions c on c.id = s.competition_id and c.active and not c.minors and s.id = public.api_display_season(c.id)
        where sm.player_id = p.id and sm.left_on is null
        union all
        select t.slug, t.short_name, 2, m.kickoff
        from public.player_match_stats ps
        join public.matches m on m.id = ps.match_id
        join public.seasons s on s.id = m.season_id
        join public.competitions c on c.id = s.competition_id and c.active and not c.minors
        join public.teams t on t.id = case ps.side when 'home' then m.home_team_id else m.away_team_id end
        where ps.player_id = p.id
        union all
        select t.slug, t.short_name, 3, m.kickoff
        from public.lineup_players lp
        join public.lineups l on l.id = lp.lineup_id
        join public.matches m on m.id = l.match_id
        join public.seasons s on s.id = m.season_id
        join public.competitions c on c.id = s.competition_id and c.active and not c.minors
        join public.teams t on t.id = case l.side when 'home' then m.home_team_id else m.away_team_id end
        where lp.player_id = p.id
      ) z
      order by z.pref, z.at desc nulls last
      limit 1
    ) cur on true
    where h.entity_type = 'player'
  ) x
  where x.score >= 0.5
$$;

-- ———————————————————————————————————————————————————————————————
-- Permissões
-- ———————————————————————————————————————————————————————————————

revoke execute on function
  public.known_numbers(jsonb),
  public.ingest_match_stats(text, text, jsonb, timestamptz),
  public.api_season_data(text, text),
  public.api_match_players(text),
  public.api_player_page(text)
from public, anon, authenticated;

grant execute on function
  public.known_numbers(jsonb),
  public.ingest_match_stats(text, text, jsonb, timestamptz),
  public.api_season_data(text, text),
  public.api_match_players(text),
  public.api_player_page(text)
to service_role;

grant execute on function
  public.api_season_data(text, text),
  public.api_match_players(text),
  public.api_player_page(text)
to anon, authenticated;
