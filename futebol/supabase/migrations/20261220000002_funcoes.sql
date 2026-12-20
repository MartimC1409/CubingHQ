-- Relvado — funções de domínio: pesquisa, regras da comunidade, bloqueio de tarefas e quota diária.

-- ———————————————————————————————————————————————————————————————
-- Pesquisa tolerante a acentos e gralhas («guimaraes», «Benfca»)
-- ———————————————————————————————————————————————————————————————

create or replace function public.teams_search_text()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.search_text := public.normalize_search(concat_ws(' ', new.name, new.short_name, new.tla, new.city, new.company_name,
    array_to_string(new.aliases, ' '), array_to_string(new.former_names, ' ')));
  return new;
end;
$$;
create trigger teams_search before insert or update on public.teams for each row execute function public.teams_search_text();

create or replace function public.players_search_text()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.search_text := public.normalize_search(concat_ws(' ', new.name, new.short_name));
  return new;
end;
$$;
create trigger players_search before insert or update on public.players for each row execute function public.players_search_text();

create or replace function public.competitions_search_text()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.search_text := public.normalize_search(concat_ws(' ', new.name, new.short_name));
  return new;
end;
$$;
create trigger competitions_search before insert or update on public.competitions for each row execute function public.competitions_search_text();

create index teams_search_idx on public.teams using gin (search_text extensions.gin_trgm_ops);
create index players_search_idx on public.players using gin (search_text extensions.gin_trgm_ops);
create index competitions_search_idx on public.competitions using gin (search_text extensions.gin_trgm_ops);

-- Corre com os privilégios de quem chama: as regras RLS (ex.: fichas escondidas) aplicam-se.
create or replace function public.search_entities(p_query text, p_limit int default 20)
returns table (entity_type text, entity_id uuid, slug text, name text, score real)
language sql
stable
security invoker
set search_path = ''
as $$
  with q as (select public.normalize_search(p_query) as t),
  candidates as (
    select 'team'::text as entity_type, x.id, x.slug, x.name, x.search_text from public.teams x
    union all
    select 'player', x.id, x.slug, x.name, x.search_text from public.players x
    union all
    select 'competition', x.id, x.slug, x.name, x.search_text from public.competitions x
  ),
  scored as (
    select c.entity_type, c.id, c.slug, c.name,
      case
        when c.search_text = q.t then 1.0
        when c.search_text like q.t || '%' then 0.95
        when (' ' || c.search_text) like '% ' || q.t || '%' then 0.9
        else extensions.word_similarity(q.t, c.search_text)
      end::real as score
    from candidates c, q
    where char_length(q.t) >= 2
  )
  select s.entity_type, s.id, s.slug, s.name, s.score
  from scored s
  where s.score >= 0.5
  order by s.score desc, char_length(s.name), s.name
  limit least(greatest(coalesce(p_limit, 20), 1), 50)
$$;

-- ———————————————————————————————————————————————————————————————
-- Fichas criadas pela comunidade: sem rating, sem percentis (secção 11)
-- ———————————————————————————————————————————————————————————————

create or replace function public.enforce_community_player_limits()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_community boolean;
begin
  if new.player_id is null then
    return new;
  end if;
  select p.community_created into v_community from public.players p where p.id = new.player_id;
  if coalesce(v_community, false) then
    if tg_table_name = 'player_percentiles' then
      raise exception 'Sem percentis para fichas criadas pela comunidade' using errcode = 'check_violation';
    end if;
    if tg_table_name = 'player_match_stats' and new.rating is not null then
      raise exception 'Sem rating para fichas criadas pela comunidade' using errcode = 'check_violation';
    end if;
  end if;
  return new;
end;
$$;
create trigger player_match_stats_community before insert or update on public.player_match_stats
  for each row execute function public.enforce_community_player_limits();
create trigger player_percentiles_community before insert or update on public.player_percentiles
  for each row execute function public.enforce_community_player_limits();

-- ———————————————————————————————————————————————————————————————
-- Papéis (verificados sempre na base de dados, nunca no browser)
-- ———————————————————————————————————————————————————————————————

create or replace function public.current_app_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select p.role from public.profiles p where p.id = (select auth.uid())), 'anon')
$$;

create or replace function public.is_staff()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.current_app_role() in ('moderator', 'admin')
$$;

-- ———————————————————————————————————————————————————————————————
-- Operação: bloqueio contra tarefas duplicadas e quota diária atómica
-- ———————————————————————————————————————————————————————————————

create or replace function public.acquire_job_lock(p_key text, p_holder text, p_ttl_seconds int)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  v_ok boolean;
begin
  insert into public.job_locks as l (key, holder, locked_until)
  values (p_key, p_holder, now() + make_interval(secs => p_ttl_seconds))
  on conflict (key) do update
    set holder = excluded.holder, locked_until = excluded.locked_until
    where l.locked_until < now() or l.holder = excluded.holder
  returning true into v_ok;
  return coalesce(v_ok, false);
end;
$$;

create or replace function public.release_job_lock(p_key text, p_holder text)
returns void
language sql
set search_path = ''
as $$
  delete from public.job_locks where key = p_key and holder = p_holder
$$;

-- Reserva um pedido só se, depois dele, ainda sobrarem «p_floor» pedidos para prioridades mais altas.
create or replace function public.reserve_api_quota(p_source text, p_day date, p_limit int, p_floor int)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  v_used int;
begin
  insert into public.api_quota_counters as c (source, day, used)
  values (p_source::public.data_source, p_day, 1)
  on conflict (source, day) do update
    set used = c.used + 1
    where p_limit - (c.used + 1) >= p_floor
  returning used into v_used;
  if v_used is null then
    return false;
  end if;
  -- Primeira reserva do dia: confirma também o limite.
  if p_limit - v_used < p_floor then
    delete from public.api_quota_counters where source = p_source and day = p_day and used = 1;
    return false;
  end if;
  return true;
end;
$$;
