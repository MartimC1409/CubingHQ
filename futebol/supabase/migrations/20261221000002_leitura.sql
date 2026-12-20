-- Relvado — leitura (secção 8.2: Postgres → cache/API → browser).
--
-- Cada página pede UM documento JSON a uma destas funções, já no formato do modelo de domínio
-- (src/domain/types.ts); o repositório da app (src/data/supabase.ts) valida-o com Zod.
--
-- Regras:
-- - Executam com as permissões de quem lê (security invoker): o RLS aplica-se. Uma ficha de jogador
--   escondida (pedido de remoção aceite) não aparece.
-- - Só competições ativas (as que têm fonte). As outras ficam escondidas, prontas a ativar.
-- - Desconhecido é null, nunca 0. Cada dado leva origem e hora.
-- - Competições de formação (menores): só resultados e classificações de equipas (secção 11).
-- - Qualquer pessoa com a chave publicável pode chamar estas funções diretamente: os parâmetros
--   têm limites (intervalos de datas, texto da pesquisa) para não servirem para despejar a base de dados.

-- ———————————————————————————————————————————————————————————————
-- Origem das competições: o browser pode saber de que fonte vêm os dados (regra 6),
-- mas não os identificadores externos nem os parâmetros de cada fornecedor.
-- ———————————————————————————————————————————————————————————————

grant select (competition_id, source, role, active, linked_at) on public.competition_sources to anon, authenticated;
create policy "leitura publica" on public.competition_sources for select to anon, authenticated using (active);

-- ———————————————————————————————————————————————————————————————
-- Nível de cobertura medido (secção 3.3), afinado
-- ———————————————————————————————————————————————————————————————

-- Mede só os jogos desde o primeiro jogo terminado com detalhe (eventos ou onzes): antes disso a
-- competição tinha menos fontes, e os jogos antigos sem eventos baixariam o nível de uma competição
-- que hoje os tem.
-- «D – Comunidade» é o nível dos distritais: uma competição com fornecedor nunca desce abaixo de C.
create or replace function public.refresh_coverage(p_season_id uuid)
returns text
language plpgsql
set search_path = ''
as $$
declare
  v_scope text;
  v_since timestamptz;
  v_total int;
  v_events int;
  v_lineups int;
  v_stats int;
  v_level text;
begin
  if p_season_id is null then
    return null;
  end if;
  select c.scope into v_scope
  from public.seasons s join public.competitions c on c.id = s.competition_id
  where s.id = p_season_id;
  select min(m.kickoff) into v_since
  from public.matches m
  where m.season_id = p_season_id and public.status_rank(m.status) = 9
    and (exists (select 1 from public.match_events e where e.match_id = m.id)
      or exists (select 1 from public.lineups l where l.match_id = m.id));

  with recent as (
    select m.id from public.matches m
    where m.season_id = p_season_id and public.status_rank(m.status) = 9
      and (v_since is null or m.kickoff >= v_since)
    order by m.kickoff desc nulls last
    limit 40
  )
  select count(*),
         count(*) filter (where exists (select 1 from public.match_events e where e.match_id = r.id)),
         count(*) filter (where exists (select 1 from public.lineups l where l.match_id = r.id)),
         count(*) filter (where exists (select 1 from public.team_match_stats t where t.match_id = r.id))
  into v_total, v_events, v_lineups, v_stats
  from recent r;

  if v_total = 0 then
    return null;
  end if;
  v_level := case
    when v_stats * 2 >= v_total and v_lineups * 2 >= v_total and v_events * 2 >= v_total then 'A'
    when v_lineups * 2 >= v_total and v_events * 2 >= v_total then 'B'
    when v_events * 2 >= v_total then 'C'
    when v_scope = 'distrital' then 'D'
    else 'C'
  end;
  update public.seasons set coverage_level = v_level, coverage_checked_at = now()
  where id = p_season_id and coverage_level is distinct from v_level;
  return v_level;
end;
$$;

-- ———————————————————————————————————————————————————————————————
-- Peças (usadas pelas funções de página)
-- ———————————————————————————————————————————————————————————————

-- Datas sempre em UTC e no mesmo formato do JavaScript (toISOString): comparáveis como texto.
create or replace function public.api_ts(p_value timestamptz)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select to_char(p_value at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
$$;

-- Nível mostrado: o medido; sem medição, C para competições com fornecedor e D para os distritais.
create or replace function public.api_coverage(p_scope text, p_level text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select case
    when p_level is null then case when p_scope = 'distrital' then 'D' else 'C' end
    when p_level = 'D' and p_scope <> 'distrital' then 'C'
    else p_level
  end
$$;

create or replace function public.api_live_status(p_status text)
returns boolean
language sql
immutable
parallel safe
set search_path = ''
as $$
  select p_status in ('first_half', 'half_time', 'second_half', 'in_progress', 'extra_time', 'break', 'penalties')
$$;

create or replace function public.api_finished_status(p_status text)
returns boolean
language sql
immutable
parallel safe
set search_path = ''
as $$
  select p_status in ('finished', 'awarded', 'walkover')
$$;

-- Época mostrada numa competição: a atual; sem atual, a mais recente.
create or replace function public.api_display_season(p_competition_id uuid)
returns uuid
language sql
stable
security invoker
set search_path = ''
as $$
  select s.id from public.seasons s
  where s.competition_id = p_competition_id
  order by s.is_current desc, s.start_date desc nulls last, s.label desc
  limit 1
$$;

create or replace function public.api_competition_ref(p_competition_id uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'id', c.id, 'slug', c.slug, 'name', c.name, 'shortName', c.short_name,
    'area', coalesce(c.area, c.country_code, ''), 'scope', c.scope,
    'coverage', public.api_coverage(c.scope, (
      select s.coverage_level from public.seasons s where s.id = public.api_display_season(c.id)
    ))
  )
  from public.competitions c
  where c.id = p_competition_id
$$;

create or replace function public.api_competition(p_competition_id uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select public.api_competition_ref(c.id) || jsonb_build_object(
    'type', c.type, 'tier', c.tier, 'gender', c.gender, 'ageGroup', c.age_group,
    'associationSlug', a.slug, 'officialUrl', c.official_url, 'sortOrder', c.sort_order,
    'currentSeasonId', public.api_display_season(c.id),
    'provenance', jsonb_build_object(
      'source', coalesce(
        (select cs.source::text from public.competition_sources cs where cs.competition_id = c.id and cs.role = 'primary' and cs.active),
        case when c.scope = 'distrital' then 'comunidade' else 'manual' end
      ),
      'sourceUpdatedAt', null,
      'fetchedAt', public.api_ts(greatest(c.updated_at, (select max(cs.linked_at) from public.competition_sources cs where cs.competition_id = c.id)))
    )
  )
  from public.competitions c
  left join public.associations a on a.id = c.association_id
  where c.id = p_competition_id
$$;

create or replace function public.api_team_ref(p_team_id uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'id', t.id, 'slug', t.slug, 'name', t.name, 'shortName', t.short_name, 'tla', t.tla,
    'colors', case
      when jsonb_typeof(t.colors -> 'primary') = 'string' and jsonb_typeof(t.colors -> 'secondary') = 'string'
        then jsonb_build_object('primary', t.colors ->> 'primary', 'secondary', t.colors ->> 'secondary')
    end
  )
  from public.teams t
  where t.id = p_team_id
$$;

create or replace function public.api_team(p_team_id uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select public.api_team_ref(t.id) || jsonb_build_object(
    'country', t.country_code, 'city', t.city, 'founded', t.founded, 'venue', v.name,
    -- Treinador: o do onze mais recente desta equipa, quando a fonte o indica.
    'coach', (
      select l.coach_name from public.lineups l join public.matches m on m.id = l.match_id
      where l.coach_name is not null
        and ((l.side = 'home' and m.home_team_id = t.id) or (l.side = 'away' and m.away_team_id = t.id))
      order by m.kickoff desc nulls last limit 1
    ),
    'isReserve', t.is_reserve,
    'provenance', jsonb_build_object(
      'source', coalesce((
        select m.source::text from public.matches m
        where m.home_team_id = t.id or m.away_team_id = t.id
        order by m.kickoff desc nulls last limit 1
      ), 'manual'),
      'sourceUpdatedAt', null,
      'fetchedAt', public.api_ts(t.updated_at)
    )
  )
  from public.teams t
  left join public.venues v on v.id = t.venue_id
  where t.id = p_team_id
$$;

-- Jogador de um evento ou de um onze. Com ficha: o nome da ficha (se não estiver escondida).
-- Só com nome (fonte sem identificador): um id estável derivado do nome.
create or replace function public.api_player_ref(p_player_id uuid, p_name text)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select case
    when p_player_id is not null then (
      select jsonb_build_object('id', p.id, 'slug', p.slug, 'name', p.name, 'shortName', p.short_name)
      from public.players p where p.id = p_player_id
    )
    when nullif(trim(p_name), '') is not null then
      jsonb_build_object('id', 'nome-' || md5(lower(trim(p_name))), 'slug', null, 'name', trim(p_name), 'shortName', null)
  end
$$;

create or replace function public.api_match(p_match_id uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'id', m.id, 'slug', m.slug,
    'competition', public.api_competition_ref(c.id),
    'seasonId', s.id, 'seasonLabel', s.label,
    'stage', st.name, 'group', g.name, 'round', m.round, 'matchday', m.matchday,
    'kickoff', public.api_ts(m.kickoff), 'kickoffTimeKnown', m.kickoff_time_known,
    'status', m.status, 'minute', m.minute, 'addedTime', m.added_time,
    'home', public.api_team_ref(m.home_team_id), 'away', public.api_team_ref(m.away_team_id),
    'score', case when m.home_score is not null then jsonb_build_object('home', m.home_score, 'away', m.away_score) end,
    'halfTime', case when m.ht_home is not null and m.ht_away is not null then jsonb_build_object('home', m.ht_home, 'away', m.ht_away) end,
    'penalties', case when m.pen_home is not null then jsonb_build_object('home', m.pen_home, 'away', m.pen_away) end,
    'decidedBy', m.decided_by, 'winner', m.winner,
    -- Agregado de uma eliminatória a duas mãos: só na 2.ª mão e com as duas mãos com resultado.
    'aggregate', (
      select case when count(*) = 2 and bool_and(t.home_score is not null) then jsonb_build_object(
        'home', sum(case when t.home_team_id = m.home_team_id then t.home_score else t.away_score end),
        'away', sum(case when t.home_team_id = m.away_team_id then t.home_score else t.away_score end)
      ) end
      from public.matches t
      where m.tie_id is not null and m.leg = 2 and t.tie_id = m.tie_id
    ),
    'leg', m.leg,
    -- Expulsões: só se conhecem quando há eventos do jogo (sem eventos é desconhecido, não 0).
    'redCards', (
      select case when count(*) > 0 then jsonb_build_object(
        'home', count(*) filter (where e.side = 'home' and e.type in ('red_card', 'second_yellow') and not e.cancelled),
        'away', count(*) filter (where e.side = 'away' and e.type in ('red_card', 'second_yellow') and not e.cancelled)
      ) end
      from public.match_events e where e.match_id = m.id and not c.minors
    ),
    'venue', v.name, 'referee', r.name, 'attendance', m.attendance, 'tvChannels', to_jsonb(m.tv_channels),
    'coverage', public.api_coverage(c.scope, s.coverage_level),
    'trust', m.trust, 'note', m.note,
    'provenance', jsonb_build_object(
      'source', m.source, 'sourceUpdatedAt', public.api_ts(m.source_updated_at),
      'fetchedAt', public.api_ts(coalesce(m.fetched_at, m.updated_at))
    ),
    'version', m.version
  )
  from public.matches m
  join public.seasons s on s.id = m.season_id
  join public.competitions c on c.id = s.competition_id
  left join public.stages st on st.id = m.stage_id
  left join public.groups g on g.id = m.group_id
  left join public.venues v on v.id = m.venue_id
  left join public.referees r on r.id = m.referee_id
  where m.id = p_match_id
$$;

-- Jogador de um onze. Ficha escondida a pedido: fica o lugar no onze, sem o nome.
create or replace function public.api_lineup_player(p_lineup_player_id uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'player', coalesce(
      public.api_player_ref(lp.player_id, lp.player_name),
      jsonb_build_object('id', 'removido-' || lp.id, 'slug', null, 'name', 'Nome removido a pedido', 'shortName', null)
    ),
    'number', lp.shirt_number, 'position', lp.position, 'grid', lp.grid, 'captain', lp.captain,
    'rating', null, 'goals', null, 'yellowCards', null, 'redCards', null, 'subbedInAt', null, 'subbedOutAt', null
  )
  from public.lineup_players lp
  where lp.id = p_lineup_player_id
$$;

-- Uma tabela classificativa (época + fase + grupo), tal como a fonte a deu.
-- As zonas (subida, descida…) não são fixadas no código: ficam vazias até virem de uma fonte.
create or replace function public.api_standings_table(p_season_id uuid, p_stage_id uuid, p_group_id uuid)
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
    'type', 'total',
    'rows', jsonb_agg(jsonb_build_object(
      'position', x.position, 'team', public.api_team_ref(x.team_id),
      'played', x.played, 'won', x.won, 'drawn', x.drawn, 'lost', x.lost,
      'goalsFor', x.goals_for, 'goalsAgainst', x.goals_against, 'goalDifference', x.goals_for - x.goals_against,
      'points', x.points, 'form', to_jsonb(x.form), 'pointsAdjustment', x.points_adjustment, 'note', x.note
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
    and x.group_id is not distinct from p_group_id and x.kind = 'total'
  group by s.id, s.label, s.competition_id
$$;

-- Todas as tabelas de uma época (por ordem de fase e de grupo); com equipa, só as que a incluem.
create or replace function public.api_standings_tables(p_season_id uuid, p_team_id uuid default null)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(jsonb_agg(public.api_standings_table(p_season_id, k.stage_id, k.group_id) order by k.stage_order, k.group_name nulls first), '[]'::jsonb)
  from (
    select distinct x.stage_id, x.group_id, coalesce(st.sort_order, 0) as stage_order, g.name as group_name
    from public.standings x
    left join public.stages st on st.id = x.stage_id
    left join public.groups g on g.id = x.group_id
    where x.season_id = p_season_id and x.kind = 'total'
      and (p_team_id is null or exists (
        select 1 from public.standings y
        where y.season_id = x.season_id and y.stage_id is not distinct from x.stage_id
          and y.group_id is not distinct from x.group_id and y.kind = 'total' and y.team_id = p_team_id
      ))
  ) k
$$;

-- Últimos jogos terminados de uma equipa (competições ativas), do mais recente para o mais antigo.
create or replace function public.api_recent_matches(p_team_id uuid, p_before timestamptz, p_limit int default 5)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(jsonb_agg(public.api_match(r.id) order by r.kickoff desc), '[]'::jsonb)
  from (
    select m.id, m.kickoff
    from public.matches m
    join public.seasons s on s.id = m.season_id
    join public.competitions c on c.id = s.competition_id
    where c.active and (m.home_team_id = p_team_id or m.away_team_id = p_team_id)
      and public.api_finished_status(m.status) and m.home_score is not null
      and m.kickoff is not null and m.kickoff < coalesce(p_before, now())
    order by m.kickoff desc
    limit least(greatest(coalesce(p_limit, 5), 1), 20)
  ) r
$$;

-- ———————————————————————————————————————————————————————————————
-- Páginas
-- ———————————————————————————————————————————————————————————————

create or replace function public.api_competitions()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(jsonb_agg(public.api_competition(c.id) order by c.sort_order, c.name), '[]'::jsonb)
  from public.competitions c
  where c.active
$$;

create or replace function public.api_associations()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'slug', a.slug, 'name', a.name, 'shortName', a.short_name, 'region', a.region, 'officialUrl', a.official_url
  ) order by a.name), '[]'::jsonb)
  from public.associations a
$$;

-- Jogos de um dia (o dia, no fuso de quem vê, chega já convertido em [p_start, p_end) UTC).
-- p_live_from: só para «hoje», inclui jogos de ontem que ainda estão a decorrer.
-- updatedAt: quando o sistema confirmou os dados pela última vez. Com jogos ao vivo, a confirmação
-- MAIS ANTIGA entre eles (nunca se chama «ao vivo» a um resultado com atraso).
create or replace function public.api_matches_for_day(p_start timestamptz, p_end timestamptz, p_live_from timestamptz default null)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_result jsonb;
begin
  if p_start is null or p_end is null or p_end <= p_start or p_end - p_start > interval '50 hours'
     or (p_live_from is not null and (p_live_from > p_start or p_start - p_live_from > interval '50 hours')) then
    raise exception 'Intervalo de datas inválido' using errcode = 'invalid_parameter_value';
  end if;
  with picked as (
    select m.id, m.kickoff, m.status, coalesce(m.fetched_at, m.updated_at) as fetched_at, c.sort_order
    from public.matches m
    join public.seasons s on s.id = m.season_id
    join public.competitions c on c.id = s.competition_id
    where c.active
      and ((m.kickoff >= p_start and m.kickoff < p_end)
        or (p_live_from is not null and m.kickoff >= p_live_from and m.kickoff < p_start and public.api_live_status(m.status)))
  )
  select jsonb_build_object(
    'matches', coalesce((select jsonb_agg(public.api_match(p.id) order by p.sort_order, p.kickoff, p.id) from picked p), '[]'::jsonb),
    'updatedAt', public.api_ts(coalesce(
      (select min(p.fetched_at) from picked p where public.api_live_status(p.status)),
      (select max(p.fetched_at) from picked p)
    ))
  ) into v_result;
  return v_result;
end;
$$;

create or replace function public.api_match_page(p_slug text)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'match', public.api_match(m.id),
    'competition', public.api_competition(c.id),
    'events', case when not c.minors then (
      select jsonb_agg(jsonb_build_object(
        'id', e.id, 'type', e.type, 'side', e.side, 'minute', e.minute, 'addedTime', e.added_time,
        'period', case e.period when 'first_half' then '1H' when 'second_half' then '2H' when 'extra_time' then 'ET' when 'penalties' then 'PEN' end,
        'player', public.api_player_ref(e.player_id, e.player_name),
        'assist', public.api_player_ref(e.assist_player_id, e.assist_name),
        'playerOut', public.api_player_ref(e.player_out_id, e.player_out_name),
        'detail', e.detail, 'cancelled', e.cancelled,
        'provenance', jsonb_build_object('source', e.source, 'sourceUpdatedAt', null, 'fetchedAt', public.api_ts(e.updated_at))
      ) order by case e.period when 'first_half' then 1 when 'second_half' then 2 when 'extra_time' then 3 when 'penalties' then 4 else 5 end,
                 e.minute nulls last, e.added_time nulls first, e.created_at, e.event_key)
      from public.match_events e where e.match_id = m.id
    ) end,
    'lineups', case when not c.minors then (
      select jsonb_agg(jsonb_build_object(
        'side', l.side, 'status', l.status, 'formation', l.formation, 'coach', l.coach_name,
        'starters', coalesce((
          select jsonb_agg(public.api_lineup_player(lp.id) order by
            case lp.position when 'G' then 1 when 'D' then 2 when 'M' then 3 when 'A' then 4 else 5 end, lp.grid, lp.shirt_number, lp.player_name)
          from public.lineup_players lp where lp.lineup_id = l.id and lp.is_starter
        ), '[]'::jsonb),
        'substitutes', coalesce((
          select jsonb_agg(public.api_lineup_player(lp.id) order by lp.shirt_number nulls last, lp.player_name)
          from public.lineup_players lp where lp.lineup_id = l.id and not lp.is_starter
        ), '[]'::jsonb),
        'absences', '[]'::jsonb,
        'provenance', jsonb_build_object('source', l.source, 'sourceUpdatedAt', null, 'fetchedAt', public.api_ts(l.updated_at))
      ) order by case l.side when 'home' then 1 else 2 end)
      from public.lineups l where l.match_id = m.id
    ) end,
    'stats', (
      select jsonb_agg(jsonb_build_object(
        'period', case k.period when 'first_half' then '1H' when 'second_half' then '2H' else 'total' end,
        'home', coalesce((select t.stats from public.team_match_stats t where t.match_id = m.id and t.period = k.period and t.side = 'home'), '{}'::jsonb),
        'away', coalesce((select t.stats from public.team_match_stats t where t.match_id = m.id and t.period = k.period and t.side = 'away'), '{}'::jsonb),
        'provenance', jsonb_build_object('source', k.source, 'sourceUpdatedAt', null, 'fetchedAt', public.api_ts(k.updated_at))
      ) order by case k.period when 'total' then 1 when 'first_half' then 2 else 3 end)
      from (
        select t.period, min(t.source::text) as source, max(t.updated_at) as updated_at
        from public.team_match_stats t where t.match_id = m.id group by t.period
      ) k
    ),
    'standings', (
      select public.api_standings_table(x.season_id, x.stage_id, x.group_id)
      from public.standings x
      where x.season_id = m.season_id and x.kind = 'total' and x.team_id = m.home_team_id
      order by (x.group_id is not distinct from m.group_id) desc, (x.stage_id is not distinct from m.stage_id) desc
      limit 1
    ),
    'headToHead', coalesce((
      select jsonb_agg(public.api_match(h.id) order by h.kickoff desc)
      from (
        select h.id, h.kickoff
        from public.matches h
        join public.seasons hs on hs.id = h.season_id
        join public.competitions hc on hc.id = hs.competition_id
        where hc.active and h.id <> m.id and public.api_finished_status(h.status) and h.home_score is not null
          and ((h.home_team_id = m.home_team_id and h.away_team_id = m.away_team_id)
            or (h.home_team_id = m.away_team_id and h.away_team_id = m.home_team_id))
        order by h.kickoff desc nulls last
        limit 10
      ) h
    ), '[]'::jsonb),
    'form', jsonb_build_object(
      'home', public.api_recent_matches(m.home_team_id, m.kickoff),
      'away', public.api_recent_matches(m.away_team_id, m.kickoff)
    )
  )
  from public.matches m
  join public.seasons s on s.id = m.season_id
  join public.competitions c on c.id = s.competition_id
  where m.slug = p_slug and c.active
$$;

create or replace function public.api_competition_page(p_slug text)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with comp as (
    select c.id, c.association_id, public.api_display_season(c.id) as season_id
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
    'standings', case when comp.season_id is null then '[]'::jsonb else public.api_standings_tables(comp.season_id) end,
    'matches', coalesce((select jsonb_agg(public.api_match(p.id) order by p.kickoff nulls last, p.id) from picked p), '[]'::jsonb),
    -- Hora da página: o dado mais recente entre jogos e classificação.
    'updatedAt', public.api_ts(greatest(
      (select max(p.fetched_at) from picked p),
      (select max(x.updated_at) from public.standings x where x.season_id = comp.season_id)
    ))
  )
  from comp
$$;

create or replace function public.api_team_page(p_slug text)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with team as (
    select t.id, t.parent_team_id from public.teams t where t.slug = p_slug
  ),
  picked as (
    select m.id, m.kickoff, c.id as competition_id, c.sort_order, s.id as season_id, c.minors
    from public.matches m
    join public.seasons s on s.id = m.season_id
    join public.competitions c on c.id = s.competition_id and c.active and s.id = public.api_display_season(c.id)
    join team on m.home_team_id = team.id or m.away_team_id = team.id
  )
  select jsonb_build_object(
    'team', public.api_team(team.id),
    'parent', case when team.parent_team_id is not null then public.api_team(team.parent_team_id) end,
    'competitions', coalesce((
      select jsonb_agg(public.api_competition_ref(k.competition_id) order by k.sort_order)
      from (select distinct p.competition_id, p.sort_order from picked p) k
    ), '[]'::jsonb),
    'matches', coalesce((select jsonb_agg(public.api_match(p.id) order by p.kickoff nulls last, p.id) from picked p), '[]'::jsonb),
    -- Plantel da época mostrada; nunca de competições de formação (secção 11).
    'squad', coalesce((
      select jsonb_agg(jsonb_build_object(
        'player', jsonb_build_object('id', q.id, 'slug', q.slug, 'name', q.name, 'shortName', q.short_name),
        'position', q.position, 'number', q.shirt_number
      ) order by case q.position when 'G' then 1 when 'D' then 2 when 'M' then 3 when 'A' then 4 else 5 end, q.shirt_number nulls last, q.name)
      from (
        select distinct on (p.id) p.id, p.slug, p.name, p.short_name, p.position, sm.shirt_number
        from public.squad_memberships sm
        join public.players p on p.id = sm.player_id
        join public.seasons s on s.id = sm.season_id
        join public.competitions c on c.id = s.competition_id and c.active and not c.minors and s.id = public.api_display_season(c.id)
        where sm.team_id = team.id and sm.left_on is null
        order by p.id, sm.joined_on desc nulls last
      ) q
    ), '[]'::jsonb),
    'standings', coalesce((
      select jsonb_agg(t.tbl order by t.sort_order)
      from (
        select c.sort_order, jsonb_array_elements(public.api_standings_tables(s.id, team.id)) as tbl
        from public.seasons s
        join public.competitions c on c.id = s.competition_id and c.active and s.id = public.api_display_season(c.id)
        where exists (select 1 from public.standings x where x.season_id = s.id and x.team_id = team.id)
      ) t
    ), '[]'::jsonb),
    'form', public.api_recent_matches(team.id, null)
  )
  from team
$$;

-- Pesquisa tolerante (acentos, erros pequenos) com o destino de cada resultado.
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
    -- Jogadores: ainda sem página própria, levam ao plantel da equipa atual (nunca de formação).
    select h.score * 0.98, p.name, jsonb_build_object(
      'type', 'player', 'slug', p.slug, 'name', p.name, 'detail', cur.short_name,
      'href', '/equipa/' || cur.slug || '#plantel', 'score', h.score * 0.98
    )
    from hits h
    join public.players p on p.id = h.entity_id
    join lateral (
      select t.slug, t.short_name
      from public.squad_memberships sm
      join public.teams t on t.id = sm.team_id
      join public.seasons s on s.id = sm.season_id
      join public.competitions c on c.id = s.competition_id and c.active and not c.minors and s.id = public.api_display_season(c.id)
      where sm.player_id = p.id and sm.left_on is null
      order by sm.joined_on desc nulls last
      limit 1
    ) cur on true
    where h.entity_type = 'player'
  ) x
  where x.score >= 0.5
$$;

-- ———————————————————————————————————————————————————————————————
-- Permissões: o browser (anon/authenticated) só executa as funções de leitura.
-- ———————————————————————————————————————————————————————————————

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on all functions in schema public to service_role;

grant execute on function
  public.api_ts(timestamptz),
  public.api_coverage(text, text),
  public.api_live_status(text),
  public.api_finished_status(text),
  public.api_competition_ref(uuid),
  public.api_competition(uuid),
  public.api_team_ref(uuid),
  public.api_team(uuid),
  public.api_player_ref(uuid, text),
  public.api_match(uuid),
  public.api_standings_table(uuid, uuid, uuid),
  public.api_standings_tables(uuid, uuid),
  public.api_recent_matches(uuid, timestamptz, int),
  public.api_lineup_player(uuid),
  public.api_display_season(uuid),
  public.api_competitions(),
  public.api_associations(),
  public.api_matches_for_day(timestamptz, timestamptz, timestamptz),
  public.api_match_page(text),
  public.api_competition_page(text),
  public.api_team_page(text),
  public.api_search(text),
  public.search_entities(text, int),
  public.normalize_search(text)
to anon, authenticated;
grant execute on function public.current_app_role() to authenticated;
grant execute on function public.is_staff() to authenticated;
