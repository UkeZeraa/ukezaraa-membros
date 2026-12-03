-- ⚠️  NÃO RODE ESTE ARQUIVO NO SUPABASE. Só num Postgres local de teste.
-- Ordem: 00_stub → todas as migrações → este arquivo (banco novo).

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

-- E: cadastro por e-mail · G: Google (metadados do Google, sem "username") · H: outro Google
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
 ('00000000-0000-0000-0000-0000000000e1', 'e@x.com', now(), '{"username":"ana"}'),
 ('00000000-0000-0000-0000-0000000000a1', 'felipe@gmail.com', now(), '{"full_name":"Felipe Nome Real","name":"Felipe Nome Real","email":"felipe@gmail.com","avatar_url":"https://x/a.png"}'),
 ('00000000-0000-0000-0000-0000000000a2', 'outra@gmail.com', now(), '{"full_name":"Outra Pessoa"}');
update public.mc_profiles set created_at = now() - interval '2 days';

select pg_temp.expect((select onboarded from public.mc_profiles where username = 'ana'), 'cadastro por e-mail já nasce completo');
select pg_temp.expect((select not onboarded and username like 'membro\_%' from public.mc_profiles where id = '00000000-0000-0000-0000-0000000000a1'), 'Google nasce com @ provisório');
select pg_temp.expect(not exists (select 1 from public.mc_profiles where display_name ilike '%Nome Real%' or username ilike '%felipe%'), 'nome real e e-mail do Google não viram públicos');

begin; set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);
select pg_temp.expect_fail($$select public.mc_send_message('geral', 'oi')$$, 'chat antes de escolher o @');
select pg_temp.expect_fail($$select public.mc_quiz_create()$$, 'quiz antes de escolher o @');
select pg_temp.expect_fail($$update public.mc_profiles set onboarded = true where id = auth.uid()$$, 'pular o cadastro mexendo na coluna');
select pg_temp.expect_fail($$update public.mc_profiles set username = 'ukezaraa' where id = auth.uid()$$, 'trocar o @ direto na tabela');
select pg_temp.expect_fail($$select public.mc_complete_onboarding('ana', 'X', '')$$, '@ já usado');
select pg_temp.expect_fail($$select public.mc_complete_onboarding('membro_123', 'X', '')$$, '@ reservado');
select pg_temp.expect_fail($$select public.mc_complete_onboarding('<script>', 'X', '')$$, '@ com símbolos');
select pg_temp.expect_fail($$select public.mc_complete_onboarding('teia_mestre', '', '')$$, 'nome vazio');
select public.mc_complete_onboarding('Teia_Mestre', 'Mestre da Teia', '@Teia.IG');
select pg_temp.expect((select username = 'teia_mestre' and instagram = 'teia.ig' and onboarded from public.mc_profiles where id = auth.uid()), 'cadastro completo');
select pg_temp.expect_fail($$select public.mc_complete_onboarding('outro_nome', 'X', '')$$, 'trocar o @ de novo depois');
select public.mc_send_message('geral', 'cheguei pelo Google');
commit;

begin; set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a2', true);
select pg_temp.expect_fail($$select public.mc_complete_onboarding('teia_mestre', 'Copia', '')$$, 'pegar o @ de quem acabou de escolher');
commit;
begin; set local role anon;
select pg_temp.expect_fail($$select public.mc_complete_onboarding('anon_x', 'X', '')$$, 'visitante');
commit;

select 'TODOS OS TESTES DO LOGIN GOOGLE PASSARAM' as resultado;
