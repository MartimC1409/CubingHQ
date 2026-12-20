-- Relvado — segurança: RLS em todas as tabelas, permissões mínimas e Realtime.
-- Princípio: começa tudo fechado; abre-se só o que cada papel precisa.
--   anon / authenticated: leem dados desportivos e notícias; escrevem apenas os próprios dados.
--   service_role (servidor e worker): ignora RLS; nunca chega ao browser.

-- 1. RLS ativo em todas as tabelas do esquema public (um teste verifica que nenhuma fica de fora).
do $$
declare
  t record;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t.tablename);
  end loop;
end;
$$;

-- 2. Sem permissões herdadas: o Supabase dá tudo a anon/authenticated por omissão.
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;

grant usage on schema public to anon, authenticated, service_role;
-- A pesquisa usa unaccent e pg_trgm, instaladas no esquema extensions.
grant usage on schema extensions to anon, authenticated, service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

-- 3. Leitura pública dos dados desportivos.
do $$
declare
  t text;
begin
  foreach t in array array[
    'countries', 'associations', 'competitions', 'seasons', 'stages', 'groups', 'venues',
    'teams', 'coaches', 'referees', 'squad_memberships', 'transfers', 'injuries', 'trophies',
    'matches', 'match_events', 'lineups', 'lineup_players', 'team_match_stats', 'player_match_stats', 'shots',
    'standings', 'player_season_stats', 'team_season_stats', 'player_percentiles',
    'news_clusters', 'news_items', 'news_entities'
  ] loop
    execute format('grant select on public.%I to anon, authenticated', t);
    execute format('create policy "leitura publica" on public.%I for select to anon, authenticated using (true)', t);
  end loop;
end;
$$;

-- Fichas escondidas (pedido de remoção aceite) deixam de ser públicas.
grant select on public.players to anon, authenticated;
create policy "leitura publica" on public.players for select to anon, authenticated using (not hidden);

-- Fontes de notícias: só as colunas que a interface mostra (o resto é operação).
grant select (id, slug, name, scope, language, homepage, rumor, enabled) on public.news_sources to anon, authenticated;
create policy "leitura publica" on public.news_sources for select to anon, authenticated using (enabled);

-- 4. Dados de cada utilizador.
grant select on public.profiles to authenticated;
-- O papel e o clube verificado nunca são alterados pelo próprio utilizador.
grant update (display_name, time_zone, theme, no_spoilers) on public.profiles to authenticated;
create policy "perfil proprio: ler" on public.profiles for select to authenticated
  using (id = (select auth.uid()));
create policy "perfil proprio: alterar" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

grant select, insert, update, delete on public.favorites to authenticated;
create policy "favoritos proprios" on public.favorites for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

grant select, insert, update, delete on public.notification_preferences to authenticated;
create policy "preferencias proprias" on public.notification_preferences for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

grant select, insert, delete on public.push_subscriptions to authenticated;
create policy "subscricoes proprias" on public.push_subscriptions for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

grant select on public.notifications_sent to authenticated;
create policy "notificacoes proprias: ler" on public.notifications_sent for select to authenticated
  using (user_id = (select auth.uid()));

-- 5. Comunidade. O estado de confiança do resultado é calculado no servidor.
grant select, insert on public.result_submissions to authenticated;
create policy "submissoes: criar as proprias" on public.result_submissions for insert to authenticated
  with check (user_id = (select auth.uid()) and club_side is null);
create policy "submissoes: ler as proprias ou moderar" on public.result_submissions for select to authenticated
  using (user_id = (select auth.uid()) or public.is_staff());

grant select, insert on public.submission_votes to authenticated;
create policy "votos: criar os proprios" on public.submission_votes for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy "votos: ler os proprios ou moderar" on public.submission_votes for select to authenticated
  using (user_id = (select auth.uid()) or public.is_staff());

grant select, insert (id, user_id, team_id, evidence) on public.club_claims to authenticated;
create policy "pedidos de clube: criar os proprios" on public.club_claims for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy "pedidos de clube: ler os proprios ou moderar" on public.club_claims for select to authenticated
  using (user_id = (select auth.uid()) or public.is_staff());

-- 6. Operação (external_ids, sync_jobs, job_locks, api_usage, api_quota_counters, manual_overrides,
--    source_conflicts, audit_log, moderation_actions): sem políticas, só o service_role lhes chega.

-- 7. Funções que o browser pode chamar.
grant execute on function public.search_entities(text, int) to anon, authenticated;
grant execute on function public.normalize_search(text) to anon, authenticated;
-- Usadas dentro das políticas RLS.
grant execute on function public.current_app_role() to authenticated;
grant execute on function public.is_staff() to authenticated;

-- 8. Realtime: só jogos e eventos (o cliente subscreve apenas os jogos visíveis).
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.matches, public.match_events;
  end if;
end;
$$;
