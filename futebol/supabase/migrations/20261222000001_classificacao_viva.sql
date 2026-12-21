-- Relvado — classificação ao vivo em modo real (secção 5, Fase 2).
--
-- A tabela guardada é a do fornecedor primário, lida a uma hora conhecida (updated_at = hora da
-- leitura). Um jogo que começou DEPOIS dessa hora não pode estar nela. Por isso, a leitura devolve
-- também esses jogos («pending»: a decorrer ou já terminados, com resultado), e a app soma-os à
-- tabela com applyLiveResults (src/domain/standings.ts), marcando-a como provisória.
--
-- Nunca se conta um jogo duas vezes: só entram jogos com início posterior à leitura da tabela.
-- Se o fornecedor demorar a atualizar a tabela, um jogo terminado conta como pendente até a
-- tabela seguinte o incluir (e então a hora da tabela passa a ser posterior ao início do jogo).
--
-- Pontos por vitória, empate e derrota: os da época (seasons.standings_rules -> 'points'), se
-- existirem; senão, a app usa as regras genéricas, e a tabela diz sempre que é provisória.

create or replace function public.api_standings_table(p_season_id uuid, p_stage_id uuid, p_group_id uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with t as (
    select x.*
    from public.standings x
    where x.season_id = p_season_id and x.stage_id is not distinct from p_stage_id
      and x.group_id is not distinct from p_group_id and x.kind = 'total'
  ),
  as_of as (
    select max(t.updated_at) as fetched_at, array_agg(t.team_id) as teams from t
  ),
  pending as (
    select coalesce(jsonb_agg(jsonb_build_object(
      'homeId', m.home_team_id, 'awayId', m.away_team_id,
      'score', jsonb_build_object('home', m.home_score, 'away', m.away_score),
      'live', public.api_live_status(m.status)
    ) order by m.kickoff, m.id), '[]'::jsonb) as list
    from public.matches m, as_of
    where m.season_id = p_season_id
      and m.stage_id is not distinct from p_stage_id
      and m.group_id is not distinct from p_group_id
      and m.kickoff > as_of.fetched_at
      and (public.api_live_status(m.status) or public.api_finished_status(m.status))
      and m.home_score is not null and m.away_score is not null
      and m.home_team_id = any (as_of.teams) and m.away_team_id = any (as_of.teams)
  )
  select jsonb_build_object(
    'competition', public.api_competition_ref(s.competition_id),
    'seasonLabel', s.label,
    'stage', (select st.name from public.stages st where st.id = p_stage_id),
    'group', (select g.name from public.groups g where g.id = p_group_id),
    'type', 'total',
    'rows', jsonb_agg(jsonb_build_object(
      'position', t.position, 'team', public.api_team_ref(t.team_id),
      'played', t.played, 'won', t.won, 'drawn', t.drawn, 'lost', t.lost,
      'goalsFor', t.goals_for, 'goalsAgainst', t.goals_against, 'goalDifference', t.goals_for - t.goals_against,
      'points', t.points, 'form', to_jsonb(t.form), 'pointsAdjustment', t.points_adjustment, 'note', t.note
    ) order by t.position),
    'zones', '[]'::jsonb,
    'provisional', false,
    'computed', bool_or(t.computed),
    'provenance', jsonb_build_object(
      'source', min(t.source::text), 'sourceUpdatedAt', null, 'fetchedAt', public.api_ts(max(t.updated_at))
    ),
    'pending', (select pending.list from pending),
    'pointsRules', (
      select case
        when jsonb_typeof(s.standings_rules -> 'points') = 'object'
          and jsonb_typeof(s.standings_rules -> 'points' -> 'win') = 'number'
          and jsonb_typeof(s.standings_rules -> 'points' -> 'draw') = 'number'
          and jsonb_typeof(s.standings_rules -> 'points' -> 'loss') = 'number'
        then s.standings_rules -> 'points'
      end
    )
  )
  from t
  join public.seasons s on s.id = t.season_id
  group by s.id, s.label, s.competition_id, s.standings_rules
$$;
