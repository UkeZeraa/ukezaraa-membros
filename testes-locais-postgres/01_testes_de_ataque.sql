-- ⚠️  NÃO RODE ESTE ARQUIVO NO SUPABASE.
-- Ele é só para um Postgres de teste no seu computador (psql). No Supabase ele
-- falha ou, pior, cria usuários e dados falsos no banco de verdade.

\set ON_ERROR_STOP 1
-- helpers
create or replace function pg_temp.expect_fail(sql text, label text) returns void language plpgsql as $$
begin
  begin
    execute sql;
  exception when others then
    raise notice 'OK (bloqueado) %: %', label, sqlerrm;
    return;
  end;
  raise exception 'FALHA DE SEGURANÇA: % passou', label;
end $$;
grant execute on function pg_temp.expect_fail(text,text) to anon, authenticated, service_role;

insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
 ('00000000-0000-0000-0000-00000000000a', 'a@x.com', now(), '{"username":"Ana_Leitora","instagram":"@ana.ig"}'),
 ('00000000-0000-0000-0000-00000000000b', 'b@x.com', null,  '{"username":"ana_leitora"}'),
 ('00000000-0000-0000-0000-00000000000c', 'c@x.com', now(), '{"username":"x<script>","instagram":"bad ig!"}');
select username, instagram from public.mc_profiles order by username;

-- ========== como usuário A ==========
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', true);
select 'perfis visíveis para A' as t, count(*) from public.mc_profiles;
select pg_temp.expect_fail($$update public.mc_profiles set role='admin' where id=auth.uid()$$, 'virar admin');
select pg_temp.expect_fail($$update public.mc_profiles set banned=false where id=auth.uid()$$, 'mexer em banned');
update public.mc_profiles set display_name='Ana' where id = auth.uid();
update public.mc_profiles set display_name='hack' where id = '00000000-0000-0000-0000-00000000000b';
select pg_temp.expect_fail($$insert into public.mc_ideas (user_id, kind, title, body) values ('00000000-0000-0000-0000-00000000000b','ideia','titulo','um texto bem grande aqui para passar')$$, 'ideia em nome de outro');
select pg_temp.expect_fail($$insert into public.mc_ideas (kind, title, body, status) values ('ideia','titulo','um texto bem grande aqui para passar','usada')$$, 'ideia já usada');
insert into public.mc_ideas (kind, title, body) values ('ideia','Ideia 1','um texto bem grande aqui para passar');
insert into public.mc_ideas (kind, title, body) values ('ideia','Ideia 2','um texto bem grande aqui para passar');
insert into public.mc_ideas (kind, title, body) values ('ideia','Ideia 3','um texto bem grande aqui para passar');
select pg_temp.expect_fail($$insert into public.mc_ideas (kind, title, body) values ('ideia','Ideia 4','um texto bem grande aqui para passar')$$, 'passar do limite diário');
select pg_temp.expect_fail($$select * from public.mc_audit_log$$, 'ler auditoria');
select pg_temp.expect_fail($$select public.mc_rate_limit('x',1,1)$$, 'usar rate limit');
select pg_temp.expect_fail($$select public.mc_activate_payment('1', 500)$$, 'ativar pagamento sozinho');
select pg_temp.expect_fail($$insert into public.mc_payments (user_id, plan_id, amount_cents, status) values (auth.uid(),'lenda',1,'approved')$$, 'criar pagamento aprovado');
select pg_temp.expect_fail($$insert into public.mc_memberships (user_id, plan_id, tier, expires_at) values (auth.uid(),'lenda',3, now()+interval '1 year')$$, 'dar plano para si');
select pg_temp.expect_fail($$insert into public.mc_votes (poll_id, option_id, user_id, weight) select null,null,auth.uid(),999$$, 'voto direto com peso 999');
commit;
select display_name from public.mc_profiles where username='ana_leitora';

-- ========== usuário B (e-mail não confirmado) ==========
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', true);
select pg_temp.expect_fail($$insert into public.mc_ideas (kind, title, body) values ('ideia','titulo','um texto bem grande aqui para passar')$$, 'ideia sem e-mail confirmado');
commit;

-- ========== votação ==========
insert into public.mc_polls (id, series, episode_label, question) values ('10000000-0000-0000-0000-000000000001','Fome Herdada','Parte 20','O que a aranha faz?');
insert into public.mc_poll_options (id, poll_id, label, sort, instagram_votes) values
 ('20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','Fugir',0,5),
 ('20000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000001','Lutar',1,3);
insert into public.mc_polls (id, series, episode_label, question, status) values ('10000000-0000-0000-0000-000000000009','X','Y','rascunho secreto','rascunho');

begin;
set local role anon;
select pg_temp.expect_fail($$select public.mc_cast_vote('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001')$$, 'anônimo votar');
select 'votações visíveis anon' t, count(*) from public.mc_polls;
commit;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', true);
select public.mc_cast_vote('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001');
select public.mc_cast_vote('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000002');
select pg_temp.expect_fail($$select public.mc_cast_vote('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000099')$$, 'opção de outra votação');
select * from public.mc_poll_results('10000000-0000-0000-0000-000000000001');
commit;

-- ========== pagamento ==========
insert into public.mc_payments (id, user_id, plan_id, amount_cents, provider_payment_id) values
 ('30000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-00000000000a','aventureiro',500,'999');
begin; set local role service_role;
select pg_temp.expect_fail($$select public.mc_activate_payment('999', 1)$$, 'valor divergente');
select public.mc_activate_payment('999', 500);
select public.mc_activate_payment('999', 500);
commit;
select 'plano A' t, plan_id, tier, expires_at > now() + interval '29 days' as ok30, expires_at < now() + interval '31 days' as nao_duplicou from public.mc_memberships;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', true);
select 'tier A' t, public.mc_my_tier(), public.mc_my_early_hours();
select public.mc_cast_vote('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000002');
select * from public.mc_poll_results('10000000-0000-0000-0000-000000000001');
commit;

-- ========== conteúdo por nível ==========
insert into public.mc_posts (title, body, min_tier) values ('Aberto','texto',0), ('Para apoiador','texto',1), ('Para lenda','texto',3);
insert into public.mc_videos (title, embed_url, public_at, min_tier) values
 ('Sai em 12h', 'https://youtu.be/abcdefghijk', now() + interval '12 hours', 0),
 ('Sai em 40h', 'https://youtu.be/abcdefghijk', now() + interval '40 hours', 0),
 ('Já saiu',    'https://youtu.be/abcdefghijk', now() - interval '1 hour', 0);
begin; set local role anon;
select 'posts anon' t, string_agg(title, ', ') from public.mc_posts;
select pg_temp.expect_fail($$select * from public.mc_videos$$, 'anon ler vídeos');
commit;
begin; set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', true);
select 'posts A (tier1)' t, string_agg(title, ', ') from public.mc_posts;
select 'videos A (24h antes)' t, string_agg(title, ', ') from public.mc_videos;
select 'teaser A' t, string_agg(title, ', ') from public.mc_upcoming_videos();
commit;
begin; set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000c', true);
select 'videos C (sem plano)' t, string_agg(title, ', ') from public.mc_videos;
select 'pagamentos que C vê' t, count(*) from public.mc_payments;
select 'votos que C vê' t, count(*) from public.mc_votes;
commit;

-- ========== ban ==========
update public.mc_profiles set banned = true where id = '00000000-0000-0000-0000-00000000000a';
begin; set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', true);
select pg_temp.expect_fail($$select public.mc_cast_vote('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001')$$, 'banido votar');
commit;

-- ========== rate limit ==========
begin; set local role service_role;
select public.mc_rate_limit('k', 2, 60), public.mc_rate_limit('k', 2, 60), public.mc_rate_limit('k', 2, 60);
commit;
select 'hall' t, * from public.mc_creators_hall();
select 'stats' t, * from public.mc_public_stats();
