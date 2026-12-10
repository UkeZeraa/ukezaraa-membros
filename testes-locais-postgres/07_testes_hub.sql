-- ⚠️  NÃO RODE ESTE ARQUIVO NO SUPABASE. Só num Postgres local de teste.
-- Ordem: 00_stub → todas as migrações → este arquivo (banco novo).
-- Testa os episódios que vêm do UkeZaraa Hub e a votação ligada a cada vídeo.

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

insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
 ('00000000-0000-0000-0000-00000000aaaa', 'a@x.com', now(), '{"username":"ana_h"}');
insert into public.mc_stories (id, title) values ('renasci-como-aranha', 'Renasci como Aranha');

-- ---------- o servidor (service_role) grava o que o Hub manda
begin; set local role service_role;
insert into public.mc_hub_videos (id, hub_id, network, permalink, title, published_at, story_id, part, views, likes, comments)
values ('11111111-1111-1111-1111-111111111111', 'post-31', 'instagram', 'https://www.instagram.com/reel/Dguzlz7uYxZ/',
        'O Irmão de Armadura · Parte 31', now(), 'renasci-como-aranha', 31, 12000, 900, 340);
insert into public.mc_hub_videos (id, hub_id, network, permalink, title, published_at, hidden)
values ('22222222-2222-2222-2222-222222222222', 'post-x', 'instagram', 'https://www.instagram.com/reel/AAAAAAA/', 'Escondido', now(), true);
-- o mesmo post do Hub em outra rede é outro vídeo
insert into public.mc_hub_videos (hub_id, network, permalink, published_at)
values ('post-31', 'tiktok', 'https://www.tiktok.com/@ukezaraaa/video/1', now());
select pg_temp.expect_fail($$insert into public.mc_hub_videos (hub_id, network, permalink, published_at)
  values ('post-31', 'instagram', 'https://www.instagram.com/reel/B/', now())$$, 'mesmo vídeo duas vezes na mesma rede');
select pg_temp.expect_fail($$insert into public.mc_hub_videos (hub_id, network, permalink, published_at)
  values ('p2', 'instagram', 'javascript:alert(1)', now())$$, 'link que não é https');
select pg_temp.expect_fail($$insert into public.mc_hub_videos (hub_id, network, permalink, published_at)
  values ('p3', 'orkut', 'https://x.com/', now())$$, 'rede desconhecida');
select pg_temp.expect_fail($$insert into public.mc_hub_videos (hub_id, network, permalink, published_at, views)
  values ('p4', 'instagram', 'https://x.com/', now(), -5)$$, 'métrica negativa');

insert into public.mc_polls (id, series, episode_label, question, status, video_id, source)
values ('33333333-3333-3333-3333-333333333333', 'Renasci como Aranha', 'Parte 31', 'Voltar pro irmão ou correr pro castelo?', 'aberta',
        '11111111-1111-1111-1111-111111111111', 'hub');
insert into public.mc_poll_options (id, poll_id, label, hub_key, instagram_votes, sort) values
 ('44444444-4444-4444-4444-44444444000a', '33333333-3333-3333-3333-333333333333', 'Voltar pro irmão', 'A', 120, 0),
 ('44444444-4444-4444-4444-44444444000b', '33333333-3333-3333-3333-333333333333', 'Correr pro castelo', 'B', 80, 1);
select pg_temp.expect((select site_weight_pct = 50 from public.mc_polls where id = '33333333-3333-3333-3333-333333333333'), 'peso do site começa em 50%');
select pg_temp.expect_fail($$update public.mc_polls set site_weight_pct = 150 where id = '33333333-3333-3333-3333-333333333333'$$, 'peso acima de 100%');
select pg_temp.expect_fail($$insert into public.mc_polls (series, episode_label, question, video_id)
  values ('x', 'y', 'outra votação', '11111111-1111-1111-1111-111111111111')$$, 'duas votações para o mesmo vídeo');
select pg_temp.expect_fail($$update public.mc_poll_options set hub_key = 'AB' where poll_id = '33333333-3333-3333-3333-333333333333'$$, 'chave de opção inválida');
insert into public.mc_hub_syncs (received, created, polls) values (3, 3, 1);
commit;

-- ---------- visitante sem conta
begin; set local role anon;
select pg_temp.expect((select count(*) = 2 from public.mc_hub_videos), 'visitante vê os vídeos publicados (escondido fica de fora)');
select pg_temp.expect((select views = 12000 from public.mc_hub_videos where id = '11111111-1111-1111-1111-111111111111'), 'visitante vê as métricas');
select pg_temp.expect_fail($$select hidden from public.mc_hub_videos$$, 'ler coluna interna (hidden)');
select pg_temp.expect_fail($$select hub_id from public.mc_hub_videos$$, 'ler o id interno do Hub');
select pg_temp.expect_fail($$select * from public.mc_hub_syncs$$, 'ler o registro de sincronizações');
select pg_temp.expect_fail($$insert into public.mc_hub_videos (hub_id, network, permalink, published_at) values ('h', 'instagram', 'https://x.com/', now())$$, 'visitante criando vídeo');
select pg_temp.expect((select video_id = '11111111-1111-1111-1111-111111111111' and site_weight_pct = 50
                       from public.mc_polls where id = '33333333-3333-3333-3333-333333333333'), 'visitante vê o vídeo e o peso da votação');
select pg_temp.expect((select count(*) = 2 from public.mc_poll_results('33333333-3333-3333-3333-333333333333')), 'resultado público da votação do vídeo');
commit;

-- ---------- membro logado
begin; set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000aaaa', true);
select pg_temp.expect_fail($$update public.mc_hub_videos set views = 999999999$$, 'membro inflando as métricas');
select pg_temp.expect_fail($$update public.mc_poll_options set instagram_votes = 999999$$, 'membro inflando os votos do Instagram');
select pg_temp.expect_fail($$update public.mc_polls set site_weight_pct = 100$$, 'membro mudando o peso do site');
select pg_temp.expect_fail($$delete from public.mc_hub_videos$$, 'membro apagando episódios');
select public.mc_cast_vote('33333333-3333-3333-3333-333333333333', '44444444-4444-4444-4444-44444444000a');
commit;

select pg_temp.expect((select weighted = 1 and instagram_votes = 120 from public.mc_poll_results('33333333-3333-3333-3333-333333333333')
                       where option_id = '44444444-4444-4444-4444-44444444000a'), 'voto no episódio conta com peso e junta com o Instagram');

-- ---------- apagar o vídeo não apaga a votação (fica no histórico)
delete from public.mc_hub_videos where id = '11111111-1111-1111-1111-111111111111';
select pg_temp.expect((select video_id is null from public.mc_polls where id = '33333333-3333-3333-3333-333333333333'), 'votação continua sem o vídeo');

\echo 'Todos os testes do Hub passaram.'
