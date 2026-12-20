-- Relvado — esquema base (secção 8.4)
-- Regras: datas em UTC (timestamptz); estatísticas desconhecidas ficam NULL ou ausentes, nunca 0;
-- chaves únicas para ingestão idempotente; RLS ativo em TODAS as tabelas do esquema public.
-- Os dados de demonstração nunca entram aqui: a coluna «source» não aceita «demo».

create schema if not exists extensions;
create extension if not exists pg_trgm with schema extensions;
create extension if not exists unaccent with schema extensions;

-- ———————————————————————————————————————————————————————————————
-- Funções utilitárias
-- ———————————————————————————————————————————————————————————————

create or replace function public.normalize_search(value text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select trim(regexp_replace(lower(extensions.unaccent('extensions.unaccent'::regdictionary, coalesce(value, ''))), '[^a-z0-9]+', ' ', 'g'))
$$;

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- Fontes aceites na base de dados real (sem «demo»).
create domain public.data_source as text
  check (value in ('football-data.org', 'highlightly', 'api-football', 'comunidade', 'clube', 'manual'));

-- ———————————————————————————————————————————————————————————————
-- Base
-- ———————————————————————————————————————————————————————————————

create table public.countries (
  code text primary key,
  name text not null
);

create table public.associations (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  short_name text not null,
  region text not null check (region in ('continente', 'acores', 'madeira')),
  official_url text,
  created_at timestamptz not null default now()
);

create table public.competitions (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  short_name text not null,
  country_code text references public.countries (code),
  association_id uuid references public.associations (id),
  scope text not null check (scope in ('portugal', 'distrital', 'internacional')),
  type text not null check (type in ('league', 'cup', 'league_cup', 'supercup', 'friendly')),
  tier int,
  gender text not null default 'm' check (gender in ('m', 'f')),
  age_group text not null default 'senior',
  -- Competição de formação: só resultados e classificações de equipas (secção 11).
  minors boolean not null default false,
  official_url text,
  sort_order int not null default 1000,
  -- Escondida até haver fonte (regra do plano gratuito).
  active boolean not null default false,
  -- Texto normalizado para a pesquisa (mantido por gatilho).
  search_text text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.seasons (
  id uuid primary key default gen_random_uuid(),
  competition_id uuid not null references public.competitions (id) on delete cascade,
  label text not null,
  start_date date,
  end_date date,
  is_current boolean not null default false,
  -- Nível de cobertura medido pela auditoria (secção 3.3), por competição e época.
  coverage_level char(1) check (coverage_level in ('A', 'B', 'C', 'D')),
  coverage_checked_at timestamptz,
  -- Pontos e critérios de desempate desta época (nada fixo no código).
  standings_rules jsonb,
  created_at timestamptz not null default now(),
  unique (competition_id, label)
);

create table public.stages (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references public.seasons (id) on delete cascade,
  name text not null,
  kind text not null check (kind in ('league', 'groups', 'knockout', 'playoff')),
  sort_order int not null default 0,
  carries_points boolean not null default false,
  unique (season_id, name)
);

create table public.groups (
  id uuid primary key default gen_random_uuid(),
  stage_id uuid not null references public.stages (id) on delete cascade,
  name text not null,
  unique (stage_id, name)
);

create table public.venues (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  city text,
  country_code text references public.countries (code),
  capacity int check (capacity is null or capacity > 0)
);

-- ———————————————————————————————————————————————————————————————
-- Pessoas e clubes
-- ———————————————————————————————————————————————————————————————

create table public.teams (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  -- Nome curto inequívoco («Vitória SC» e «Vitória FC» nunca iguais): único.
  short_name text not null unique,
  tla text,
  kind text not null default 'club' check (kind in ('club', 'national')),
  -- Equipa B / sub-23: aponta para a equipa principal.
  parent_team_id uuid references public.teams (id),
  is_reserve boolean not null default false,
  country_code text references public.countries (code),
  city text,
  venue_id uuid references public.venues (id),
  colors jsonb,
  founded int,
  -- Nomes anteriores (clubes que mudaram de nome) e alcunhas (pesquisa e notícias).
  former_names text[] not null default '{}',
  aliases text[] not null default '{}',
  -- SAD separada do clube (ex.: equipa profissional com denominação própria).
  company_name text,
  official_url text,
  search_text text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (parent_team_id is null or parent_team_id <> id)
);

create table public.players (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  short_name text,
  birth_date date,
  nationality text,
  position text check (position in ('G', 'D', 'M', 'A')),
  height_cm int check (height_cm is null or height_cm between 120 and 230),
  foot text check (foot in ('esquerdo', 'direito', 'ambos')),
  -- Ficha criada por um utilizador (regras de menores mais estritas).
  community_created boolean not null default false,
  -- Pedido de remoção aceite: a ficha deixa de ser pública.
  hidden boolean not null default false,
  search_text text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Fichas criadas pela comunidade nunca guardam data de nascimento (secção 11).
  check (not community_created or birth_date is null)
);

create table public.coaches (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  nationality text
);

create table public.referees (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  association_id uuid references public.associations (id)
);

-- Um jogador pode ter vários clubes na mesma época.
create table public.squad_memberships (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references public.players (id) on delete cascade,
  team_id uuid not null references public.teams (id) on delete cascade,
  season_id uuid not null references public.seasons (id) on delete cascade,
  shirt_number int check (shirt_number is null or shirt_number between 0 and 99),
  joined_on date,
  left_on date,
  unique (player_id, team_id, season_id)
);

create table public.transfers (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references public.players (id) on delete cascade,
  from_team_id uuid references public.teams (id),
  to_team_id uuid references public.teams (id),
  transfer_date date,
  kind text not null default 'desconhecido' check (kind in ('definitiva', 'emprestimo', 'fim_emprestimo', 'livre', 'desconhecido')),
  -- Valor só quando a fonte o indica.
  fee_text text,
  source public.data_source not null,
  created_at timestamptz not null default now()
);

create table public.injuries (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references public.players (id) on delete cascade,
  team_id uuid references public.teams (id),
  description text,
  started_on date,
  expected_return date,
  ended_on date,
  source public.data_source not null
);

create table public.trophies (
  id uuid primary key default gen_random_uuid(),
  team_id uuid references public.teams (id) on delete cascade,
  player_id uuid references public.players (id) on delete cascade,
  competition_id uuid references public.competitions (id),
  season_label text not null,
  title text not null,
  check (team_id is not null or player_id is not null)
);

-- ———————————————————————————————————————————————————————————————
-- Jogos
-- ———————————————————————————————————————————————————————————————

create table public.matches (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  season_id uuid not null references public.seasons (id) on delete cascade,
  stage_id uuid references public.stages (id),
  group_id uuid references public.groups (id),
  round text,
  matchday int,
  -- Eliminatória a duas mãos: as duas partilham tie_id.
  leg int check (leg in (1, 2)),
  tie_id uuid,
  kickoff timestamptz,
  kickoff_time_known boolean not null default true,
  status text not null check (status in (
    'scheduled', 'time_tbd', 'first_half', 'half_time', 'second_half', 'in_progress', 'extra_time', 'break',
    'penalties', 'finished', 'postponed', 'suspended', 'interrupted', 'abandoned', 'cancelled', 'walkover',
    'awarded', 'unknown'
  )),
  minute int check (minute is null or minute between 0 and 130),
  added_time int check (added_time is null or added_time between 0 and 30),
  home_team_id uuid not null references public.teams (id),
  away_team_id uuid not null references public.teams (id),
  -- Resultado do jogo SEM o desempate por penáltis.
  home_score int check (home_score is null or home_score >= 0),
  away_score int check (away_score is null or away_score >= 0),
  ht_home int,
  ht_away int,
  pen_home int,
  pen_away int,
  decided_by text check (decided_by in ('regular', 'extra_time', 'penalties', 'awarded')),
  winner text check (winner in ('home', 'away', 'draw')),
  venue_id uuid references public.venues (id),
  referee_id uuid references public.referees (id),
  attendance int check (attendance is null or attendance >= 0),
  tv_channels text[],
  -- Estado de confiança (resultados da comunidade, secção 3.4).
  trust text check (trust in ('nao_confirmado', 'confirmado_comunidade', 'confirmado_clube', 'em_disputa', 'oficial')),
  note text,
  -- Origem e hora de cada dado (regra 6).
  source public.data_source not null,
  source_updated_at timestamptz,
  fetched_at timestamptz,
  -- Versão: o cliente ignora uma atualização com versão mais antiga (secção 8.6).
  version bigint not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (home_team_id <> away_team_id),
  check ((home_score is null) = (away_score is null)),
  check ((pen_home is null) = (pen_away is null))
);

create index matches_kickoff_idx on public.matches (kickoff);
create index matches_season_kickoff_idx on public.matches (season_id, kickoff);
create index matches_home_idx on public.matches (home_team_id, kickoff);
create index matches_away_idx on public.matches (away_team_id, kickoff);
create index matches_live_idx on public.matches (status)
  where status in ('first_half', 'half_time', 'second_half', 'in_progress', 'extra_time', 'break', 'penalties');
create index matches_tie_idx on public.matches (tie_id) where tie_id is not null;

create table public.match_events (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches (id) on delete cascade,
  -- Chave estável: não duplica eventos nem notificações.
  event_key text not null,
  type text not null check (type in (
    'goal', 'own_goal', 'penalty_goal', 'penalty_missed', 'yellow_card', 'second_yellow', 'red_card',
    'substitution', 'var', 'goal_disallowed', 'shootout_scored', 'shootout_missed'
  )),
  -- Golos: equipa a quem o golo conta. Restantes: equipa do jogador.
  side text not null check (side in ('home', 'away')),
  minute int,
  added_time int,
  period text check (period in ('first_half', 'second_half', 'extra_time', 'penalties')),
  player_id uuid references public.players (id),
  player_name text,
  assist_player_id uuid references public.players (id),
  assist_name text,
  player_out_id uuid references public.players (id),
  player_out_name text,
  detail text,
  -- Golo anulado pelo VAR depois de publicado: fica, mas não conta.
  cancelled boolean not null default false,
  source public.data_source not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (match_id, event_key)
);

create table public.lineups (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches (id) on delete cascade,
  side text not null check (side in ('home', 'away')),
  status text not null check (status in ('provavel', 'confirmado')),
  formation text,
  coach_id uuid references public.coaches (id),
  coach_name text,
  source public.data_source not null,
  updated_at timestamptz not null default now(),
  unique (match_id, side)
);

create table public.lineup_players (
  id uuid primary key default gen_random_uuid(),
  lineup_id uuid not null references public.lineups (id) on delete cascade,
  player_id uuid references public.players (id),
  player_name text not null,
  shirt_number int,
  position text check (position in ('G', 'D', 'M', 'A')),
  grid text,
  is_starter boolean not null,
  captain boolean not null default false,
  absence_reason text
);
create unique index lineup_players_unique on public.lineup_players (lineup_id, coalesce(player_id::text, player_name));

create table public.team_match_stats (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches (id) on delete cascade,
  side text not null check (side in ('home', 'away')),
  period text not null default 'total' check (period in ('total', 'first_half', 'second_half')),
  -- Só métricas conhecidas: uma métrica ausente é desconhecida (nunca 0 por omissão).
  stats jsonb not null,
  source public.data_source not null,
  updated_at timestamptz not null default now(),
  unique (match_id, side, period)
);

create table public.player_match_stats (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches (id) on delete cascade,
  player_id uuid references public.players (id),
  player_name text not null,
  side text not null check (side in ('home', 'away')),
  minutes int check (minutes is null or minutes between 0 and 130),
  rating numeric(3, 1) check (rating is null or rating between 1 and 10),
  -- Nunca misturar o rating do fornecedor com o nosso (secção 6.1).
  rating_kind text check (rating_kind in ('fornecedor', 'proprio')),
  rating_formula_version text,
  stats jsonb not null default '{}',
  source public.data_source not null,
  updated_at timestamptz not null default now(),
  check ((rating is null) = (rating_kind is null))
);
create unique index player_match_stats_unique on public.player_match_stats (match_id, side, coalesce(player_id::text, player_name));

create table public.shots (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches (id) on delete cascade,
  shot_key text not null,
  side text not null check (side in ('home', 'away')),
  player_id uuid references public.players (id),
  player_name text,
  minute int,
  x numeric(5, 2) not null check (x between 0 and 100),
  y numeric(5, 2) not null check (y between 0 and 100),
  xg numeric(4, 3) check (xg is null or xg between 0 and 1),
  outcome text not null check (outcome in ('golo', 'defendido', 'fora', 'bloqueado', 'poste')),
  body_part text,
  situation text,
  source public.data_source not null,
  unique (match_id, shot_key)
);

-- ———————————————————————————————————————————————————————————————
-- Agregados
-- ———————————————————————————————————————————————————————————————

create table public.standings (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references public.seasons (id) on delete cascade,
  stage_id uuid references public.stages (id) on delete cascade,
  group_id uuid references public.groups (id) on delete cascade,
  kind text not null check (kind in ('total', 'home', 'away')),
  team_id uuid not null references public.teams (id),
  position int not null check (position > 0),
  played int not null,
  won int not null,
  drawn int not null,
  lost int not null,
  goals_for int not null,
  goals_against int not null,
  points int not null,
  points_adjustment int not null default 0,
  form text[],
  zone text,
  note text,
  -- Calculada por nós (true) ou copiada do fornecedor (false).
  computed boolean not null,
  source public.data_source not null,
  updated_at timestamptz not null default now(),
  unique nulls not distinct (season_id, stage_id, group_id, kind, team_id)
);

create table public.player_season_stats (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references public.players (id) on delete cascade,
  team_id uuid not null references public.teams (id),
  season_id uuid not null references public.seasons (id) on delete cascade,
  appearances int,
  minutes int,
  goals int,
  assists int,
  rating_avg numeric(3, 2),
  stats jsonb not null default '{}',
  updated_at timestamptz not null default now(),
  unique (player_id, team_id, season_id)
);

create table public.team_season_stats (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams (id) on delete cascade,
  season_id uuid not null references public.seasons (id) on delete cascade,
  stats jsonb not null default '{}',
  updated_at timestamptz not null default now(),
  unique (team_id, season_id)
);

create table public.player_percentiles (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references public.players (id) on delete cascade,
  season_id uuid not null references public.seasons (id) on delete cascade,
  position_group text not null check (position_group in ('G', 'D', 'M', 'A')),
  metric text not null,
  value numeric not null,
  percentile numeric(5, 2) not null check (percentile between 0 and 100),
  sample_size int not null check (sample_size >= 20),
  min_minutes int not null check (min_minutes >= 450),
  computed_at timestamptz not null default now(),
  unique (player_id, season_id, metric)
);

-- ———————————————————————————————————————————————————————————————
-- Notícias
-- ———————————————————————————————————————————————————————————————

create table public.news_sources (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  scope text not null check (scope in ('portugal', 'internacional')),
  language text not null,
  homepage text not null,
  feed_url text,
  enabled boolean not null default false,
  rumor boolean not null default false,
  terms_checked_at timestamptz,
  etag text,
  last_modified text,
  last_fetched_at timestamptz,
  last_status int,
  created_at timestamptz not null default now()
);

create table public.news_clusters (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  first_seen_at timestamptz not null default now(),
  item_count int not null default 1
);

create table public.news_items (
  id uuid primary key default gen_random_uuid(),
  source_id uuid not null references public.news_sources (id) on delete cascade,
  guid text not null,
  url text not null unique check (url ~ '^https?://'),
  title text not null check (char_length(title) <= 300),
  -- Só o excerto curto que o feed dá, em texto simples (nunca o artigo).
  excerpt text check (excerpt is null or char_length(excerpt) <= 400),
  published_at timestamptz,
  fetched_at timestamptz not null default now(),
  is_rumor boolean not null default false,
  cluster_id uuid references public.news_clusters (id) on delete set null,
  unique (source_id, guid)
);
create index news_items_published_idx on public.news_items (published_at desc);

create table public.news_entities (
  news_item_id uuid not null references public.news_items (id) on delete cascade,
  entity_type text not null check (entity_type in ('team', 'player', 'competition')),
  entity_id uuid not null,
  confidence numeric(3, 2) not null check (confidence between 0 and 1),
  primary key (news_item_id, entity_type, entity_id)
);

-- ———————————————————————————————————————————————————————————————
-- Utilizadores
-- ———————————————————————————————————————————————————————————————

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text check (display_name is null or char_length(display_name) <= 60),
  role text not null default 'user' check (role in ('user', 'club', 'moderator', 'admin')),
  -- Representante verificado de um clube (aprovado por administrador).
  club_team_id uuid references public.teams (id),
  time_zone text not null default 'Europe/Lisbon' check (time_zone in ('Europe/Lisbon', 'Atlantic/Azores')),
  theme text not null default 'auto' check (theme in ('auto', 'claro', 'escuro')),
  no_spoilers boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.favorites (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  entity_type text not null check (entity_type in ('team', 'player', 'competition', 'match')),
  entity_id uuid not null,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  unique (user_id, entity_type, entity_id)
);

create table public.notification_preferences (
  user_id uuid not null references auth.users (id) on delete cascade,
  entity_type text not null check (entity_type in ('team', 'match')),
  entity_id uuid not null,
  events text[] not null default '{onzes,inicio,golo,intervalo,vermelho,final}',
  primary key (user_id, entity_type, entity_id),
  check (events <@ array['onzes', 'inicio', 'golo', 'intervalo', 'vermelho', 'final']::text[])
);

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  endpoint text not null unique check (endpoint ~ '^https://'),
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);

-- Cada evento tem chave única: a mesma notificação nunca sai duas vezes.
create table public.notifications_sent (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  match_id uuid references public.matches (id) on delete cascade,
  event_key text not null,
  kind text not null,
  sent_at timestamptz not null default now(),
  unique (user_id, event_key)
);

-- ———————————————————————————————————————————————————————————————
-- Comunidade
-- ———————————————————————————————————————————————————————————————

create table public.club_claims (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  team_id uuid not null references public.teams (id) on delete cascade,
  status text not null default 'pendente' check (status in ('pendente', 'aprovado', 'rejeitado')),
  evidence text check (evidence is null or char_length(evidence) <= 1000),
  reviewed_by uuid references auth.users (id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index club_claims_one_pending on public.club_claims (user_id, team_id) where status = 'pendente';

create table public.result_submissions (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  club_side text check (club_side in ('home', 'away')),
  home_score int not null check (home_score between 0 and 99),
  away_score int not null check (away_score between 0 and 99),
  scorers jsonb,
  submitted_at timestamptz not null default now()
);
create index result_submissions_match_idx on public.result_submissions (match_id, submitted_at);

create table public.submission_votes (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null references public.result_submissions (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  agrees boolean not null,
  created_at timestamptz not null default now(),
  unique (submission_id, user_id)
);

create table public.moderation_actions (
  id uuid primary key default gen_random_uuid(),
  moderator_id uuid not null references auth.users (id),
  action text not null,
  target_type text not null,
  target_id uuid not null,
  reason text,
  created_at timestamptz not null default now()
);

-- ———————————————————————————————————————————————————————————————
-- Operação
-- ———————————————————————————————————————————————————————————————

create table public.external_ids (
  id uuid primary key default gen_random_uuid(),
  entity_type text not null check (entity_type in ('competition', 'season', 'team', 'player', 'coach', 'referee', 'venue', 'match')),
  entity_id uuid not null,
  source public.data_source not null,
  external_id text not null,
  created_at timestamptz not null default now(),
  unique (entity_type, source, external_id)
);
create index external_ids_entity_idx on public.external_ids (entity_type, entity_id);

create table public.sync_jobs (
  id uuid primary key default gen_random_uuid(),
  kind text not null,
  status text not null check (status in ('running', 'ok', 'error', 'skipped')),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  details jsonb,
  error text
);
create index sync_jobs_started_idx on public.sync_jobs (started_at desc);

create table public.job_locks (
  key text primary key,
  holder text not null,
  locked_until timestamptz not null
);

create table public.api_usage (
  id bigint generated always as identity primary key,
  source public.data_source not null,
  path text not null,
  status int,
  priority text not null,
  at timestamptz not null default now(),
  duration_ms int,
  quota_headers jsonb
);
create index api_usage_source_at_idx on public.api_usage (source, at desc);

create table public.api_quota_counters (
  source public.data_source not null,
  day date not null,
  used int not null default 0,
  primary key (source, day)
);

-- Correção manual que a sincronização seguinte não apaga (secção 5.12).
create table public.manual_overrides (
  id uuid primary key default gen_random_uuid(),
  entity_type text not null,
  entity_id uuid not null,
  field text not null,
  value jsonb,
  reason text not null,
  created_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  active boolean not null default true
);
create unique index manual_overrides_active on public.manual_overrides (entity_type, entity_id, field) where active;

-- Conflitos entre fontes para o mesmo campo (secção 8.3).
create table public.source_conflicts (
  id uuid primary key default gen_random_uuid(),
  entity_type text not null,
  entity_id uuid not null,
  field text not null,
  kept_source public.data_source not null,
  kept_value jsonb,
  other_source public.data_source not null,
  other_value jsonb,
  detected_at timestamptz not null default now()
);

create table public.audit_log (
  id bigint generated always as identity primary key,
  actor_id uuid references auth.users (id),
  action text not null,
  entity_type text,
  entity_id uuid,
  details jsonb,
  at timestamptz not null default now()
);

-- ———————————————————————————————————————————————————————————————
-- Gatilhos
-- ———————————————————————————————————————————————————————————————

create trigger competitions_touch before update on public.competitions for each row execute function public.touch_updated_at();
create trigger teams_touch before update on public.teams for each row execute function public.touch_updated_at();
create trigger players_touch before update on public.players for each row execute function public.touch_updated_at();
create trigger match_events_touch before update on public.match_events for each row execute function public.touch_updated_at();
create trigger profiles_touch before update on public.profiles for each row execute function public.touch_updated_at();

-- Versão do jogo: sobe quando muda algo que o utilizador vê ao vivo.
create or replace function public.bump_match_version()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  if (new.status, new.minute, new.added_time, new.home_score, new.away_score, new.ht_home, new.ht_away,
      new.pen_home, new.pen_away, new.kickoff, new.winner, new.trust)
     is distinct from
     (old.status, old.minute, old.added_time, old.home_score, old.away_score, old.ht_home, old.ht_away,
      old.pen_home, old.pen_away, old.kickoff, old.winner, old.trust) then
    new.version := old.version + 1;
  else
    new.version := old.version;
  end if;
  return new;
end;
$$;
create trigger matches_version before update on public.matches for each row execute function public.bump_match_version();

-- Menores (secção 11): competições de formação não guardam dados de jogadores.
create or replace function public.enforce_minors_policy()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_match uuid;
  v_minors boolean;
begin
  if tg_table_name = 'lineup_players' then
    select l.match_id into v_match from public.lineups l where l.id = new.lineup_id;
  else
    v_match := new.match_id;
  end if;
  select c.minors into v_minors
  from public.matches m
  join public.seasons s on s.id = m.season_id
  join public.competitions c on c.id = s.competition_id
  where m.id = v_match;
  if coalesce(v_minors, false) then
    raise exception 'Competição de formação: não se guardam dados de jogadores (% recusado)', tg_table_name
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
create trigger match_events_minors before insert or update on public.match_events for each row execute function public.enforce_minors_policy();
create trigger lineup_players_minors before insert or update on public.lineup_players for each row execute function public.enforce_minors_policy();
create trigger player_match_stats_minors before insert or update on public.player_match_stats for each row execute function public.enforce_minors_policy();
create trigger shots_minors before insert or update on public.shots for each row execute function public.enforce_minors_policy();

-- Fichas da comunidade não podem pertencer a plantéis de competições de formação.
create or replace function public.enforce_minors_squads()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_minors boolean;
  v_community boolean;
begin
  select c.minors into v_minors from public.seasons s join public.competitions c on c.id = s.competition_id where s.id = new.season_id;
  select p.community_created into v_community from public.players p where p.id = new.player_id;
  if coalesce(v_minors, false) and coalesce(v_community, false) then
    raise exception 'Ficha de jogador da comunidade em competição de formação recusada' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
create trigger squad_memberships_minors before insert or update on public.squad_memberships for each row execute function public.enforce_minors_squads();

-- Perfil criado com a conta.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id) values (new.id) on conflict (id) do nothing;
  return new;
end;
$$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();
