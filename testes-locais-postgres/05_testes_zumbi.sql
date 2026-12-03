-- ⚠️  NÃO RODE ESTE ARQUIVO NO SUPABASE. Só num Postgres local de teste.
-- Ordem: 00_stub → todas as migrações → este arquivo (banco novo).
-- Testa a economia do Apocalipse Z: Cérebros, loja de cosméticos, ranking e pagamentos de pacote.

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

-- A: compradora · B: outro membro · X: banido
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
 ('00000000-0000-0000-0000-00000000aaaa', 'a@x.com', now(), '{"username":"ana_z"}'),
 ('00000000-0000-0000-0000-00000000bbbb', 'b@x.com', now(), '{"username":"beto_z"}'),
 ('00000000-0000-0000-0000-00000000cccc', 'c@x.com', now(), '{"username":"banido_z"}');
update public.mc_profiles set banned = true where username = 'banido_z';

-- ---------- pagamento de pacote (feito pelo servidor)
insert into public.mc_payments (id, user_id, pack_id, amount_cents, status, provider_payment_id, method)
values ('11111111-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000aaaa', 'pote', 1000, 'pending', '9001', 'pix');
select pg_temp.expect_fail($$insert into public.mc_payments (user_id, plan_id, pack_id, amount_cents) values ('00000000-0000-0000-0000-00000000aaaa', null, null, 100)$$, 'pagamento sem plano nem pacote');
select pg_temp.expect_fail($$select public.mc_activate_payment('9001', 1)$$, 'ativar pacote com valor errado');
select public.mc_activate_payment('9001', 1000);
select public.mc_activate_payment('9001', 1000);   -- webhook repetido
select pg_temp.expect((select cerebros = 275 from public.zz_wallets where user_id = '00000000-0000-0000-0000-00000000aaaa'), 'pacote Pote credita 250 + 25 só uma vez');
select pg_temp.expect((select count(*) = 1 from public.zz_ledger where reason = 'pacote'), 'extrato com 1 crédito');

-- ---------- o membro tentando se dar Cérebros
begin; set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000aaaa', true);
select pg_temp.expect_fail($$update public.zz_wallets set cerebros = 999999 where user_id = auth.uid()$$, 'editar a própria carteira');
select pg_temp.expect_fail($$insert into public.zz_wallets (user_id, cerebros) values (auth.uid(), 5000)$$, 'criar carteira cheia');
select pg_temp.expect_fail($$insert into public.zz_ledger (user_id, delta, reason) values (auth.uid(), 5000, 'admin')$$, 'escrever no extrato');
select pg_temp.expect_fail($$select public.zz_credit(auth.uid(), 5000, 'admin', null)$$, 'chamar a função de crédito');
select pg_temp.expect_fail($$select public.mc_activate_payment('9001', 1000)$$, 'ativar pagamento pelo navegador');
select pg_temp.expect_fail($$insert into public.zz_owned_cosmetics (user_id, cosmetic_id, source) values (auth.uid(), 'coroa_rainha', 'reliquia')$$, 'se dar uma relíquia');
select pg_temp.expect_fail($$update public.zz_cosmetics set price = 1 where id = 'jetpack'$$, 'baixar o preço do catálogo');
select pg_temp.expect_fail($$update public.zz_players set poder = 999999 where user_id = auth.uid()$$, 'editar o próprio poder');
select pg_temp.expect_fail($$insert into public.zz_raids (user_id, zona, modo) values (auth.uid(), 'suburbio', 'raid')$$, 'criar bilhete de raid');
select pg_temp.expect_fail($$select public.zz_revoke_pack('11111111-0000-0000-0000-000000000001')$$, 'chamar estorno');
-- ---------- loja
select pg_temp.expect_fail($$select public.zz_buy_cosmetic('coroa_rainha')$$, 'comprar relíquia (não vende)');
select pg_temp.expect_fail($$select public.zz_buy_cosmetic('sobrevivente')$$, 'comprar item grátis');
select pg_temp.expect_fail($$select public.zz_buy_cosmetic('jetpack')$$, 'comprar sem saldo (1200 > 275)');
select pg_temp.expect_fail($$select public.zz_buy_cosmetic('nao_existe')$$, 'item inexistente');
select pg_temp.expect((public.zz_buy_cosmetic('terno') ->> 'cerebros')::int = 25, 'compra o Terno (275 - 250)');
select pg_temp.expect_fail($$select public.zz_buy_cosmetic('terno')$$, 'comprar o mesmo item duas vezes');
select pg_temp.expect((select count(*) = 1 from public.zz_owned_cosmetics), 'vê só os próprios itens');
select pg_temp.expect((select count(*) = 1 from public.zz_wallets), 'vê só a própria carteira');
commit;

begin; set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000bbbb', true);
select pg_temp.expect((select count(*) = 0 from public.zz_wallets), 'B não vê a carteira de A');
select pg_temp.expect((select count(*) = 0 from public.zz_ledger), 'B não vê o extrato de A');
select pg_temp.expect((select count(*) = 0 from public.zz_owned_cosmetics), 'B não vê os itens de A');
select pg_temp.expect((select count(*) = 0 from public.mc_payments), 'B não vê o pagamento de A');
select pg_temp.expect_fail($$select public.zz_buy_cosmetic('panela')$$, 'B sem carteira não compra');
commit;

begin; set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000cccc', true);
select pg_temp.expect_fail($$select public.zz_buy_cosmetic('panela')$$, 'banido não compra');
commit;

begin; set local role anon;
select pg_temp.expect_fail($$select public.zz_buy_cosmetic('panela')$$, 'visitante não compra');
select pg_temp.expect_fail($$select * from public.zz_players$$, 'visitante não lê a tabela de jogadores');
select pg_temp.expect_fail($$select * from public.zz_wallets$$, 'visitante não lê carteiras');
select pg_temp.expect((select count(*) = 4 from public.zz_credit_packs), 'visitante vê os pacotes');
commit;

-- ---------- ranking (o servidor grava os jogadores)
insert into public.zz_players (user_id, nivel, raids, poder) values
 ('00000000-0000-0000-0000-00000000aaaa', 10, 3, 1500),
 ('00000000-0000-0000-0000-00000000bbbb', 5, 1, 800),
 ('00000000-0000-0000-0000-00000000cccc', 99, 9, 99999);
begin; set local role anon;
select pg_temp.expect((select count(*) = 2 from public.zz_ranking(50)), 'ranking sem o banido');
select pg_temp.expect((select username = 'ana_z' and pos = 1 from public.zz_ranking(50) limit 1), 'ana em 1º');
select pg_temp.expect_fail($$select * from public.zz_my_rank()$$, 'visitante sem posição');
commit;
begin; set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000bbbb', true);
select pg_temp.expect((select pos = 2 from public.zz_my_rank()), 'beto vê a própria posição (2º)');
commit;

-- ---------- estorno do pacote
select public.zz_revoke_pack('11111111-0000-0000-0000-000000000001');
select public.zz_revoke_pack('11111111-0000-0000-0000-000000000001');
select pg_temp.expect((select cerebros = -250 from public.zz_wallets where user_id = '00000000-0000-0000-0000-00000000aaaa'), 'estorno tira 275 uma vez só (saldo negativo)');
begin; set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000aaaa', true);
select pg_temp.expect_fail($$select public.zz_buy_cosmetic('forno')$$, 'saldo negativo bloqueia a loja');
commit;

-- ---------- plano continua funcionando
insert into public.mc_payments (id, user_id, plan_id, amount_cents, status, provider_payment_id)
select '11111111-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000bbbb', id, price_cents, 'pending', '9002' from public.mc_plans order by tier limit 1;
select public.mc_activate_payment('9002', (select amount_cents from public.mc_payments where provider_payment_id = '9002'));
select pg_temp.expect((select count(*) = 1 from public.mc_memberships where user_id = '00000000-0000-0000-0000-00000000bbbb'), 'pagamento de plano ainda ativa o plano');
select pg_temp.expect((select coalesce(sum(cerebros), 0) = 0 from public.zz_wallets where user_id = '00000000-0000-0000-0000-00000000bbbb'), 'plano não dá Cérebros');

select 'TODOS OS TESTES DO APOCALIPSE Z PASSARAM' as resultado;
