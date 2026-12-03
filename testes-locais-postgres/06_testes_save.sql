-- ⚠️  NÃO RODE ESTE ARQUIVO NO SUPABASE. Só num Postgres local de teste.
-- Ordem: 00_stub → todas as migrações → este arquivo (banco novo).
-- Testa o save na nuvem do Apocalipse Z e o ranking semanal.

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
 ('00000000-0000-0000-0000-00000000aaaa', 'a@x.com', now(), '{"username":"ana_z"}'),
 ('00000000-0000-0000-0000-00000000bbbb', 'b@x.com', now(), '{"username":"beto_z"}'),
 ('00000000-0000-0000-0000-00000000cccc', 'c@x.com', now(), '{"username":"banido_z"}');
update public.mc_profiles set banned = true where username = 'banido_z';

-- ---------- save com controle de versão (o servidor chama)
select pg_temp.expect(public.zz_gravar_save('00000000-0000-0000-0000-00000000aaaa', '{"nivel":3}', 0, 10) = 1, 'primeiro save vira versão 1');
select pg_temp.expect(public.zz_gravar_save('00000000-0000-0000-0000-00000000aaaa', '{"nivel":4}', 1, 10) = 2, 'celular grava a versão 2');
select pg_temp.expect(public.zz_gravar_save('00000000-0000-0000-0000-00000000aaaa', '{"nivel":1}', 1, 10) = -2, 'PC com versão velha não apaga o progresso do celular');
select pg_temp.expect(public.zz_gravar_save('00000000-0000-0000-0000-00000000aaaa', '{"nivel":1}', 0, 10) = -2, 'aparelho novo não sobrescreve save existente sem perguntar');
select pg_temp.expect(public.zz_gravar_save('00000000-0000-0000-0000-00000000bbbb', '{"nivel":1}', 5, 10) = 0, 'versão inventada para conta sem save');
select pg_temp.expect((select (dados->>'nivel')::int = 4 and versao = 2 from public.zz_saves where user_id = '00000000-0000-0000-0000-00000000aaaa'), 'save certo guardado');
select pg_temp.expect_fail($$insert into public.zz_saves (user_id, dados) values ('00000000-0000-0000-0000-00000000bbbb', '[1,2]')$$, 'save que não é objeto');

begin; set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000aaaa', true);
select pg_temp.expect((select count(*) = 1 from public.zz_saves), 'ana lê o próprio save');
select pg_temp.expect_fail($$update public.zz_saves set dados = '{"nivel":999}' where user_id = auth.uid()$$, 'editar o save direto no banco');
select pg_temp.expect_fail($$insert into public.zz_saves (user_id, dados) values (auth.uid(), '{}')$$, 'criar save direto');
select pg_temp.expect_fail($$delete from public.zz_saves where user_id = auth.uid()$$, 'apagar save direto');
select pg_temp.expect_fail($$select public.zz_gravar_save(auth.uid(), '{"nivel":999}', 2, 10)$$, 'chamar a gravação pelo navegador');
commit;

begin; set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000bbbb', true);
select pg_temp.expect((select count(*) = 0 from public.zz_saves), 'beto não vê o save da ana');
commit;
begin; set local role anon;
select pg_temp.expect_fail($$select * from public.zz_saves$$, 'visitante não lê saves');
commit;

-- ---------- ranking semanal
insert into public.zz_raids (user_id, zona, modo, started_at, finished_at, resultado) values
 ('00000000-0000-0000-0000-00000000aaaa', 'suburbio', 'raid', now() - interval '10 min', now(), '{"extraido":true,"onda":5,"abates":100,"chefes":["acougueiro"],"suspeito":false}'),
 ('00000000-0000-0000-0000-00000000bbbb', 'centro', 'sobrevivencia', now() - interval '20 min', now(), '{"extraido":false,"onda":12,"abates":300,"chefes":[],"suspeito":false}'),
 ('00000000-0000-0000-0000-00000000bbbb', 'centro', 'raid', now() - interval '5 min', now(), '{"extraido":true,"onda":5,"abates":9999,"chefes":["rainha","rainha"],"suspeito":true}'),
 ('00000000-0000-0000-0000-00000000cccc', 'centro', 'raid', now() - interval '5 min', now(), '{"extraido":true,"onda":5,"abates":5000,"chefes":[],"suspeito":false}'),
 ('00000000-0000-0000-0000-00000000aaaa', 'centro', 'raid', now() - interval '30 days', now() - interval '29 days', '{"extraido":true,"onda":5,"abates":5000,"chefes":[],"suspeito":false}');
begin; set local role anon;
select pg_temp.expect((select count(*) = 2 from public.zz_ranking_semana('pontos', 50)), 'semana sem banido');
select pg_temp.expect((select abates = 100 from public.zz_ranking_semana('pontos', 50) where username = 'ana_z'), 'raid de semana passada não conta');
select pg_temp.expect((select abates = 300 from public.zz_ranking_semana('pontos', 50) where username = 'beto_z'), 'raid suspeita não conta');
select pg_temp.expect((select username = 'beto_z' from public.zz_ranking_semana('pontos', 50) where pos = 1), 'pontos: beto 1º (210 contra 135)');
select pg_temp.expect((select username = 'ana_z' from public.zz_ranking_semana('chefes', 50) where pos = 1), 'chefes: ana 1ª');
select pg_temp.expect((select username = 'beto_z' and melhor_onda = 12 from public.zz_ranking_semana('onda', 50) where pos = 1), 'onda: beto 1º (só Sobrevivência)');
select pg_temp.expect((select melhor_onda = 0 from public.zz_ranking_semana('onda', 50) where username = 'ana_z'), 'onda de raid normal não conta como Sobrevivência');
commit;

select 'TODOS OS TESTES DO SAVE E DA SEMANA PASSARAM' as resultado;
