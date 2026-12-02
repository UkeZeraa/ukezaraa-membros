-- ⚠️  NÃO RODE ESTE ARQUIVO NO SUPABASE. Só num Postgres local de teste.
-- Ordem: 00_stub → migrações fase 1, 2 e 3 → este arquivo (banco novo).

\set ON_ERROR_STOP 1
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
create or replace function pg_temp.expect(cond boolean, label text) returns void language plpgsql as $$
begin
  if cond is not true then raise exception 'FALHOU: %', label; end if;
  raise notice 'OK %', label;
end $$;
grant execute on function pg_temp.expect_fail(text,text) to anon, authenticated, service_role;
grant execute on function pg_temp.expect(boolean,text) to anon, authenticated, service_role;

-- A: membro sem plano · L: apoiador Lenda (72h antes) · N: conta nova
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
 ('00000000-0000-0000-0000-00000000000a', 'a@x.com', now(), '{"username":"ana"}'),
 ('00000000-0000-0000-0000-0000000000a1', 'l@x.com', now(), '{"username":"lenda"}'),
 ('00000000-0000-0000-0000-0000000000b1', 'n@x.com', now(), '{"username":"novato"}');
update public.mc_profiles set created_at = now() - interval '3 days' where username in ('ana', 'lenda');
insert into public.mc_memberships (user_id, plan_id, tier, expires_at) values ('00000000-0000-0000-0000-0000000000a1', 'lenda', 3, now() + interval '10 days');

insert into public.mc_stories (id, title) values ('fome-herdada', 'Fome Herdada'), ('secreta', 'Rascunho secreto');
update public.mc_stories set status = 'rascunho' where id = 'secreta';
insert into public.mc_chapters (id, story_id, number, title, public_at, min_tier) values
 ('50000000-0000-0000-0000-000000000001', 'fome-herdada', 1, 'O ninho',        now() - interval '2 days', 0),
 ('50000000-0000-0000-0000-000000000002', 'fome-herdada', 2, 'A irmã',         now() + interval '1 day',  0),  -- apoiador lê antes
 ('50000000-0000-0000-0000-000000000003', 'fome-herdada', 3, 'Só para Lenda',  now() - interval '1 hour', 3),
 ('50000000-0000-0000-0000-000000000004', 'fome-herdada', 4, 'Muito no futuro', now() + interval '30 days', 0),
 ('50000000-0000-0000-0000-000000000009', 'secreta', 1, 'x', now() - interval '1 day', 0);
insert into public.mc_panels (chapter_id, sort, kind, url) values
 ('50000000-0000-0000-0000-000000000001', 1, 'imagem', 'https://x.supabase.co/q1.jpg'),
 ('50000000-0000-0000-0000-000000000002', 1, 'video',  'https://x.supabase.co/q2.mp4'),
 ('50000000-0000-0000-0000-000000000003', 1, 'imagem', 'https://x.supabase.co/q3.jpg'),
 ('50000000-0000-0000-0000-000000000009', 1, 'imagem', 'https://x.supabase.co/secreto.jpg');

select pg_temp.expect_fail($$insert into public.mc_panels (chapter_id, kind, url) values ('50000000-0000-0000-0000-000000000001', 'imagem', 'javascript:alert(1)')$$, 'quadro com link javascript');
select pg_temp.expect_fail($$insert into public.mc_panels (chapter_id, kind, url) values ('50000000-0000-0000-0000-000000000001', 'imagem', 'http://inseguro.com/a.jpg')$$, 'quadro sem https');

-- ===================================================================== visitante
begin; set local role anon;
select pg_temp.expect((select count(*) from public.mc_stories) = 1, 'visitante vê só histórias publicadas');
select pg_temp.expect((select count(*) from public.mc_panels) = 1, 'visitante lê só o capítulo grátis e já lançado');
select pg_temp.expect_fail($$select * from public.mc_chapters$$, 'ler tabela de capítulos direto');
select pg_temp.expect_fail($$select * from public.mc_reads$$, 'ler quem leu o quê');
select pg_temp.expect_fail($$select public.mc_mark_read('50000000-0000-0000-0000-000000000001')$$, 'visitante marcar leitura');
select pg_temp.expect_fail($$select public.mc_my_missions()$$, 'visitante ver missões');
select pg_temp.expect_fail($$insert into public.mc_panels (chapter_id, kind, url) values ('50000000-0000-0000-0000-000000000001', 'imagem', 'https://a.com/x.jpg')$$, 'visitante criar quadro');
select pg_temp.expect((select count(*) from public.mc_story_chapters('fome-herdada')) = 3, 'lista mostra até 7 dias à frente (capítulo 4 escondido)');
select pg_temp.expect((select not open from public.mc_story_chapters('fome-herdada') where number = 2), 'capítulo 2 trancado para visitante');
select pg_temp.expect(public.mc_chapter_info('secreta', 1) is null, 'rascunho não aparece');
select pg_temp.expect(public.mc_chapter_info('fome-herdada', 4) is null, 'capítulo muito no futuro não aparece');
commit;

-- ===================================================================== membro sem plano
begin; set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', true);
select pg_temp.expect((select count(*) from public.mc_panels) = 1, 'sem plano lê só o grátis');
select pg_temp.expect_fail($$select public.mc_mark_read('50000000-0000-0000-0000-000000000003')$$, 'marcar como lido capítulo trancado');
select pg_temp.expect_fail($$select public.mc_react('50000000-0000-0000-0000-000000000002', 'fogo')$$, 'reagir em capítulo trancado');
select pg_temp.expect_fail($$select public.mc_react('50000000-0000-0000-0000-000000000001', '<script>')$$, 'reação inventada');
select pg_temp.expect_fail($$insert into public.mc_reads (user_id, chapter_id) values (auth.uid(), '50000000-0000-0000-0000-000000000003')$$, 'inserir leitura direto');
select pg_temp.expect_fail($$select public.mc_claim_mission('ler')$$, 'resgatar missão sem cumprir');
select public.mc_mark_read('50000000-0000-0000-0000-000000000001');
select public.mc_react('50000000-0000-0000-0000-000000000001', 'fogo');
select public.mc_react('50000000-0000-0000-0000-000000000001', 'choque');
select pg_temp.expect((public.mc_chapter_info('fome-herdada', 1) -> 'reactions' ->> 'choque') = '1' and (public.mc_chapter_info('fome-herdada', 1) -> 'reactions' ->> 'fogo') is null, 'uma reação por pessoa (troca, não soma)');
select pg_temp.expect((public.mc_chapter_info('fome-herdada', 1) ->> 'read')::boolean, 'capítulo marcado como lido');
select public.mc_my_missions();
select pg_temp.expect((public.mc_my_missions() -> 'missions' -> 0 ->> 'done')::boolean, 'missão de leitura concluída');
select public.mc_claim_mission('ler');
select pg_temp.expect_fail($$select public.mc_claim_mission('ler')$$, 'resgatar a mesma missão duas vezes');
select pg_temp.expect_fail($$select public.mc_claim_mission('ser_admin')$$, 'missão inventada');
select pg_temp.expect_fail($$select public.mc_award(auth.uid(), 500, 'missao', 'x')$$, 'dar pontos de missão para si');
select pg_temp.expect((public.mc_my_missions() ->> 'streak')::int = 1, 'sequência de 1 dia');
select pg_temp.expect(not exists (select 1 from jsonb_array_elements(public.mc_my_missions() -> 'missions') x where x ->> 'id' = 'votar'), 'sem votação aberta, sem missão de votar');
commit;

-- 6 dias seguidos antes de hoje: a próxima missão fecha 7 e dá bônus
insert into public.mc_points (user_id, amount, source, ref, created_at)
select '00000000-0000-0000-0000-00000000000a', 5, 'missao', 'passado:' || g, now() - make_interval(days => g)
from generate_series(1, 6) g;
insert into public.mc_chat_messages (room_id, user_id, username, body) values ('geral', '00000000-0000-0000-0000-00000000000a', 'ana', 'oi');
begin; set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', true);
select pg_temp.expect((public.mc_my_missions() ->> 'streak')::int = 7, 'sequência conta 7 dias');
select pg_temp.expect((public.mc_claim_mission('chat') ->> 'bonus')::int = 30, '7 dias seguidos dão +30 de bônus');
commit;
select pg_temp.expect((select count(*) from public.mc_points where source = 'missao' and ref like '%:sequencia') <= 1, 'bônus de sequência não duplica');

-- ===================================================================== apoiador Lenda
begin; set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);
select pg_temp.expect((select count(*) from public.mc_panels) = 3, 'Lenda lê grátis, antecipado e exclusivo');
select pg_temp.expect((select open from public.mc_story_chapters('fome-herdada') where number = 2), 'Lenda abre o capítulo de amanhã');
select pg_temp.expect((select count(*) from public.mc_panels where url like '%secreto%') = 0, 'nem Lenda lê rascunho');
commit;

-- ===================================================================== conta nova
begin; set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b1', true);
select public.mc_mark_read('50000000-0000-0000-0000-000000000001');
select pg_temp.expect_fail($$select public.mc_claim_mission('ler')$$, 'conta nova farmar missão');
select pg_temp.expect(not (public.mc_my_missions() ->> 'eligible')::boolean, 'sistema avisa que conta nova ainda não pontua');
commit;

select 'TODOS OS TESTES DA FASE 3 PASSARAM' as resultado;
