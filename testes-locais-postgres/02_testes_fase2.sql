-- ⚠️  NÃO RODE ESTE ARQUIVO NO SUPABASE. Só num Postgres local de teste.
-- Ordem: 00_stub → migração fase 1 → migração fase 2 → este arquivo.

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

-- A, D, E, F: contas antigas e confirmadas · B: sem e-mail confirmado · C: conta recém-criada · Z: admin
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
 ('00000000-0000-0000-0000-00000000000a', 'a@x.com', now(), '{"username":"ana"}'),
 ('00000000-0000-0000-0000-00000000000b', 'b@x.com', null,  '{"username":"bia"}'),
 ('00000000-0000-0000-0000-00000000000c', 'c@x.com', now(), '{"username":"caio"}'),
 ('00000000-0000-0000-0000-00000000000d', 'd@x.com', now(), '{"username":"davi"}'),
 ('00000000-0000-0000-0000-00000000000e', 'e@x.com', now(), '{"username":"eva"}'),
 ('00000000-0000-0000-0000-00000000000f', 'f@x.com', now(), '{"username":"fabio"}'),
 ('00000000-0000-0000-0000-0000000000ff', 'z@x.com', now(), '{"username":"ukezaraa"}');
update public.mc_profiles set created_at = now() - interval '3 days' where username in ('ana','bia','davi','eva','fabio','ukezaraa');
update public.mc_profiles set role = 'admin' where username = 'ukezaraa';

-- ===================================================================== CHAT
begin; set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', true);
select pg_temp.expect_fail($$select public.mc_send_message('geral', 'oi')$$, 'chat sem e-mail confirmado');
commit;

begin; set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000c', true);
select pg_temp.expect_fail($$select public.mc_send_message('geral', 'oi gente')$$, 'chat com conta de 1 minuto (robô)');
commit;

begin; set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', true);
select public.mc_send_message('geral', '  Olá   Conselho!  ');
select pg_temp.expect_fail($$select public.mc_send_message('geral', 'outra rápida')$$, 'modo lento (2 mensagens em 3s)');
select pg_temp.expect_fail($$select public.mc_send_message('teorias', 'olha https://golpe.xyz/pix')$$, 'link');
commit;
begin; set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', true);
select pg_temp.expect_fail($$select public.mc_send_message('jogos', 'me chama no ganhe-robux . com')$$, 'link disfarçado com espaço');
commit;
begin; set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', true);
select pg_temp.expect_fail($$select public.mc_send_message('jogos', 'meu email ana@gmail.com')$$, 'e-mail no chat');
commit;
begin; set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', true);
select pg_temp.expect_fail($$select public.mc_send_message('jogos', 'seu P0RR4 de jogo')$$, 'palavrão com número no lugar de letra');
commit;
begin; set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', true);
select pg_temp.expect_fail($$select public.mc_send_message('apoiadores', 'entrei?')$$, 'sala de apoiador sem plano');
select pg_temp.expect_fail($$select public.mc_send_message('conselho', 'entrei?')$$, 'sala do conselho sem ranking');
select pg_temp.expect_fail($$insert into public.mc_chat_messages (room_id, user_id, username, body, is_admin) values ('geral', auth.uid(), 'ukezaraa', 'falso admin', true)$$, 'inserir mensagem direto fingindo ser admin');
select pg_temp.expect_fail($$update public.mc_chat_messages set body = 'editado' where true$$, 'editar mensagem');
select pg_temp.expect_fail($$delete from public.mc_chat_messages where true$$, 'apagar mensagem');
select pg_temp.expect_fail($$select * from public.mc_chat_removed$$, 'ler mensagens removidas');
select pg_temp.expect_fail($$select * from public.mc_chat_reports$$, 'ler denúncias');
select pg_temp.expect_fail($$select public.mc_mod_hide_message(1)$$, 'membro comum moderar');
select pg_temp.expect_fail($$select public.mc_mod_mute('00000000-0000-0000-0000-00000000000d', 999)$$, 'membro comum silenciar');
select pg_temp.expect_fail($$select public.mc_hide_message_internal(1, 'x')$$, 'função interna de remoção');
select pg_temp.expect_fail($$select public.mc_report_message(1, 'spam')$$, 'denunciar a própria mensagem');
select pg_temp.expect_fail($$update public.mc_profiles set muted_until = null where id = auth.uid()$$, 'tirar o próprio silêncio');
commit;

-- gritaria vira minúscula
begin; set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000d', true);
select public.mc_send_message('geral', 'ESSE EPISODIO FOI SENSACIONAL DEMAIS');
select pg_temp.expect((select body from public.mc_chat_messages order by id desc limit 1) = 'esse episodio foi sensacional demais', 'CAIXA ALTA vira minúscula');
commit;

-- admin pode falar na sala de apoiador e mandar link
begin; set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000ff', true);
select public.mc_send_message('apoiadores', 'novo episódio em https://youtube.com/x');
commit;
begin; set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', true);
select pg_temp.expect((select count(*) from public.mc_chat_messages where room_id = 'apoiadores') = 0, 'sem plano não lê a sala de apoiador');
select pg_temp.expect((select count(*) from public.mc_chat_messages where room_id = 'geral') = 2, 'lê a praça');
commit;
begin; set local role anon;
select pg_temp.expect_fail($$select count(*) from public.mc_chat_messages$$, 'visitante ler chat');
select pg_temp.expect_fail($$select public.mc_send_message('geral', 'oi')$$, 'visitante mandar mensagem');
commit;

-- três denúncias somem com a mensagem
begin; set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000f', true);
select public.mc_send_message('geral', 'compre seguidores baratos chama no privado');
commit;
do $$ begin perform set_config('t.spam', (select id::text from public.mc_chat_messages where username = 'fabio'), false); end $$;
begin; set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', true);
select public.mc_report_message(current_setting('t.spam')::bigint, 'spam');
select public.mc_report_message(current_setting('t.spam')::bigint, 'spam'); -- repetida não conta
commit;
begin; set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000c', true);
select pg_temp.expect_fail($$select public.mc_report_message(current_setting('t.spam')::bigint, 'spam')$$, 'conta nova denunciar');
commit;
begin; set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000d', true);
select public.mc_report_message(current_setting('t.spam')::bigint, 'spam');
select pg_temp.expect((select not hidden from public.mc_chat_messages where id = current_setting('t.spam')::bigint), '2 denúncias ainda não escondem');
commit;
begin; set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000e', true);
select public.mc_report_message(current_setting('t.spam')::bigint, 'golpe');
select pg_temp.expect((select hidden and body like 'mensagem removida%' from public.mc_chat_messages where id = current_setting('t.spam')::bigint), '3 denúncias escondem');
commit;
select pg_temp.expect((select body like 'compre seguidores%' from public.mc_chat_removed where message_id = current_setting('t.spam')::bigint), 'original guardado para o painel');

-- admin silencia pelo chat
begin; set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000ff', true);
select public.mc_mod_mute('00000000-0000-0000-0000-00000000000f', 60);
commit;
begin; set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000f', true);
select pg_temp.expect_fail($$select public.mc_send_message('teorias', 'voltei')$$, 'silenciado falar');
commit;

-- ===================================================================== QUIZ
begin; set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', true);
select pg_temp.expect_fail($$select * from public.mc_quiz_questions$$, 'ler gabarito do quiz');
select pg_temp.expect_fail($$select * from public.mc_quiz_answers$$, 'ler respostas dos outros');
select set_config('t.code', public.mc_quiz_create(), false);
select pg_temp.expect(public.mc_quiz_create() = current_setting('t.code'), 'segunda criação volta para a mesma sala');
commit;
do $$ begin perform set_config('t.room', (select id::text from public.mc_game_rooms where code = current_setting('t.code')), false); end $$;

begin; set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000c', true);
select pg_temp.expect_fail($$select public.mc_quiz_join(current_setting('t.code'))$$, 'conta recém-criada entrar no quiz');
commit;
begin; set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000d', true);
select public.mc_quiz_join(current_setting('t.code'));
select pg_temp.expect_fail($$select public.mc_quiz_start(current_setting('t.room')::uuid)$$, 'convidado começar a partida');
select pg_temp.expect_fail($$update public.mc_game_players set score = 99999 where true$$, 'mudar o próprio placar');
select pg_temp.expect_fail($$update public.mc_game_rooms set status = 'finished' where true$$, 'encerrar partida direto');
commit;

begin; set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', true);
select public.mc_quiz_start(current_setting('t.room')::uuid, 5);
select pg_temp.expect((public.mc_quiz_state(current_setting('t.room')::uuid) ->> 'phase') = 'countdown', 'contagem antes da 1ª pergunta');
select pg_temp.expect((public.mc_quiz_state(current_setting('t.room')::uuid) -> 'question') = 'null'::jsonb, 'pergunta escondida na contagem');
select pg_temp.expect_fail($$select public.mc_quiz_answer(current_setting('t.room')::uuid, 1, 0)$$, 'responder antes de começar');
commit;
-- avança o relógio: rodada 1 começou há 2s (o teste, como dono do banco, olha o gabarito para a Ana acertar)
select set_config('t.correct', (select q.correct::text from public.mc_game_rooms r join public.mc_quiz_questions q on q.id = r.question_ids[1] where r.id = current_setting('t.room')::uuid), false);
update public.mc_game_rooms set started_at = now() - interval '2 seconds', ends_at = now() - interval '2 seconds' + interval '95 seconds' where id = current_setting('t.room')::uuid;

begin; set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', true);
select pg_temp.expect((public.mc_quiz_state(current_setting('t.room')::uuid) ->> 'phase') = 'question', 'fase de pergunta');
select pg_temp.expect((public.mc_quiz_state(current_setting('t.room')::uuid) -> 'question' ->> 'correct') is null, 'gabarito escondido durante a pergunta');
select pg_temp.expect_fail($$select public.mc_quiz_answer(current_setting('t.room')::uuid, 2, 0)$$, 'responder a rodada seguinte');
select pg_temp.expect_fail($$select public.mc_quiz_answer(current_setting('t.room')::uuid, 1, 7)$$, 'opção inexistente');
select public.mc_quiz_answer(current_setting('t.room')::uuid, 1, current_setting('t.correct')::int);
commit;
begin; set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', true);
select pg_temp.expect_fail($$select public.mc_quiz_answer(current_setting('t.room')::uuid, 1, 1)$$, 'responder duas vezes');
select pg_temp.expect((public.mc_quiz_state(current_setting('t.room')::uuid) -> 'players' -> 0 ->> 'score')::int = 0, 'placar não entrega quem acertou antes do tempo acabar');
select pg_temp.expect((public.mc_quiz_state(current_setting('t.room')::uuid) -> 'players' @> '[{"username":"ana","answered_now":true}]'), 'placar mostra que já respondeu');
commit;
begin; set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000e', true);
select pg_temp.expect_fail($$select public.mc_quiz_answer(current_setting('t.room')::uuid, 1, 0)$$, 'quem não está na partida responder');
select pg_temp.expect_fail($$select public.mc_quiz_join(current_setting('t.code'))$$, 'entrar depois de começar');
commit;
begin; set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000d', true);
select public.mc_quiz_answer(current_setting('t.room')::uuid, 1, (current_setting('t.correct')::int + 1) % 2);
commit;
-- rodada 1 já fechou (16s depois do início): fase de revelação
update public.mc_game_rooms set started_at = now() - interval '16 seconds', ends_at = now() - interval '16 seconds' + interval '95 seconds' where id = current_setting('t.room')::uuid;
begin; set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000d', true);
select pg_temp.expect((public.mc_quiz_state(current_setting('t.room')::uuid) ->> 'phase') = 'reveal', 'fase de revelação');
select pg_temp.expect((public.mc_quiz_state(current_setting('t.room')::uuid) -> 'question' ->> 'correct') is not null, 'gabarito aparece depois do tempo');
select pg_temp.expect_fail($$select public.mc_quiz_answer(current_setting('t.room')::uuid, 1, 0)$$, 'responder depois do tempo');
commit;
select username, score, correct, answered from public.mc_game_players where room_id = current_setting('t.room')::uuid order by score desc;

-- fim da partida: pontos de influência entregues uma vez
update public.mc_game_rooms set ends_at = now() - interval '1 second' where id = current_setting('t.room')::uuid;
begin; set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000d', true);
select pg_temp.expect((public.mc_quiz_state(current_setting('t.room')::uuid) ->> 'status') = 'finished', 'partida encerrada');
select public.mc_quiz_state(current_setting('t.room')::uuid);
commit;
select pg_temp.expect((select count(*) from public.mc_points where source = 'quiz') = 1, 'só quem acertou algo pontua (davi errou tudo)');
select pg_temp.expect((select amount from public.mc_points p join public.mc_profiles u on u.id = p.user_id where u.username = 'ana' and source = 'quiz') = 30, 'campeã ganha 30');
update public.mc_game_rooms set status = 'playing' where id = current_setting('t.room')::uuid;
select public.mc_quiz_finalize_internal(current_setting('t.room')::uuid);
select pg_temp.expect((select count(*) from public.mc_points where source = 'quiz') = 1, 'pontos não duplicam se a partida for encerrada de novo');

-- ===================================================================== PALAVRA
begin; set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', true);
select pg_temp.expect_fail($$select * from public.mc_word_bank$$, 'ler banco de palavras');
select pg_temp.expect_fail($$select * from public.mc_word_games$$, 'ler jogos dos outros');
select pg_temp.expect_fail($$select public.mc_word_of_day(current_date)$$, 'pedir a palavra do dia');
select pg_temp.expect((public.mc_word_state() ->> 'answer') is null, 'palavra escondida antes de terminar');
select pg_temp.expect_fail($$select public.mc_word_guess('abc')$$, 'palpite com 3 letras');
select public.mc_word_guess('zzzzz');
select pg_temp.expect_fail($$select public.mc_word_guess('zzzzz')$$, 'mesmo palpite duas vezes');
commit;
select set_config('t.word', (select word from public.mc_word_bank where used_on = public.mc_today()), false);
begin; set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', true);
select public.mc_word_guess(upper(current_setting('t.word')));
select pg_temp.expect((public.mc_word_state() ->> 'solved')::boolean, 'acertou');
select pg_temp.expect((public.mc_word_state() ->> 'answer') = current_setting('t.word'), 'palavra aparece depois de terminar');
select pg_temp.expect_fail($$select public.mc_word_guess('aaaaa')$$, 'jogar de novo no mesmo dia');
commit;
select pg_temp.expect((select amount from public.mc_points p join public.mc_profiles u on u.id = p.user_id where u.username = 'ana' and source = 'palavra') = 25, 'palavra em 2 tentativas = 25 pontos');
begin; set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000c', true);
select public.mc_word_guess(current_setting('t.word'));
commit;
select pg_temp.expect(not exists (select 1 from public.mc_points p join public.mc_profiles u on u.id = p.user_id where u.username = 'caio'), 'conta nova joga mas não ganha pontos');

select public.mc_word_pattern('carro', 'corvo') as "carro x corvo (C?C?C)", public.mc_word_pattern('ossos', 'sonho') as "ossos x sonho";
select pg_temp.expect(public.mc_word_pattern('carro', 'corvo') = 'CACAC', 'cores com letra repetida');
select pg_temp.expect(public.mc_word_pattern('ossos', 'sonho') = 'PPAPA', 'letras repetidas só pintam quantas existem (sonho tem 2 o e 1 s)');

-- ===================================================================== INFLUÊNCIA
begin; set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', true);
select pg_temp.expect_fail($$select public.mc_award(auth.uid(), 5000, 'ajuste', 'hack')$$, 'dar pontos para si');
select pg_temp.expect_fail($$insert into public.mc_points (user_id, amount, source, ref) values (auth.uid(), 5000, 'ajuste', 'x')$$, 'inserir pontos direto');
select pg_temp.expect_fail($$select * from public.mc_points$$, 'ler pontos de todo mundo');
select pg_temp.expect_fail($$select * from public.mc_ranked()$$, 'ranking interno com ids');
select * from public.mc_my_influence();
commit;

-- teto diário de jogos: 90
select public.mc_award('00000000-0000-0000-0000-00000000000a', 60, 'quiz', 'outra-sala-1');
select pg_temp.expect((select coalesce(sum(amount),0) from public.mc_points where user_id = '00000000-0000-0000-0000-00000000000a' and source in ('quiz','palavra')) = 90, 'teto diário de 90 pontos de jogo');

-- ideia usada na história
begin; set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000d', true);
insert into public.mc_ideas (kind, title, body) values ('ideia', 'A aranha tinha irmã', 'um texto bem grande aqui para passar no limite');
commit;
update public.mc_ideas set id = '40000000-0000-0000-0000-000000000001' where title = 'A aranha tinha irmã';
update public.mc_ideas set status = 'usada' where id = '40000000-0000-0000-0000-000000000001';
update public.mc_ideas set status = 'usada', used_in = 'Parte 21' where id = '40000000-0000-0000-0000-000000000001';
select pg_temp.expect((select sum(amount) from public.mc_points where user_id = '00000000-0000-0000-0000-00000000000d' and source like 'ideia%') = 130, 'ideia usada = 130 pontos, uma vez só');

-- ajuste do painel leva a Ana ao nível 2: voto vale 1 + 1
set role service_role;
select public.mc_award('00000000-0000-0000-0000-00000000000a', 450, 'ajuste', 'teste-nivel', 'teste', false);
reset role;
insert into public.mc_polls (id, series, episode_label, question) values ('10000000-0000-0000-0000-000000000001','Fome Herdada','Parte 21','O que a aranha faz?');
insert into public.mc_poll_options (id, poll_id, label, sort) values
 ('20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','Fugir',0),
 ('20000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000001','Lutar',1);
begin; set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', true);
select * from public.mc_my_influence();
select public.mc_cast_vote('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001');
select public.mc_cast_vote('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000002');
commit;
select pg_temp.expect((select weight from public.mc_votes where user_id = '00000000-0000-0000-0000-00000000000a') = 2, 'nível 2 soma +1 no voto');
select pg_temp.expect((select count(*) from public.mc_points where user_id = '00000000-0000-0000-0000-00000000000a' and source = 'voto') = 1, 'trocar voto não dá pontos de novo');

-- Ana entra no top 10 com 150+ e passa a ler a sala do Conselho
begin; set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', true);
select pg_temp.expect(public.mc_can_read_room('conselho'), 'top 10 entra no Conselho de Roteiro');
commit;
begin; set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000e', true);
select pg_temp.expect(not public.mc_can_read_room('conselho'), 'sem pontos fica fora do Conselho');
commit;

begin; set local role anon;
select * from public.mc_influence_board(10);
select pg_temp.expect_fail($$select public.mc_quiz_state(current_setting('t.room')::uuid)$$, 'visitante ver partida');
select pg_temp.expect_fail($$select public.mc_word_state()$$, 'visitante jogar palavra');
commit;

-- banido some do ranking e perde o chat
update public.mc_profiles set banned = true where username = 'ana';
begin; set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', true);
select pg_temp.expect((select count(*) from public.mc_chat_messages) = 0, 'banido não lê o chat');
select pg_temp.expect_fail($$select public.mc_send_message('geral', 'voltei')$$, 'banido falar');
commit;
select pg_temp.expect(not exists (select 1 from public.mc_influence_board(50) where username = 'ana'), 'banido sai do ranking');

select 'TODOS OS TESTES DA FASE 2 PASSARAM' as resultado;
