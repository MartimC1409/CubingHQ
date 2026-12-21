-- Relvado — página da competição em modo real (Fase 4).
--
-- A página mostra a classificação geral, casa e fora (as três vêm da fonte; a forma calcula-se na
-- app a partir dos jogos), as fases com tipo e ordem, o arquivo de épocas e, a partir de
-- api_season_data, os eventos que alimentam os rankings. Nada de formatos fixos: o tipo de cada
-- fase confirma-se pelos dados (uma fase com classificação é de liga; com grupos, de grupos) e a
-- ordem é a dos jogos (a fase que começou primeiro vem primeiro).

-- ———————————————————————————————————————————————————————————————
-- Classificação casa ou fora (só da fonte; sem jogos pendentes nem zonas)
-- ———————————————————————————————————————————————————————————————

create or replace function public.api_standings_view(p_season_id uuid, p_stage_id uuid, p_group_id uuid, p_kind text)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'competition', public.api_competition_ref(s.competition_id),
    'seasonLabel', s.label,
    'stage', (select st.name from public.stages st where st.id = p_stage_id),
    'group', (select g.name from public.groups g where g.id = p_group_id),
    'type', p_kind,
    'rows', jsonb_agg(jsonb_build_object(
      'position', x.position, 'team', public.api_team_ref(x.team_id),
      'played', x.played, 'won', x.won, 'drawn', x.drawn, 'lost', x.lost,
      'goalsFor', x.goals_for, 'goalsAgainst', x.goals_against, 'goalDifference', x.goals_for - x.goals_against,
      'points', x.points, 'form', to_jsonb(x.form), 'pointsAdjustment', 0, 'note', null
    ) order by x.position),
    'zones', '[]'::jsonb,
    'provisional', false,
    'computed', bool_or(x.computed),
    'provenance', jsonb_build_object(
      'source', min(x.source::text), 'sourceUpdatedAt', null, 'fetchedAt', public.api_ts(max(x.updated_at))
    )
  )
  from public.standings x
  join public.seasons s on s.id = x.season_id
  where x.season_id = p_season_id and x.stage_id is not distinct from p_stage_id
    and x.group_id is not distinct from p_group_id and x.kind = p_kind and p_kind in ('home', 'away')
  group by s.id, s.label, s.competition_id
$$;

-- Todas as tabelas de uma época: a geral (com jogos pendentes) e, quando a fonte as dá, casa e fora.
create or replace function public.api_standings_all(p_season_id uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select public.api_standings_tables(p_season_id) || coalesce((
    select jsonb_agg(public.api_standings_view(p_season_id, k.stage_id, k.group_id, k.kind) order by k.kind, k.stage_order, k.group_name nulls first)
    from (
      select distinct x.stage_id, x.group_id, x.kind, coalesce(st.sort_order, 0) as stage_order, g.name as group_name
      from public.standings x
      left join public.stages st on st.id = x.stage_id
      left join public.groups g on g.id = x.group_id
      where x.season_id = p_season_id and x.kind in ('home', 'away')
    ) k
  ), '[]'::jsonb)
$$;

-- ———————————————————————————————————————————————————————————————
-- Fases de uma época: tipo confirmado pelos dados e ordem pelos jogos
-- ———————————————————————————————————————————————————————————————

create or replace function public.api_stage_info(p_season_id uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('name', k.name, 'kind', k.kind, 'order', k.ord) order by k.ord), '[]'::jsonb)
  from (
    select st.name,
      case
        when exists (select 1 from public.groups g where g.stage_id = st.id) then 'groups'
        when st.kind in ('knockout', 'playoff')
          and exists (select 1 from public.standings x where x.stage_id = st.id) then 'league'
        else st.kind
      end as kind,
      (row_number() over (
        order by (select min(m.kickoff) from public.matches m where m.stage_id = st.id) nulls last, st.sort_order, st.name
      ))::int as ord
    from public.stages st
    where st.season_id = p_season_id
  ) k
$$;

-- Épocas com dados (jogos ou classificação): a mostrada por omissão primeiro, depois da mais recente.
create or replace function public.api_competition_seasons(p_competition_id uuid, p_shown uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('label', s.label, 'current', s.id = p_shown)
    order by s.id = public.api_display_season(p_competition_id) desc, s.start_date desc nulls last, s.label desc), '[]'::jsonb)
  from public.seasons s
  where s.competition_id = p_competition_id
    and (exists (select 1 from public.matches m where m.season_id = s.id)
      or exists (select 1 from public.standings x where x.season_id = s.id))
$$;

-- ———————————————————————————————————————————————————————————————
-- Página da competição, com época escolhida (null = a época mostrada por omissão)
-- ———————————————————————————————————————————————————————————————

drop function if exists public.api_competition_page(text);

create or replace function public.api_competition_page(p_slug text, p_season_label text default null)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with comp as (
    select c.id, c.association_id,
      case when p_season_label is null then public.api_display_season(c.id)
        else (select s.id from public.seasons s where s.competition_id = c.id and s.label = p_season_label) end as season_id
    from public.competitions c
    where c.slug = p_slug and c.active
  ),
  picked as (
    select m.id, m.kickoff, coalesce(m.fetched_at, m.updated_at) as fetched_at
    from public.matches m join comp on m.season_id = comp.season_id
  )
  select jsonb_build_object(
    'competition', public.api_competition(comp.id),
    'association', (
      select jsonb_build_object('slug', a.slug, 'name', a.name, 'shortName', a.short_name, 'region', a.region, 'officialUrl', a.official_url)
      from public.associations a where a.id = comp.association_id
    ),
    'seasonLabel', (select s.label from public.seasons s where s.id = comp.season_id),
    'seasons', public.api_competition_seasons(comp.id, comp.season_id),
    'stages', case when comp.season_id is null then '[]'::jsonb else public.api_stage_info(comp.season_id) end,
    'standings', case when comp.season_id is null then '[]'::jsonb else public.api_standings_all(comp.season_id) end,
    'matches', coalesce((select jsonb_agg(public.api_match(p.id) order by p.kickoff nulls last, p.id) from picked p), '[]'::jsonb),
    -- Hora da página: o dado mais recente entre jogos e classificação.
    'updatedAt', public.api_ts(greatest(
      (select max(p.fetched_at) from picked p),
      (select max(x.updated_at) from public.standings x where x.season_id = comp.season_id)
    ))
  )
  from comp
  -- Uma época pedida que a competição não tem: nada (a página diz «não encontrada»).
  where p_season_label is null or comp.season_id is not null
$$;

-- ———————————————————————————————————————————————————————————————
-- Jogador num ranking: ligação só para fichas de fontes licenciadas
-- ———————————————————————————————————————————————————————————————

create or replace function public.api_ranking_player(p_player_id uuid, p_name text)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select case
    when p_player_id is not null then (
      select jsonb_build_object('id', p.id, 'slug', case when p.community_created then null else p.slug end, 'name', p.name, 'shortName', p.short_name)
      from public.players p where p.id = p_player_id
    )
    when nullif(trim(p_name), '') is not null then
      jsonb_build_object('id', 'nome-' || md5(lower(trim(p_name))), 'slug', null, 'name', trim(p_name), 'shortName', null)
  end
$$;

-- ———————————————————————————————————————————————————————————————
-- Ingredientes da época, agora com os eventos dos rankings
-- ———————————————————————————————————————————————————————————————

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
    -- Eventos que alimentam os rankings (marcadores, assistências, cartões). Fichas criadas pela
    -- comunidade aparecem sem ligação (não têm página, secção 11); fichas escondidas ficam sem nome,
    -- e o jogo deixa de contar para os rankings (os eventos já não explicam o resultado).
    'rankingEvents', coalesce((
      select jsonb_agg(jsonb_build_object(
        'm', ms.idx, 'type', e.type, 'side', e.side, 'cancelled', e.cancelled,
        'player', public.api_ranking_player(e.player_id, e.player_name),
        'assist', public.api_ranking_player(e.assist_player_id, e.assist_name)
      ) order by ms.idx, e.minute nulls last, e.id)
      from public.match_events e join ms on ms.id = e.match_id
      where e.type in ('goal', 'own_goal', 'penalty_goal', 'yellow_card', 'second_yellow', 'red_card')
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
-- Permissões
-- ———————————————————————————————————————————————————————————————

revoke execute on function
  public.api_standings_view(uuid, uuid, uuid, text),
  public.api_standings_all(uuid),
  public.api_stage_info(uuid),
  public.api_competition_seasons(uuid, uuid),
  public.api_competition_page(text, text),
  public.api_ranking_player(uuid, text)
from public, anon, authenticated;

grant execute on function
  public.api_standings_view(uuid, uuid, uuid, text),
  public.api_standings_all(uuid),
  public.api_stage_info(uuid),
  public.api_competition_seasons(uuid, uuid),
  public.api_competition_page(text, text),
  public.api_ranking_player(uuid, text)
to anon, authenticated, service_role;
