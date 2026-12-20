-- Relvado — agendamento do worker de ingestão (secção 8.5).
--
-- Corre UMA vez no SQL Editor do Supabase, DEPOIS de publicar a Edge Function «ingestao»
-- (ver docs/PUBLICACAO.md). Não é uma migração: depende do projeto (URL e segredo no Vault).
-- Pode correr-se outra vez sem duplicar nada (cron.schedule atualiza a tarefa com o mesmo nome).
--
-- Antes, guarda dois segredos no Vault (com SQL, como abaixo, ou na página do Vault do painel):
--   relvado_url_projeto      → https://<ref-do-projeto>.supabase.co
--   relvado_segredo_ingestao → o MESMO valor de INGESTAO_SEGREDO dado à Edge Function
-- Com SQL (escreve o valor só no teu SQL Editor, nunca numa conversa ou num ficheiro do Git):
--   select vault.create_secret('https://<ref>.supabase.co', 'relvado_url_projeto');
--   select vault.create_secret('<o teu INGESTAO_SEGREDO>', 'relvado_segredo_ingestao');

create extension if not exists pg_cron;
create extension if not exists pg_net;

do $$
begin
  if (select count(*) from vault.decrypted_secrets where name in ('relvado_url_projeto', 'relvado_segredo_ingestao')) < 2 then
    raise exception 'Faltam segredos no Vault: relvado_url_projeto e relvado_segredo_ingestao (ver o topo deste ficheiro).';
  end if;
end;
$$;

-- A cada minuto: acorda o worker. Ele decide o que pedir (planeamento) e responde logo (202),
-- continuando em segundo plano; um bloqueio na base de dados impede duas execuções ao mesmo tempo.
-- Os segredos leem-se do Vault em cada execução (nunca ficam escritos na tarefa).
select cron.schedule(
  'relvado-ingestao',
  '* * * * *',
  $job$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'relvado_url_projeto') || '/functions/v1/ingestao',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-ingestao-segredo', (select decrypted_secret from vault.decrypted_secrets where name = 'relvado_segredo_ingestao')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 10000
  );
  $job$
);

-- Uma vez por dia: apaga o histórico do pg_cron com mais de 7 dias (cresce uma linha por minuto).
-- O histórico do próprio worker (sync_jobs, api_usage) limpa-o o worker na tarefa «manutencao».
select cron.schedule(
  'relvado-limpar-cron',
  '23 4 * * *',
  $job$ delete from cron.job_run_details where end_time < now() - interval '7 days' $job$
);

-- Verificar (passados uns minutos):
--   select jobname, schedule, active from cron.job where jobname like 'relvado-%';
--   select status, return_message, start_time from cron.job_run_details order by start_time desc limit 5;
--   select status_code, content, created from net._http_response order by created desc limit 5;   -- 202 = aceite
--   select kind, status, started_at, details from public.sync_jobs order by started_at desc limit 10;
--
-- Parar o worker:      select cron.unschedule('relvado-ingestao');
-- Voltar a ligá-lo:    correr de novo este ficheiro.
