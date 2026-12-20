-- Relvado — ingestão (secção 8.2 e 8.3).
-- Fornecedor → worker → validação (Zod, no worker) → normalização (adaptador) → ESTAS funções → Postgres.
--
-- Princípios:
-- - Idempotente: repetir a mesma sincronização não cria duplicados (chaves externas e chaves únicas).
-- - Uma fonte PRIMÁRIA por competição cria jogos e equipas. As SECUNDÁRIAS só se ligam ao que já
--   existe (nunca criam duplicados); o que não conseguem ligar fica registado para revisão.
-- - Cada fonte guarda a sua última observação de cada jogo (match_source_state). O jogo mostrado
--   resulta de regras por grupo de campos (resolve_match) e das correções manuais, que a
--   sincronização seguinte não apaga. Resultados finais diferentes entre fontes ficam em source_conflicts.
-- - Só o service_role (worker) executa estas funções.

alter table public.competitions add column if not exists area text;
-- Quando o estado do jogo mudou pela última vez (ex.: terminou): o worker pede a classificação depois disto.
alter table public.matches add column if not exists status_changed_at timestamptz;

-- ———————————————————————————————————————————————————————————————
-- Tabelas
-- ———————————————————————————————————————————————————————————————

-- Fontes de cada competição. A primária cria; a secundária completa (ex.: eventos e onzes).
create table public.competition_sources (
  competition_id uuid not null references public.competitions (id) on delete cascade,
  source public.data_source not null,
  role text not null check (role in ('primary', 'secondary')),
  external_id text not null,
  -- Época como o fornecedor a pede (ex.: «2026»), quando difere da nossa («2026/27»).
  season_param text,
  active boolean not null default true,
  linked_at timestamptz not null default now(),
  primary key (competition_id, source),
  unique (source, external_id)
);
create unique index competition_sources_one_primary on public.competition_sources (competition_id) where role = 'primary';

-- Prioridade por grupo de campos (1 = mais forte). Ajustável sem mudar código.
create table public.source_settings (
  source public.data_source primary key,
  -- Estado, minuto e resultado.
  live_priority int not null,
  -- Data e hora, estádio e árbitro.
  schedule_priority int not null,
  updated_at timestamptz not null default now()
);
insert into public.source_settings (source, live_priority, schedule_priority) values
  ('highlightly', 1, 2),
  ('football-data.org', 2, 1),
  ('api-football', 3, 3),
  ('clube', 4, 4),
  ('comunidade', 5, 5),
  ('manual', 0, 0);

-- Última observação de cada fonte para cada jogo.
create table public.match_source_state (
  match_id uuid not null references public.matches (id) on delete cascade,
  source public.data_source not null,
  external_id text not null,
  status text not null check (status in (
    'scheduled', 'time_tbd', 'first_half', 'half_time', 'second_half', 'in_progress', 'extra_time', 'break',
    'penalties', 'finished', 'postponed', 'suspended', 'interrupted', 'abandoned', 'cancelled', 'walkover',
    'awarded', 'unknown'
  )),
  raw_status text,
  minute int,
  added_time int,
  home_score int,
  away_score int,
  ht_home int,
  ht_away int,
  pen_home int,
  pen_away int,
  decided_by text,
  winner text,
  kickoff timestamptz,
  kickoff_time_known boolean not null default true,
  venue_name text,
  referee_name text,
  source_updated_at timestamptz,
  fetched_at timestamptz not null,
  -- Quando esta fonte mudou o estado do jogo (ex.: deu-o por terminado).
  status_changed_at timestamptz,
  -- Planeamento do worker: quando se pediram o detalhe (eventos) e os onzes desta fonte.
  detail_fetched_at timestamptz,
  -- Golos (não anulados) nos eventos do último detalhe: se o resultado subir, falta pedir eventos.
  detail_goals int,
  -- O detalhe guardado já é o do jogo terminado: não se volta a pedir (regra do plano gratuito).
  detail_final boolean not null default false,
  lineups_fetched_at timestamptz,
  lineups_confirmed boolean not null default false,
  primary key (match_id, source)
);

-- Observações de fontes secundárias que não se conseguiram ligar a um jogo existente.
create table public.unlinked_observations (
  source public.data_source not null,
  external_id text not null,
  competition_id uuid references public.competitions (id) on delete cascade,
  payload jsonb not null,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  primary key (source, external_id)
);

-- ———————————————————————————————————————————————————————————————
-- Utilitários
-- ———————————————————————————————————————————————————————————————

create or replace function public.slugify(value text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select trim(both '-' from regexp_replace(lower(extensions.unaccent('extensions.unaccent'::regdictionary, coalesce(value, ''))), '[^a-z0-9]+', '-', 'g'))
$$;

-- Slug livre numa tabela com coluna «slug» (base, base-2, base-3…).
create or replace function public.unique_slug(p_table regclass, p_base text)
returns text
language plpgsql
set search_path = ''
as $$
declare
  v_base text := coalesce(nullif(left(public.slugify(p_base), 80), ''), 'sem-nome');
  v_slug text := v_base;
  v_n int := 1;
  v_exists boolean;
begin
  loop
    execute format('select exists (select 1 from %s where slug = $1)', p_table) into v_exists using v_slug;
    exit when not v_exists;
    v_n := v_n + 1;
    v_slug := v_base || '-' || v_n;
  end loop;
  return v_slug;
end;
$$;

-- Ordem de progressão de um jogo, para nunca recuar de estado por causa de outra fonte.
create or replace function public.status_rank(p_status text)
returns int
language sql
immutable
parallel safe
set search_path = ''
as $$
  select case p_status
    when 'scheduled' then 0
    when 'time_tbd' then 0
    when 'postponed' then 1
    when 'cancelled' then 1
    when 'first_half' then 2
    when 'in_progress' then 2
    when 'half_time' then 3
    when 'suspended' then 3
    when 'interrupted' then 3
    when 'second_half' then 4
    when 'break' then 5
    when 'extra_time' then 6
    when 'penalties' then 7
    when 'abandoned' then 8
    when 'finished' then 9
    when 'awarded' then 9
    when 'walkover' then 9
    else -1
  end
$$;

create or replace function public.clamp_int(p_value int, p_min int, p_max int)
returns int
language sql
immutable
parallel safe
set search_path = ''
as $$
  select case when p_value is null then null else least(greatest(p_value, p_min), p_max) end
$$;

-- ———————————————————————————————————————————————————————————————
-- Catálogo e ligação às fontes
-- ———————————————————————————————————————————————————————————————

-- Competições e associações do catálogo (src/config/competicoes.ts). Não mexe em «active».
create or replace function public.upsert_catalog(p_competitions jsonb, p_associations jsonb default '[]'::jsonb)
returns int
language plpgsql
set search_path = ''
as $$
declare
  v_item jsonb;
  v_count int := 0;
begin
  for v_item in select * from jsonb_array_elements(coalesce(p_associations, '[]'::jsonb)) loop
    insert into public.associations (slug, name, short_name, region)
    values (v_item ->> 'slug', v_item ->> 'name', v_item ->> 'shortName', v_item ->> 'region')
    on conflict (slug) do update
      set name = excluded.name, short_name = excluded.short_name, region = excluded.region;
  end loop;

  for v_item in select * from jsonb_array_elements(coalesce(p_competitions, '[]'::jsonb)) loop
    insert into public.competitions (slug, name, short_name, scope, type, tier, gender, age_group, minors, sort_order, area, association_id)
    values (
      v_item ->> 'slug', v_item ->> 'name', v_item ->> 'shortName', v_item ->> 'scope', v_item ->> 'type',
      (v_item ->> 'tier')::int, coalesce(v_item ->> 'gender', 'm'), coalesce(v_item ->> 'ageGroup', 'senior'),
      coalesce((v_item ->> 'minors')::boolean, false), coalesce((v_item ->> 'sortOrder')::int, 1000), v_item ->> 'area',
      (select a.id from public.associations a where a.slug = v_item ->> 'associationSlug')
    )
    on conflict (slug) do update
      set name = excluded.name, short_name = excluded.short_name, scope = excluded.scope, type = excluded.type,
          tier = excluded.tier, gender = excluded.gender, age_group = excluded.age_group, minors = excluded.minors,
          sort_order = excluded.sort_order, area = excluded.area, association_id = excluded.association_id;
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

-- Liga uma competição nossa a uma competição de um fornecedor (ID obtido da API, nunca de memória).
create or replace function public.link_competition(p_slug text, p_source text, p_external_id text, p_role text, p_season_param text default null)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_competition uuid;
begin
  select id into v_competition from public.competitions where slug = p_slug;
  if v_competition is null then
    raise exception 'Competição desconhecida: %', p_slug using errcode = 'no_data_found';
  end if;
  insert into public.competition_sources (competition_id, source, role, external_id, season_param)
  values (v_competition, p_source::public.data_source, p_role, p_external_id, p_season_param)
  on conflict (competition_id, source) do update
    set role = excluded.role, external_id = excluded.external_id,
        season_param = coalesce(excluded.season_param, public.competition_sources.season_param), active = true;
  insert into public.external_ids (entity_type, entity_id, source, external_id)
  values ('competition', v_competition, p_source::public.data_source, p_external_id)
  on conflict (entity_type, source, external_id) do nothing;
  update public.competitions set active = true where id = v_competition and not active;
end;
$$;

create or replace function public.ingest_season(p_competition_id uuid, p_label text)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if p_label is null or p_label = '' then
    select id into v_id from public.seasons where competition_id = p_competition_id and is_current;
    return v_id;
  end if;
  insert into public.seasons (competition_id, label) values (p_competition_id, p_label)
  on conflict (competition_id, label) do nothing;
  select id into v_id from public.seasons where competition_id = p_competition_id and label = p_label;
  return v_id;
end;
$$;

-- Época atual de uma competição (uma só por competição).
create or replace function public.set_current_season(p_slug text, p_label text, p_start date default null, p_end date default null)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_competition uuid;
  v_season uuid;
begin
  select id into v_competition from public.competitions where slug = p_slug;
  if v_competition is null or p_label is null or p_label = '' then
    return null;
  end if;
  v_season := public.ingest_season(v_competition, p_label);
  update public.seasons
    set is_current = (id = v_season),
        start_date = case when id = v_season then coalesce(p_start, start_date) else start_date end,
        end_date = case when id = v_season then coalesce(p_end, end_date) else end_date end
  where competition_id = v_competition and (is_current or id = v_season);
  return v_season;
end;
$$;

create or replace function public.ingest_stage(p_season_id uuid, p_name text)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_id uuid;
  v_kind text;
begin
  if p_season_id is null or p_name is null or p_name = '' then
    return null;
  end if;
  v_kind := case
    when p_name ilike 'fase regular%' or p_name ilike 'fase de liga%' or p_name ilike 'liga%' then 'league'
    when p_name ilike 'fase de grupos%' or p_name ilike 'grupo%' then 'groups'
    when p_name ilike 'play-off%' or p_name ilike 'playoff%' then 'playoff'
    else 'knockout'
  end;
  insert into public.stages (season_id, name, kind) values (p_season_id, p_name, v_kind)
  on conflict (season_id, name) do nothing;
  select id into v_id from public.stages where season_id = p_season_id and name = p_name;
  return v_id;
end;
$$;

create or replace function public.ingest_group(p_stage_id uuid, p_name text)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if p_stage_id is null or p_name is null or p_name = '' then
    return null;
  end if;
  insert into public.groups (stage_id, name) values (p_stage_id, p_name)
  on conflict (stage_id, name) do nothing;
  select id into v_id from public.groups where stage_id = p_stage_id and name = p_name;
  return v_id;
end;
$$;

-- Equipa vinda da fonte PRIMÁRIA: encontra pelo ID externo ou cria. O nome curto é único e inequívoco.
create or replace function public.ingest_team(p_source text, p_team jsonb)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_external text := p_team -> 'ref' ->> 'id';
  v_name text := nullif(trim(p_team ->> 'name'), '');
  v_short text := coalesce(nullif(trim(p_team ->> 'shortName'), ''), nullif(trim(p_team ->> 'name'), ''));
  v_tla text := nullif(trim(p_team ->> 'tla'), '');
  v_id uuid;
  v_candidate text;
  v_n int := 1;
begin
  if v_external is null or v_name is null then
    raise exception 'Equipa sem identificador ou sem nome' using errcode = 'invalid_parameter_value';
  end if;
  select entity_id into v_id from public.external_ids
  where entity_type = 'team' and source = p_source::public.data_source and external_id = v_external;
  if v_id is not null then
    update public.teams set tla = coalesce(tla, v_tla) where id = v_id and tla is null and v_tla is not null;
    return v_id;
  end if;

  v_candidate := v_short;
  while exists (select 1 from public.teams where short_name = v_candidate) loop
    v_n := v_n + 1;
    v_candidate := case
      when v_n = 2 and v_tla is not null then v_short || ' (' || v_tla || ')'
      when v_n <= 3 and v_name <> v_short then v_name
      else v_short || ' ' || v_n
    end;
  end loop;

  insert into public.teams (slug, name, short_name, tla, aliases)
  values (
    public.unique_slug('public.teams', v_short),
    v_name,
    v_candidate,
    v_tla,
    array(select distinct x from unnest(array[v_name, v_short]) as x where x is not null and x <> v_candidate)
  )
  returning id into v_id;

  insert into public.external_ids (entity_type, entity_id, source, external_id)
  values ('team', v_id, p_source::public.data_source, v_external);
  return v_id;
end;
$$;

-- Liga uma equipa de uma fonte SECUNDÁRIA a uma equipa que já existe (nunca cria).
create or replace function public.link_team(p_source text, p_external_id text, p_team_id uuid, p_name text)
returns boolean
language plpgsql
set search_path = ''
as $$
begin
  if p_external_id is null or p_team_id is null then
    return false;
  end if;
  -- A mesma equipa não pode ter dois IDs diferentes na mesma fonte.
  if exists (
    select 1 from public.external_ids
    where entity_type = 'team' and source = p_source::public.data_source and entity_id = p_team_id and external_id <> p_external_id
  ) then
    return false;
  end if;
  insert into public.external_ids (entity_type, entity_id, source, external_id)
  values ('team', p_team_id, p_source::public.data_source, p_external_id)
  on conflict (entity_type, source, external_id) do nothing;
  -- O nome desta fonte ajuda a pesquisa e a próxima ligação.
  if p_name is not null and p_name <> '' then
    update public.teams
      set aliases = array_append(aliases, p_name)
    where id = p_team_id and p_name <> name and p_name <> short_name and not (p_name = any (aliases));
  end if;
  return true;
end;
$$;

create or replace function public.ingest_player(p_source text, p_external_id text, p_name text)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if p_external_id is null or p_external_id = '' or p_name is null or trim(p_name) = '' then
    return null;
  end if;
  select entity_id into v_id from public.external_ids
  where entity_type = 'player' and source = p_source::public.data_source and external_id = p_external_id;
  if v_id is not null then
    return v_id;
  end if;
  insert into public.players (slug, name) values (public.unique_slug('public.players', p_name), trim(p_name))
  returning id into v_id;
  insert into public.external_ids (entity_type, entity_id, source, external_id)
  values ('player', v_id, p_source::public.data_source, p_external_id);
  return v_id;
end;
$$;

create or replace function public.ingest_venue(p_name text)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if p_name is null or trim(p_name) = '' then
    return null;
  end if;
  select id into v_id from public.venues where lower(name) = lower(trim(p_name)) limit 1;
  if v_id is null then
    insert into public.venues (name) values (trim(p_name)) returning id into v_id;
  end if;
  return v_id;
end;
$$;

create or replace function public.ingest_referee(p_name text)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if p_name is null or trim(p_name) = '' then
    return null;
  end if;
  select id into v_id from public.referees where lower(name) = lower(trim(p_name)) limit 1;
  if v_id is null then
    insert into public.referees (slug, name) values (public.unique_slug('public.referees', p_name), trim(p_name)) returning id into v_id;
  end if;
  return v_id;
end;
$$;

-- ———————————————————————————————————————————————————————————————
-- Resolução: que valor mostrar quando há várias fontes
-- ———————————————————————————————————————————————————————————————
--
-- Resultado (estado, minuto, golos, penáltis, vencedor):
--   1. Se alguma fonte deu o jogo como terminado, escolhe-se entre essas, pela prioridade.
--   2. Senão, entre as observações frescas (últimos 20 min), a mais avançada: estado, depois
--      número de golos, depois minuto; em empate, a prioridade. Assim uma fonte com atraso nunca
--      faz o jogo recuar, e um golo visto por qualquer fonte aparece logo.
--   3. Sem observações frescas, a mais recente.
-- Data e hora: a fonte com a hora confirmada e maior prioridade de calendário.
-- Correções manuais ativas aplicam-se no fim e ganham a tudo.
-- Hora mostrada («atualizado há…»): a observação mais recente que confirma o estado escolhido.

create or replace function public.resolve_match(p_match_id uuid, p_now timestamptz default now())
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  v_old public.matches%rowtype;
  v_live record;
  v_sched_kickoff timestamptz;
  v_sched_known boolean;
  v_info record;
  v_confirmed_at timestamptz;
  v_status text;
  v_minute int;
  v_added int;
  v_home int;
  v_away int;
  v_ht_home int;
  v_ht_away int;
  v_pen_home int;
  v_pen_away int;
  v_decided text;
  v_winner text;
  v_kickoff timestamptz;
  v_time_known boolean;
  v_note text;
  v_source text;
  v_override record;
  v_overridden boolean := false;
  v_changed boolean;
begin
  select * into v_old from public.matches where id = p_match_id for update;
  if not found then
    return false;
  end if;

  select o.*, ss.live_priority into v_live
  from public.match_source_state o
  join public.source_settings ss on ss.source = o.source
  where o.match_id = p_match_id and public.status_rank(o.status) = 9
  order by ss.live_priority, o.fetched_at desc
  limit 1;

  if not found then
    select o.*, ss.live_priority into v_live
    from public.match_source_state o
    join public.source_settings ss on ss.source = o.source
    where o.match_id = p_match_id and o.fetched_at >= p_now - interval '20 minutes'
    order by public.status_rank(o.status) desc, coalesce(o.home_score + o.away_score, -1) desc,
             coalesce(o.minute, -1) desc, coalesce(o.added_time, -1) desc, ss.live_priority, o.fetched_at desc
    limit 1;
  end if;

  if not found then
    select o.*, ss.live_priority into v_live
    from public.match_source_state o
    join public.source_settings ss on ss.source = o.source
    where o.match_id = p_match_id
    order by o.fetched_at desc, ss.live_priority
    limit 1;
    if not found then
      return false;
    end if;
  end if;

  select o.kickoff, o.kickoff_time_known into v_sched_kickoff, v_sched_known
  from public.match_source_state o
  join public.source_settings ss on ss.source = o.source
  where o.match_id = p_match_id and o.kickoff is not null
  order by o.kickoff_time_known desc, ss.schedule_priority, o.fetched_at desc
  limit 1;

  select
    (select o.venue_name from public.match_source_state o join public.source_settings ss on ss.source = o.source
      where o.match_id = p_match_id and o.venue_name is not null order by ss.schedule_priority limit 1) as venue_name,
    (select o.referee_name from public.match_source_state o join public.source_settings ss on ss.source = o.source
      where o.match_id = p_match_id and o.referee_name is not null order by ss.schedule_priority limit 1) as referee_name
  into v_info;

  select max(o.fetched_at) into v_confirmed_at
  from public.match_source_state o
  where o.match_id = p_match_id
    and o.status = v_live.status
    and o.home_score is not distinct from v_live.home_score
    and o.away_score is not distinct from v_live.away_score;

  v_status := v_live.status;
  v_minute := public.clamp_int(v_live.minute, 0, 130);
  v_added := public.clamp_int(v_live.added_time, 0, 30);
  v_home := v_live.home_score;
  v_away := v_live.away_score;
  v_ht_home := v_live.ht_home;
  v_ht_away := v_live.ht_away;
  v_pen_home := v_live.pen_home;
  v_pen_away := v_live.pen_away;
  v_decided := v_live.decided_by;
  v_winner := v_live.winner;
  v_kickoff := coalesce(v_sched_kickoff, v_old.kickoff);
  v_time_known := coalesce(v_sched_known, v_old.kickoff_time_known);
  v_note := v_old.note;
  v_source := v_live.source;

  -- Correções manuais (secção 5.12): a sincronização seguinte não as apaga.
  for v_override in
    select field, value from public.manual_overrides
    where entity_type = 'match' and entity_id = p_match_id and active
  loop
    v_overridden := v_overridden or v_override.field in ('status', 'home_score', 'away_score', 'pen_home', 'pen_away', 'winner', 'decided_by');
    case v_override.field
      when 'status' then v_status := v_override.value #>> '{}';
      when 'home_score' then v_home := (v_override.value #>> '{}')::int;
      when 'away_score' then v_away := (v_override.value #>> '{}')::int;
      when 'ht_home' then v_ht_home := (v_override.value #>> '{}')::int;
      when 'ht_away' then v_ht_away := (v_override.value #>> '{}')::int;
      when 'pen_home' then v_pen_home := (v_override.value #>> '{}')::int;
      when 'pen_away' then v_pen_away := (v_override.value #>> '{}')::int;
      when 'winner' then v_winner := v_override.value #>> '{}';
      when 'decided_by' then v_decided := v_override.value #>> '{}';
      when 'kickoff' then v_kickoff := (v_override.value #>> '{}')::timestamptz;
      when 'note' then v_note := v_override.value #>> '{}';
      else null;
    end case;
  end loop;
  if v_overridden then
    v_source := 'manual';
  end if;

  -- Resultados finais diferentes entre fontes: regista uma vez cada par de valores.
  if public.status_rank(v_live.status) = 9 then
    insert into public.source_conflicts (entity_type, entity_id, field, kept_source, kept_value, other_source, other_value)
    select 'match', p_match_id, 'resultado', v_live.source,
           jsonb_build_array(v_live.home_score, v_live.away_score, v_live.pen_home, v_live.pen_away),
           o.source, jsonb_build_array(o.home_score, o.away_score, o.pen_home, o.pen_away)
    from public.match_source_state o
    where o.match_id = p_match_id and o.source <> v_live.source and public.status_rank(o.status) = 9
      and (o.home_score, o.away_score, o.pen_home, o.pen_away)
          is distinct from (v_live.home_score, v_live.away_score, v_live.pen_home, v_live.pen_away)
      and not exists (
        select 1 from public.source_conflicts c
        where c.entity_type = 'match' and c.entity_id = p_match_id and c.field = 'resultado'
          and ((c.kept_source = v_live.source and c.other_source = o.source
                and c.kept_value = jsonb_build_array(v_live.home_score, v_live.away_score, v_live.pen_home, v_live.pen_away)
                and c.other_value = jsonb_build_array(o.home_score, o.away_score, o.pen_home, o.pen_away))
            or (c.kept_source = o.source and c.other_source = v_live.source
                and c.kept_value = jsonb_build_array(o.home_score, o.away_score, o.pen_home, o.pen_away)
                and c.other_value = jsonb_build_array(v_live.home_score, v_live.away_score, v_live.pen_home, v_live.pen_away)))
      );
  end if;

  -- Resultado sempre aos pares (as duas equipas ou nenhuma).
  if v_home is null or v_away is null then
    v_home := null;
    v_away := null;
  end if;
  if v_pen_home is null or v_pen_away is null then
    v_pen_home := null;
    v_pen_away := null;
  end if;
  if v_decided not in ('regular', 'extra_time', 'penalties', 'awarded') then
    v_decided := null;
  end if;

  update public.matches m
    set status = v_status, minute = v_minute, added_time = v_added,
        home_score = v_home, away_score = v_away, ht_home = v_ht_home, ht_away = v_ht_away,
        pen_home = v_pen_home, pen_away = v_pen_away, decided_by = v_decided, winner = v_winner,
        kickoff = v_kickoff, kickoff_time_known = v_time_known, note = v_note,
        status_changed_at = case when m.status is distinct from v_status or m.status_changed_at is null then p_now else m.status_changed_at end,
        venue_id = coalesce(public.ingest_venue(v_info.venue_name), m.venue_id),
        referee_id = coalesce(public.ingest_referee(v_info.referee_name), m.referee_id),
        source = v_source::public.data_source,
        source_updated_at = v_live.source_updated_at,
        fetched_at = coalesce(v_confirmed_at, v_live.fetched_at)
  where m.id = p_match_id
    and (m.status, m.minute, m.added_time, m.home_score, m.away_score, m.ht_home, m.ht_away, m.pen_home, m.pen_away,
         m.decided_by, m.winner, m.kickoff, m.kickoff_time_known, m.note, m.source::text, m.source_updated_at, m.fetched_at)
        is distinct from
        (v_status, v_minute, v_added, v_home, v_away, v_ht_home, v_ht_away, v_pen_home, v_pen_away,
         v_decided, v_winner, v_kickoff, v_time_known, v_note, v_source, v_live.source_updated_at, coalesce(v_confirmed_at, v_live.fetched_at));
  get diagnostics v_changed = row_count;

  -- «Mudou» para quem vê: estado, minuto, resultado ou hora (o resto é só frescura).
  return (v_old.status, v_old.minute, v_old.added_time, v_old.home_score, v_old.away_score, v_old.ht_home, v_old.ht_away,
          v_old.pen_home, v_old.pen_away, v_old.winner, v_old.kickoff)
         is distinct from
         (v_status, v_minute, v_added, v_home, v_away, v_ht_home, v_ht_away, v_pen_home, v_pen_away, v_winner, v_kickoff);
end;
$$;

-- ———————————————————————————————————————————————————————————————
-- Jogos
-- ———————————————————————————————————————————————————————————————

create or replace function public.upsert_observation(p_match_id uuid, p_source text, p_match jsonb, p_fetched_at timestamptz)
returns void
language plpgsql
set search_path = ''
as $$
begin
  insert into public.match_source_state as s (
    match_id, source, external_id, status, raw_status, minute, added_time,
    home_score, away_score, ht_home, ht_away, pen_home, pen_away, decided_by, winner,
    kickoff, kickoff_time_known, venue_name, referee_name, source_updated_at, fetched_at, status_changed_at
  ) values (
    p_match_id, p_source::public.data_source, p_match -> 'ref' ->> 'id', coalesce(p_match ->> 'status', 'unknown'), p_match ->> 'rawStatus',
    (p_match ->> 'minute')::int, (p_match ->> 'addedTime')::int,
    (p_match -> 'score' ->> 'home')::int, (p_match -> 'score' ->> 'away')::int,
    (p_match -> 'halfTime' ->> 'home')::int, (p_match -> 'halfTime' ->> 'away')::int,
    (p_match -> 'penalties' ->> 'home')::int, (p_match -> 'penalties' ->> 'away')::int,
    p_match ->> 'decidedBy', p_match ->> 'winner',
    (p_match ->> 'kickoff')::timestamptz, coalesce((p_match ->> 'kickoffTimeKnown')::boolean, true),
    p_match ->> 'venue', p_match ->> 'referee', (p_match ->> 'sourceUpdatedAt')::timestamptz, p_fetched_at, p_fetched_at
  )
  on conflict (match_id, source) do update set
    external_id = excluded.external_id, status = excluded.status, raw_status = excluded.raw_status,
    minute = excluded.minute, added_time = excluded.added_time,
    home_score = excluded.home_score, away_score = excluded.away_score,
    ht_home = excluded.ht_home, ht_away = excluded.ht_away, pen_home = excluded.pen_home, pen_away = excluded.pen_away,
    decided_by = excluded.decided_by, winner = excluded.winner,
    kickoff = excluded.kickoff, kickoff_time_known = excluded.kickoff_time_known,
    venue_name = coalesce(excluded.venue_name, s.venue_name), referee_name = coalesce(excluded.referee_name, s.referee_name),
    source_updated_at = excluded.source_updated_at, fetched_at = excluded.fetched_at,
    status_changed_at = case when s.status is distinct from excluded.status then excluded.fetched_at else s.status_changed_at end
  -- Uma resposta mais antiga do que a guardada nunca a substitui.
  where s.fetched_at <= excluded.fetched_at;
end;
$$;

-- Liga um jogo de uma fonte secundária a um jogo existente. Devolve null se não houver um candidato claro.
-- Equipas já ligadas a esta fonte: procura o mesmo jogo (±36 h). Equipas por ligar: só jogos à mesma hora
-- (±90 min) e com nomes parecidos nas duas equipas; se houver dois candidatos próximos, não arrisca.
create or replace function public.link_secondary_match(p_source text, p_competition_id uuid, p_match jsonb)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_home uuid;
  v_away uuid;
  v_kickoff timestamptz := (p_match ->> 'kickoff')::timestamptz;
  v_home_name text := public.normalize_search(coalesce(p_match -> 'home' ->> 'name', ''));
  v_away_name text := public.normalize_search(coalesce(p_match -> 'away' ->> 'name', ''));
  v_row record;
  v_best record;
  v_second_total numeric;
  v_n int := 0;
begin
  select entity_id into v_home from public.external_ids
  where entity_type = 'team' and source = p_source::public.data_source and external_id = p_match -> 'home' -> 'ref' ->> 'id';
  select entity_id into v_away from public.external_ids
  where entity_type = 'team' and source = p_source::public.data_source and external_id = p_match -> 'away' -> 'ref' ->> 'id';

  for v_row in
    with candidates as (
      select m.id, m.home_team_id, m.away_team_id, m.kickoff, th.search_text as home_text, ta.search_text as away_text
      from public.matches m
      join public.seasons s on s.id = m.season_id
      join public.teams th on th.id = m.home_team_id
      join public.teams ta on ta.id = m.away_team_id
      where s.competition_id = p_competition_id
        and not exists (
          select 1 from public.external_ids e
          where e.entity_type = 'match' and e.entity_id = m.id and e.source = p_source::public.data_source
        )
        and (v_home is null or m.home_team_id = v_home)
        and (v_away is null or m.away_team_id = v_away)
        and (
          (v_home is not null and v_away is not null
            and (m.kickoff is null or v_kickoff is null or abs(extract(epoch from m.kickoff - v_kickoff)) <= 36 * 3600))
          or (v_kickoff is not null and m.kickoff is not null and abs(extract(epoch from m.kickoff - v_kickoff)) <= 90 * 60)
        )
    ),
    scored as (
      select c.*,
        case when v_home is not null then 1.0
             else greatest(extensions.word_similarity(v_home_name, c.home_text), extensions.word_similarity(c.home_text, v_home_name)) end as sim_home,
        case when v_away is not null then 1.0
             else greatest(extensions.word_similarity(v_away_name, c.away_text), extensions.word_similarity(c.away_text, v_away_name)) end as sim_away,
        coalesce(abs(extract(epoch from c.kickoff - v_kickoff)), 0) as distance
      from candidates c
    )
    select sc.*, sc.sim_home + sc.sim_away as total
    from scored sc
    where least(sc.sim_home, sc.sim_away) >= 0.4
    order by sc.sim_home + sc.sim_away desc, sc.distance
    limit 2
  loop
    v_n := v_n + 1;
    if v_n = 1 then
      v_best := v_row;
    else
      v_second_total := v_row.total;
    end if;
  end loop;

  if v_n = 0 then
    return null;
  end if;
  -- Dois candidatos quase tão bons: fica para revisão em vez de arriscar uma ligação errada.
  if v_second_total is not null and v_second_total >= v_best.total - 0.3 then
    return null;
  end if;

  insert into public.external_ids (entity_type, entity_id, source, external_id)
  values ('match', v_best.id, p_source::public.data_source, p_match -> 'ref' ->> 'id')
  on conflict (entity_type, source, external_id) do nothing;
  perform public.link_team(p_source, p_match -> 'home' -> 'ref' ->> 'id', v_best.home_team_id, p_match -> 'home' ->> 'name');
  perform public.link_team(p_source, p_match -> 'away' -> 'ref' ->> 'id', v_best.away_team_id, p_match -> 'away' ->> 'name');
  return v_best.id;
end;
$$;

-- Grava uma lista de jogos de uma fonte (resultado de um pedido). Devolve um resumo.
-- Cada jogo é tratado à parte: um jogo com dados inválidos não impede os outros.
create or replace function public.ingest_matches(p_source text, p_competition_slug text, p_matches jsonb, p_fetched_at timestamptz default now())
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_competition uuid;
  v_role text;
  v_item jsonb;
  v_match uuid;
  v_season uuid;
  v_stage uuid;
  v_group uuid;
  v_home uuid;
  v_away uuid;
  v_external text;
  v_kickoff timestamptz;
  v_created int := 0;
  v_seen int := 0;
  v_changed uuid[] := '{}';
  v_unlinked jsonb := '[]'::jsonb;
  v_errors jsonb := '[]'::jsonb;
  v_slug_base text;
begin
  select c.id, cs.role into v_competition, v_role
  from public.competitions c
  join public.competition_sources cs on cs.competition_id = c.id and cs.source = p_source::public.data_source and cs.active
  where c.slug = p_competition_slug;
  if v_competition is null then
    raise exception 'A fonte % não está ligada à competição %', p_source, p_competition_slug using errcode = 'no_data_found';
  end if;

  for v_item in select * from jsonb_array_elements(coalesce(p_matches, '[]'::jsonb)) loop
    v_external := v_item -> 'ref' ->> 'id';
    begin
      if v_external is null then
        raise exception 'Jogo sem identificador';
      end if;
      v_seen := v_seen + 1;
      select entity_id into v_match from public.external_ids
      where entity_type = 'match' and source = p_source::public.data_source and external_id = v_external;

      if v_role = 'primary' then
        v_season := public.ingest_season(v_competition, v_item ->> 'seasonLabel');
        if v_season is null then
          raise exception 'Época desconhecida';
        end if;
        v_home := public.ingest_team(p_source, v_item -> 'home');
        v_away := public.ingest_team(p_source, v_item -> 'away');
        if v_home = v_away then
          raise exception 'Equipa da casa igual à de fora';
        end if;
        v_stage := public.ingest_stage(v_season, v_item ->> 'stage');
        v_group := public.ingest_group(v_stage, v_item ->> 'group');
        v_kickoff := (v_item ->> 'kickoff')::timestamptz;

        if v_match is null then
          select t1.slug || '-' || t2.slug into v_slug_base from public.teams t1, public.teams t2 where t1.id = v_home and t2.id = v_away;
          insert into public.matches (
            slug, season_id, stage_id, group_id, round, matchday, kickoff, kickoff_time_known, status,
            home_team_id, away_team_id, source, fetched_at
          ) values (
            public.unique_slug('public.matches', v_slug_base || '-' || coalesce(to_char(v_kickoff at time zone 'Europe/Lisbon', 'YYYY-MM-DD'), 'por-marcar')),
            v_season, v_stage, v_group, v_item ->> 'round', (v_item ->> 'matchday')::int, v_kickoff,
            coalesce((v_item ->> 'kickoffTimeKnown')::boolean, true), coalesce(v_item ->> 'status', 'unknown'),
            v_home, v_away, p_source::public.data_source, p_fetched_at
          ) returning id into v_match;
          insert into public.external_ids (entity_type, entity_id, source, external_id)
          values ('match', v_match, p_source::public.data_source, v_external);
          v_created := v_created + 1;
          v_changed := array_append(v_changed, v_match);
        else
          -- Dados de estrutura vêm da fonte primária (equipas por definir numa eliminatória, jornada, fase).
          update public.matches
            set season_id = v_season, stage_id = v_stage, group_id = v_group,
                round = coalesce(v_item ->> 'round', round), matchday = coalesce((v_item ->> 'matchday')::int, matchday),
                home_team_id = v_home, away_team_id = v_away
          where id = v_match
            and (season_id, stage_id, group_id, round, matchday, home_team_id, away_team_id)
                is distinct from (v_season, v_stage, v_group, coalesce(v_item ->> 'round', round),
                                  coalesce((v_item ->> 'matchday')::int, matchday), v_home, v_away);
        end if;
      elsif v_match is null then
        v_match := public.link_secondary_match(p_source, v_competition, v_item);
        if v_match is null then
          insert into public.unlinked_observations (source, external_id, competition_id, payload, last_seen_at)
          values (p_source::public.data_source, v_external, v_competition, v_item, p_fetched_at)
          on conflict (source, external_id) do update set payload = excluded.payload, last_seen_at = excluded.last_seen_at;
          v_unlinked := v_unlinked || jsonb_build_array(jsonb_build_object(
            'externalId', v_external, 'home', v_item -> 'home' ->> 'name', 'away', v_item -> 'away' ->> 'name', 'kickoff', v_item ->> 'kickoff'));
          continue;
        end if;
        delete from public.unlinked_observations where source = p_source::public.data_source and external_id = v_external;
      end if;

      perform public.upsert_observation(v_match, p_source, v_item, p_fetched_at);
      if public.resolve_match(v_match, p_fetched_at) and not (v_match = any (v_changed)) then
        v_changed := array_append(v_changed, v_match);
      end if;
    exception when others then
      v_errors := v_errors || jsonb_build_array(jsonb_build_object('externalId', v_external, 'error', sqlerrm));
    end;
  end loop;

  return jsonb_build_object(
    'seen', v_seen,
    'created', v_created,
    'changed', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', m.id, 'slug', m.slug, 'kickoff', m.kickoff, 'status', m.status,
        'homeScore', m.home_score, 'awayScore', m.away_score, 'version', m.version,
        'homeTeam', (select t.slug from public.teams t where t.id = m.home_team_id),
        'awayTeam', (select t.slug from public.teams t where t.id = m.away_team_id))), '[]'::jsonb)
      from public.matches m where m.id = any (v_changed)),
    'unlinked', v_unlinked,
    'errors', v_errors
  );
end;
$$;

-- ———————————————————————————————————————————————————————————————
-- Detalhe do jogo: eventos e onzes
-- ———————————————————————————————————————————————————————————————

create or replace function public.event_period(p_type text, p_minute int)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select case
    when p_type in ('shootout_scored', 'shootout_missed') then 'penalties'
    when p_minute is null then null
    when p_minute <= 45 then 'first_half'
    when p_minute <= 90 then 'second_half'
    else 'extra_time'
  end
$$;

create or replace function public.ingest_match_detail(p_source text, p_external_match_id text, p_detail jsonb, p_fetched_at timestamptz default now())
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_match uuid;
  v_season uuid;
  v_minors boolean;
  v_event jsonb;
  v_keys text[] := '{}';
  v_existing text[];
  v_paired text[] := '{}';
  v_old record;
  v_pair text;
  v_events int := 0;
  v_cancelled int := 0;
  v_corrected int := 0;
  v_lineup jsonb;
  v_lineup_id uuid;
  v_player jsonb;
  v_lineups int := 0;
  v_all_confirmed boolean := true;
  v_goals int;
begin
  select e.entity_id into v_match from public.external_ids e
  where e.entity_type = 'match' and e.source = p_source::public.data_source and e.external_id = p_external_match_id;
  if v_match is null then
    return jsonb_build_object('skipped', 'jogo desconhecido');
  end if;
  select m.season_id, c.minors into v_season, v_minors
  from public.matches m join public.seasons s on s.id = m.season_id join public.competitions c on c.id = s.competition_id
  where m.id = v_match;
  -- Formação (secção 11): só resultados e classificações de equipas.
  if v_minors then
    return jsonb_build_object('skipped', 'competição de formação');
  end if;

  if jsonb_typeof(p_detail -> 'events') = 'array' then
    select coalesce(array_agg(event_key), '{}') into v_existing
    from public.match_events where match_id = v_match and source = p_source::public.data_source;

    for v_event in select * from jsonb_array_elements(p_detail -> 'events') loop
      v_keys := array_append(v_keys, v_event ->> 'key');
      insert into public.match_events as me (
        match_id, event_key, type, side, minute, added_time, period,
        player_id, player_name, assist_player_id, assist_name, player_out_id, player_out_name,
        detail, cancelled, source
      ) values (
        v_match, v_event ->> 'key', v_event ->> 'type', v_event ->> 'side',
        (v_event ->> 'minute')::int, (v_event ->> 'addedTime')::int,
        public.event_period(v_event ->> 'type', (v_event ->> 'minute')::int),
        public.ingest_player(p_source, v_event -> 'player' -> 'ref' ->> 'id', v_event -> 'player' ->> 'name'),
        v_event -> 'player' ->> 'name',
        public.ingest_player(p_source, v_event -> 'assist' -> 'ref' ->> 'id', v_event -> 'assist' ->> 'name'),
        v_event -> 'assist' ->> 'name',
        public.ingest_player(p_source, v_event -> 'playerOut' -> 'ref' ->> 'id', v_event -> 'playerOut' ->> 'name'),
        v_event -> 'playerOut' ->> 'name',
        v_event ->> 'detail', coalesce((v_event ->> 'cancelled')::boolean, false), p_source::public.data_source
      )
      on conflict (match_id, event_key) do update set
        type = excluded.type, side = excluded.side, minute = excluded.minute, added_time = excluded.added_time,
        period = excluded.period, player_id = excluded.player_id, player_name = excluded.player_name,
        assist_player_id = excluded.assist_player_id, assist_name = excluded.assist_name,
        player_out_id = excluded.player_out_id, player_out_name = excluded.player_out_name,
        detail = excluded.detail, cancelled = excluded.cancelled, source = excluded.source
      where (me.type, me.side, me.minute, me.added_time, me.player_name, me.assist_name, me.player_out_name, me.detail, me.cancelled)
            is distinct from
            (excluded.type, excluded.side, excluded.minute, excluded.added_time, excluded.player_name, excluded.assist_name,
             excluded.player_out_name, excluded.detail, excluded.cancelled);
      v_events := v_events + 1;
    end loop;

    -- Correção de minuto: a chave inclui o minuto, por isso um evento corrigido chega com chave nova.
    -- Se um evento desapareceu e chegou um novo do mesmo tipo, lado e jogador, a menos de 5 minutos,
    -- é o mesmo evento: apaga-se o antigo em vez de o mostrar como anulado.
    for v_old in
      select me.id, me.type, me.side, me.player_name, coalesce(me.minute, 0) + coalesce(me.added_time, 0) as t
      from public.match_events me
      where me.match_id = v_match and me.source = p_source::public.data_source and not me.cancelled
        and not (me.event_key = any (v_keys))
      order by me.minute, me.added_time
    loop
      select n.event_key into v_pair
      from public.match_events n
      where n.match_id = v_match and n.source = p_source::public.data_source
        and n.event_key = any (v_keys) and not (n.event_key = any (v_existing)) and not (n.event_key = any (v_paired))
        and n.type = v_old.type and n.side = v_old.side and n.player_name is not distinct from v_old.player_name
        and abs(coalesce(n.minute, 0) + coalesce(n.added_time, 0) - v_old.t) <= 5
      order by abs(coalesce(n.minute, 0) + coalesce(n.added_time, 0) - v_old.t)
      limit 1;
      if found then
        delete from public.match_events where id = v_old.id;
        v_paired := array_append(v_paired, v_pair);
        v_corrected := v_corrected + 1;
      end if;
    end loop;

    -- Um evento que a fonte deixou de listar (ex.: golo retirado pelo VAR) fica, mas anulado.
    update public.match_events
      set cancelled = true
    where match_id = v_match and source = p_source::public.data_source and not cancelled and not (event_key = any (v_keys));
    get diagnostics v_cancelled = row_count;

    select count(*) into v_goals from public.match_events
    where match_id = v_match and source = p_source::public.data_source and not cancelled
      and type in ('goal', 'own_goal', 'penalty_goal');

    update public.match_source_state
      set detail_fetched_at = p_fetched_at, detail_goals = v_goals,
          detail_final = coalesce(public.status_rank(p_detail -> 'match' ->> 'status') = 9, false)
    where match_id = v_match and source = p_source::public.data_source;
  end if;

  if jsonb_typeof(p_detail -> 'lineups') = 'array' then
    for v_lineup in select * from jsonb_array_elements(p_detail -> 'lineups') loop
      v_all_confirmed := v_all_confirmed and coalesce((v_lineup ->> 'confirmed')::boolean, false);
      insert into public.lineups (match_id, side, status, formation, coach_name, source, updated_at)
      values (
        v_match, v_lineup ->> 'side',
        case when coalesce((v_lineup ->> 'confirmed')::boolean, false) then 'confirmado' else 'provavel' end,
        v_lineup ->> 'formation', v_lineup ->> 'coach', p_source::public.data_source, p_fetched_at
      )
      on conflict (match_id, side) do update set
        status = excluded.status, formation = excluded.formation, coach_name = excluded.coach_name,
        source = excluded.source, updated_at = excluded.updated_at
      returning id into v_lineup_id;

      -- Um onze é sempre uma fotografia completa: substitui-se.
      delete from public.lineup_players where lineup_id = v_lineup_id;
      insert into public.lineup_players (lineup_id, player_id, player_name, shirt_number, position, grid, is_starter, captain)
      select v_lineup_id,
             public.ingest_player(p_source, p -> 'player' -> 'ref' ->> 'id', p -> 'player' ->> 'name'),
             p -> 'player' ->> 'name', (p ->> 'number')::int,
             case when p ->> 'position' in ('G', 'D', 'M', 'A') then p ->> 'position' end,
             p ->> 'grid', starter, coalesce((p ->> 'captain')::boolean, false)
      from (
        select x as p, true as starter from jsonb_array_elements(coalesce(v_lineup -> 'starters', '[]'::jsonb)) x
        union all
        select x, false from jsonb_array_elements(coalesce(v_lineup -> 'substitutes', '[]'::jsonb)) x
      ) lp
      where coalesce(p -> 'player' ->> 'name', '') <> ''
      on conflict do nothing;
      v_lineups := v_lineups + 1;
    end loop;

    update public.match_source_state
      set lineups_fetched_at = p_fetched_at, lineups_confirmed = v_all_confirmed and v_lineups >= 2
    where match_id = v_match and source = p_source::public.data_source;
  end if;

  perform public.refresh_coverage(v_season);

  return jsonb_build_object('matchId', v_match, 'events', v_events, 'cancelled', v_cancelled, 'corrected', v_corrected, 'lineups', v_lineups);
end;
$$;

-- ———————————————————————————————————————————————————————————————
-- Classificações (só da fonte primária)
-- ———————————————————————————————————————————————————————————————

create or replace function public.ingest_standings(p_source text, p_competition_slug text, p_tables jsonb, p_fetched_at timestamptz default now())
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_competition uuid;
  v_role text;
  v_table jsonb;
  v_row jsonb;
  v_season uuid;
  v_stage uuid;
  v_group uuid;
  v_kind text;
  v_team uuid;
  v_teams uuid[];
  v_rows int := 0;
  v_tables int := 0;
begin
  select c.id, cs.role into v_competition, v_role
  from public.competitions c
  join public.competition_sources cs on cs.competition_id = c.id and cs.source = p_source::public.data_source and cs.active
  where c.slug = p_competition_slug;
  if v_competition is null then
    raise exception 'A fonte % não está ligada à competição %', p_source, p_competition_slug using errcode = 'no_data_found';
  end if;
  if v_role <> 'primary' then
    return jsonb_build_object('skipped', 'fonte secundária');
  end if;

  for v_table in select * from jsonb_array_elements(coalesce(p_tables, '[]'::jsonb)) loop
    v_season := public.ingest_season(v_competition, v_table ->> 'seasonLabel');
    if v_season is null then
      continue;
    end if;
    v_stage := public.ingest_stage(v_season, v_table ->> 'stage');
    v_group := public.ingest_group(v_stage, v_table ->> 'group');
    v_kind := coalesce(v_table ->> 'type', 'total');
    v_teams := '{}';
    for v_row in select * from jsonb_array_elements(coalesce(v_table -> 'rows', '[]'::jsonb)) loop
      v_team := public.ingest_team(p_source, v_row -> 'team');
      v_teams := array_append(v_teams, v_team);
      insert into public.standings as st (
        season_id, stage_id, group_id, kind, team_id, position, played, won, drawn, lost,
        goals_for, goals_against, points, form, computed, source, updated_at
      ) values (
        v_season, v_stage, v_group, v_kind, v_team, (v_row ->> 'position')::int, (v_row ->> 'played')::int,
        (v_row ->> 'won')::int, (v_row ->> 'drawn')::int, (v_row ->> 'lost')::int,
        (v_row ->> 'goalsFor')::int, (v_row ->> 'goalsAgainst')::int, (v_row ->> 'points')::int,
        case when jsonb_typeof(v_row -> 'form') = 'array' then array(select jsonb_array_elements_text(v_row -> 'form')) end,
        false, p_source::public.data_source, p_fetched_at
      )
      on conflict (season_id, stage_id, group_id, kind, team_id) do update set
        position = excluded.position, played = excluded.played, won = excluded.won, drawn = excluded.drawn,
        lost = excluded.lost, goals_for = excluded.goals_for, goals_against = excluded.goals_against,
        points = excluded.points, form = excluded.form, computed = false, source = excluded.source,
        updated_at = excluded.updated_at;
      v_rows := v_rows + 1;
    end loop;
    -- Equipas que saíram desta tabela (ex.: grupo corrigido pela fonte).
    delete from public.standings
    where season_id = v_season and stage_id is not distinct from v_stage and group_id is not distinct from v_group
      and kind = v_kind and not (team_id = any (v_teams));
    v_tables := v_tables + 1;
  end loop;
  return jsonb_build_object('tables', v_tables, 'rows', v_rows);
end;
$$;

-- ———————————————————————————————————————————————————————————————
-- Nível de cobertura medido (decisão D6): o que chegou de facto nos jogos terminados
-- ———————————————————————————————————————————————————————————————

create or replace function public.refresh_coverage(p_season_id uuid)
returns text
language plpgsql
set search_path = ''
as $$
declare
  v_total int;
  v_events int;
  v_lineups int;
  v_stats int;
  v_level text;
begin
  if p_season_id is null then
    return null;
  end if;
  with recent as (
    select m.id from public.matches m
    where m.season_id = p_season_id and public.status_rank(m.status) = 9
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
    else 'D'
  end;
  update public.seasons set coverage_level = v_level, coverage_checked_at = now()
  where id = p_season_id and coverage_level is distinct from v_level;
  return v_level;
end;
$$;

-- ———————————————————————————————————————————————————————————————
-- Operação do worker: contexto para planear, registo de tarefas e de pedidos
-- ———————————————————————————————————————————————————————————————

create or replace function public.ingest_context(p_now timestamptz default now())
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'now', p_now,
    'competitions', coalesce((
      select jsonb_agg(jsonb_build_object(
        'slug', c.slug,
        'type', c.type,
        'minors', c.minors,
        'currentSeason', (select s.label from public.seasons s where s.competition_id = c.id and s.is_current),
        'sources', (select jsonb_agg(jsonb_build_object('source', cs.source, 'role', cs.role, 'externalId', cs.external_id, 'seasonParam', cs.season_param) order by cs.role)
                    from public.competition_sources cs where cs.competition_id = c.id and cs.active)
      ) order by c.sort_order)
      from public.competitions c
      where exists (select 1 from public.competition_sources cs where cs.competition_id = c.id and cs.active)
    ), '[]'::jsonb),
    'matches', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', m.id,
        'slug', m.slug,
        'competitionSlug', c.slug,
        'kickoff', m.kickoff,
        'status', m.status,
        'homeScore', m.home_score,
        'awayScore', m.away_score,
        'fetchedAt', m.fetched_at,
        'statusChangedAt', m.status_changed_at,
        'sources', (select jsonb_agg(jsonb_build_object(
            'source', o.source, 'externalId', o.external_id, 'status', o.status, 'fetchedAt', o.fetched_at,
            'statusChangedAt', o.status_changed_at,
            'homeScore', o.home_score, 'awayScore', o.away_score,
            'detailFetchedAt', o.detail_fetched_at, 'detailGoals', o.detail_goals, 'detailFinal', o.detail_final,
            'lineupsFetchedAt', o.lineups_fetched_at, 'lineupsConfirmed', o.lineups_confirmed))
          from public.match_source_state o where o.match_id = m.id)
      ) order by m.kickoff)
      from public.matches m
      join public.seasons s on s.id = m.season_id
      join public.competitions c on c.id = s.competition_id
      where exists (select 1 from public.competition_sources cs where cs.competition_id = c.id and cs.active)
        and (
          (m.kickoff between p_now - interval '30 hours' and p_now + interval '8 days')
          or (public.status_rank(m.status) between 2 and 7)
        )
    ), '[]'::jsonb),
    'lastRuns', coalesce((
      select jsonb_object_agg(j.kind, j.last_ok)
      from (
        select kind, max(finished_at) as last_ok from public.sync_jobs
        where status = 'ok' and started_at > p_now - interval '8 days'
        group by kind
      ) j
    ), '{}'::jsonb),
    'lastErrors', coalesce((
      select jsonb_object_agg(j.kind, j.last_error)
      from (
        select kind, max(finished_at) as last_error from public.sync_jobs
        where status = 'error' and started_at > p_now - interval '1 day'
        group by kind
      ) j
    ), '{}'::jsonb),
    'quota', coalesce((
      select jsonb_object_agg(q.source, q.used) from public.api_quota_counters q where q.day = (p_now at time zone 'UTC')::date
    ), '{}'::jsonb)
  )
$$;

-- A hora vem do worker (o mesmo relógio que usa para planear); por omissão, a da base de dados.
create or replace function public.job_start(p_kind text, p_at timestamptz default now())
returns uuid
language sql
set search_path = ''
as $$
  insert into public.sync_jobs (kind, status, started_at) values (p_kind, 'running', p_at) returning id
$$;

create or replace function public.job_finish(p_id uuid, p_status text, p_details jsonb default null, p_error text default null, p_at timestamptz default now())
returns void
language sql
set search_path = ''
as $$
  update public.sync_jobs
    set status = p_status, details = p_details, error = left(p_error, 2000), finished_at = p_at
  where id = p_id
$$;

create or replace function public.record_api_usage(p_items jsonb)
returns int
language sql
set search_path = ''
as $$
  with ins as (
    insert into public.api_usage (source, path, status, priority, at, duration_ms, quota_headers)
    select (x ->> 'source')::public.data_source, left(x ->> 'path', 500), (x ->> 'status')::int, x ->> 'priority',
           coalesce((x ->> 'at')::timestamptz, now()), (x ->> 'durationMs')::int, x -> 'quotaHeaders'
    from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) x
    returning 1
  )
  select count(*)::int from ins
$$;

-- Limpeza: registos de operação antigos não crescem para sempre.
create or replace function public.prune_operations(p_keep_days int default 30)
returns void
language sql
set search_path = ''
as $$
  delete from public.api_usage where at < now() - make_interval(days => p_keep_days);
  delete from public.sync_jobs where started_at < now() - make_interval(days => p_keep_days);
  delete from public.api_quota_counters where day < current_date - p_keep_days;
$$;

-- ———————————————————————————————————————————————————————————————
-- Segurança dos objetos novos (o Supabase dá tudo a anon/authenticated por omissão)
-- ———————————————————————————————————————————————————————————————

alter table public.competition_sources enable row level security;
alter table public.source_settings enable row level security;
alter table public.match_source_state enable row level security;
alter table public.unlinked_observations enable row level security;
revoke all on public.competition_sources, public.source_settings, public.match_source_state, public.unlinked_observations
  from anon, authenticated;
grant all on public.competition_sources, public.source_settings, public.match_source_state, public.unlinked_observations
  to service_role;

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on all functions in schema public to service_role;
-- Reabre só o que o browser precisa (as mesmas da migração de segurança).
grant execute on function public.search_entities(text, int) to anon, authenticated;
grant execute on function public.normalize_search(text) to anon, authenticated;
grant execute on function public.current_app_role() to authenticated;
grant execute on function public.is_staff() to authenticated;
