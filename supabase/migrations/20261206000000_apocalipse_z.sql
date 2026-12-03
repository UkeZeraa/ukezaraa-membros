-- =====================================================================
-- Apocalipse Z dentro do site: ranking de poder, Cérebros (moeda premium),
-- cosméticos e relíquias dos chefes.
--
-- Regras de segurança (mesmo padrão do resto do site):
-- * Cérebros só entram por pagamento aprovado no Mercado Pago (mc_activate_payment)
--   ou por ajuste manual de admin. Ninguém escreve na carteira direto.
-- * Toda mudança de saldo fica registrada em zz_ledger.
-- * Ranking, carteira e inventário são escritos pelo servidor (service_role);
--   o membro só lê o que é dele. A compra de cosmético roda numa função que
--   confere preço e saldo no banco, com a carteira travada (for update).
-- =====================================================================

-- ---------------------------------------------------------------- pacotes de Cérebros
create table public.zz_credit_packs (
  id           text primary key check (id ~ '^[a-z0-9_-]{2,40}$'),
  name         text not null check (char_length(name) between 1 and 40),
  cerebros     int  not null check (cerebros > 0),
  bonus        int  not null default 0 check (bonus >= 0),
  price_cents  int  not null check (price_cents >= 100),
  sort         int  not null default 0,
  active       boolean not null default true
);

insert into public.zz_credit_packs (id, name, cerebros, bonus, price_cents, sort) values
  ('punhado',   'Punhado de Cérebros',   100,   0,  500, 1),
  ('pote',      'Pote de Cérebros',      250,  25, 1000, 2),
  ('balde',     'Balde de Cérebros',     700, 100, 2500, 3),
  ('geladeira', 'Geladeira de Cérebros', 1600, 400, 5000, 4);

-- ---------------------------------------------------------------- pagamentos: plano OU pacote
alter table public.mc_payments alter column plan_id drop not null;
alter table public.mc_payments add column pack_id text references public.zz_credit_packs(id);
alter table public.mc_payments add column method text not null default 'pix' check (method in ('pix', 'card'));
alter table public.mc_payments add constraint mc_payments_um_item check ((plan_id is null) <> (pack_id is null));

-- ---------------------------------------------------------------- carteira e extrato
create table public.zz_wallets (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  -- pode ficar negativo depois de um estorno/chargeback: aí a loja fica bloqueada
  cerebros   int  not null default 0,
  updated_at timestamptz not null default now()
);

create table public.zz_ledger (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references auth.users(id) on delete cascade,
  delta      int  not null check (delta <> 0),
  reason     text not null check (reason in ('pacote', 'estorno', 'cosmetico', 'admin')),
  ref        text,
  created_at timestamptz not null default now()
);
create index zz_ledger_user_idx on public.zz_ledger (user_id, created_at desc);

-- ---------------------------------------------------------------- cosméticos
-- O catálogo mora no banco para o preço nunca vir do navegador.
-- price null = não vende (grátis, por nível ou relíquia de chefe).
create table public.zz_cosmetics (
  id      text primary key check (id ~ '^[a-z0-9_]{2,40}$'),
  slot    text not null check (slot in ('roupa', 'cabeca', 'maos', 'costas')),
  name    text not null,
  rarity  int  not null check (rarity between 0 and 6),
  price   int  check (price is null or price > 0),
  boss    text check (boss is null or boss in ('acougueiro', 'chefe', 'colosso', 'rainha')),
  level   int  check (level is null or level between 1 and 999),
  free    boolean not null default false,
  active  boolean not null default true
);

insert into public.zz_cosmetics (id, slot, name, rarity, price, boss, level, free) values
  ('sobrevivente',    'roupa',  'Sobrevivente',                0, null, null,         null, true),
  ('recruta',         'roupa',  'Recruta',                     1, null, null,         5,    false),
  ('medico',          'roupa',  'Jaleco de Plantão',           1, null, null,         10,   false),
  ('terno',           'roupa',  'Terno de Velório',            2, 250,  null,         null, false),
  ('pijama_dino',     'roupa',  'Pijama de Dinossauro',        3, 400,  null,         null, false),
  ('banana',          'roupa',  'Fantasia de Banana',          3, 450,  null,         null, false),
  ('astronauta',      'roupa',  'Traje de Astronauta',         4, 900,  null,         null, false),
  ('avental_acougue', 'roupa',  'Avental do Açougueiro',       6, null, 'acougueiro', null, false),
  ('bone',            'cabeca', 'Boné Virado',                 0, null, null,         null, true),
  ('capacete',        'cabeca', 'Capacete Tático',             1, null, null,         8,    false),
  ('panela',          'cabeca', 'Panela na Cabeça',            1, 120,  null,         null, false),
  ('cone',            'cabeca', 'Cone de Trânsito',            2, 180,  null,         null, false),
  ('viking',          'cabeca', 'Capacete Viking',             3, 350,  null,         null, false),
  ('pato',            'cabeca', 'Cabeça de Pato de Borracha',  4, 600,  null,         null, false),
  ('melancia',        'cabeca', 'Capacete de Melancia',        6, null, 'chefe',      null, false),
  ('coroa_rainha',    'cabeca', 'Coroa da Rainha',             6, null, 'rainha',     null, false),
  ('luva_tatica',     'maos',   'Luvas Táticas',               0, null, null,         null, true),
  ('forno',           'maos',   'Luvas de Forno Floridas',     1, 100,  null,         null, false),
  ('boxe',            'maos',   'Luvas de Boxe',               2, 220,  null,         null, false),
  ('espuma',          'maos',   'Mãozona de Espuma Nº1',       3, 320,  null,         null, false),
  ('luva_ouro',       'maos',   'Manoplas de Ouro',            6, null, 'colosso',    null, false),
  ('mochila',         'costas', 'Mochila Tática',              0, null, null,         null, true),
  ('feira',           'costas', 'Sacola de Feira',             1, 90,   null,         null, false),
  ('isopor',          'costas', 'Isopor de Praia',             2, 200,  null,         null, false),
  ('unicornio',       'costas', 'Mochila de Unicórnio',        3, 380,  null,         null, false),
  ('jetpack',         'costas', 'Jetpack Furado',              5, 1200, null,         null, false),
  ('ovo_ninhada',     'costas', 'Ovo da Ninhada',              6, null, 'rainha',     null, false),
  ('cutelo_costas',   'costas', 'Cutelo nas Costas',           6, null, 'acougueiro', null, false);

create table public.zz_owned_cosmetics (
  user_id     uuid not null references auth.users(id) on delete cascade,
  cosmetic_id text not null references public.zz_cosmetics(id),
  source      text not null check (source in ('compra', 'reliquia', 'admin')),
  created_at  timestamptz not null default now(),
  primary key (user_id, cosmetic_id)
);

-- ---------------------------------------------------------------- jogadores (ranking)
create table public.zz_players (
  user_id              uuid primary key references auth.users(id) on delete cascade,
  -- informado pelo jogo (com limites no servidor)
  nivel                int  not null default 1 check (nivel between 1 and 999),
  conquistas           int  not null default 0 check (conquistas between 0 and 200),
  primaria             jsonb,
  secundaria           jsonb,
  visual               jsonb not null default '{}'::jsonb,
  -- contado pelo servidor a partir das raids conferidas
  raids                int  not null default 0,
  extracoes            int  not null default 0,
  abates               int  not null default 0,
  chefes               int  not null default 0,
  melhor_onda          int  not null default 0,
  melhor_sobrevivencia int  not null default 0,
  poder                int  not null default 0,
  updated_at           timestamptz not null default now(),
  created_at           timestamptz not null default now()
);
create index zz_players_poder_idx on public.zz_players (poder desc, updated_at);

-- Bilhete de raid: o servidor anota a hora do início e confere a duração no fim.
create table public.zz_raids (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  zona        text not null check (zona ~ '^[a-z]{2,20}$'),
  modo        text not null check (modo ~ '^[a-z]{2,20}$'),
  started_at  timestamptz not null default now(),
  finished_at timestamptz,
  resultado   jsonb
);
create index zz_raids_user_idx on public.zz_raids (user_id, started_at desc);

-- ---------------------------------------------------------------- funções
-- Credita Cérebros (só o servidor chama).
create or replace function public.zz_credit(p_user uuid, p_delta int, p_reason text, p_ref text)
returns int language plpgsql security definer set search_path = '' as $$
declare v_saldo int;
begin
  insert into public.zz_wallets as w (user_id, cerebros) values (p_user, p_delta)
  on conflict (user_id) do update set cerebros = w.cerebros + excluded.cerebros, updated_at = now()
  returning w.cerebros into v_saldo;
  insert into public.zz_ledger (user_id, delta, reason, ref) values (p_user, p_delta, p_reason, p_ref);
  return v_saldo;
end;
$$;

-- Libera o pagamento aprovado: plano (como antes) ou pacote de Cérebros.
create or replace function public.mc_activate_payment(p_provider_payment_id text, p_amount_cents int)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_pay  public.mc_payments;
  v_plan public.mc_plans;
  v_pack public.zz_credit_packs;
begin
  select * into v_pay from public.mc_payments
  where provider_payment_id = p_provider_payment_id
  for update;

  if not found then
    raise exception 'pagamento não encontrado';
  end if;
  if v_pay.status = 'approved' then
    return;
  end if;
  if p_amount_cents <> v_pay.amount_cents then
    raise exception 'valor divergente';
  end if;

  update public.mc_payments set status = 'approved', paid_at = now() where id = v_pay.id;

  if v_pay.pack_id is not null then
    select * into v_pack from public.zz_credit_packs where id = v_pay.pack_id;
    perform public.zz_credit(v_pay.user_id, v_pack.cerebros + v_pack.bonus, 'pacote', v_pay.id::text);
    insert into public.mc_audit_log (actor, action, target, meta)
    values (v_pay.user_id, 'payment.approved', v_pay.id::text,
            jsonb_build_object('pack', v_pack.id, 'cerebros', v_pack.cerebros + v_pack.bonus, 'amount_cents', v_pay.amount_cents, 'method', v_pay.method));
    return;
  end if;

  select * into v_plan from public.mc_plans where id = v_pay.plan_id;

  insert into public.mc_memberships as m (user_id, plan_id, tier, expires_at)
  values (v_pay.user_id, v_plan.id, v_plan.tier, now() + make_interval(days => v_plan.duration_days))
  on conflict (user_id) do update set
    plan_id    = excluded.plan_id,
    tier       = excluded.tier,
    expires_at = greatest(m.expires_at, now()) + make_interval(days => v_plan.duration_days),
    updated_at = now();

  insert into public.mc_audit_log (actor, action, target, meta)
  values (v_pay.user_id, 'payment.approved', v_pay.id::text,
          jsonb_build_object('plan', v_plan.id, 'amount_cents', v_pay.amount_cents));
end;
$$;

-- Estorno/chargeback de um pacote: tira os Cérebros (o saldo pode ficar negativo).
create or replace function public.zz_revoke_pack(p_payment uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_pay  public.mc_payments;
  v_pack public.zz_credit_packs;
begin
  select * into v_pay from public.mc_payments where id = p_payment for update;
  if not found or v_pay.pack_id is null then return; end if;
  if exists (select 1 from public.zz_ledger where reason = 'estorno' and ref = v_pay.id::text) then return; end if;
  if not exists (select 1 from public.zz_ledger where reason = 'pacote' and ref = v_pay.id::text) then return; end if;
  select * into v_pack from public.zz_credit_packs where id = v_pay.pack_id;
  perform public.zz_credit(v_pay.user_id, -(v_pack.cerebros + v_pack.bonus), 'estorno', v_pay.id::text);
end;
$$;

-- Compra de cosmético pelo próprio membro logado. Preço e saldo conferidos aqui.
create or replace function public.zz_buy_cosmetic(p_item text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid   uuid := auth.uid();
  v_item  public.zz_cosmetics;
  v_saldo int;
begin
  if v_uid is null then raise exception 'entre na sua conta'; end if;
  if exists (select 1 from public.mc_profiles where id = v_uid and banned) then raise exception 'conta bloqueada'; end if;

  select * into v_item from public.zz_cosmetics where id = p_item and active;
  if not found or v_item.price is null then raise exception 'esse item não está à venda'; end if;
  if exists (select 1 from public.zz_owned_cosmetics where user_id = v_uid and cosmetic_id = v_item.id) then
    raise exception 'você já tem esse item';
  end if;

  insert into public.zz_wallets (user_id) values (v_uid) on conflict do nothing;
  select cerebros into v_saldo from public.zz_wallets where user_id = v_uid for update;
  if v_saldo < v_item.price then raise exception 'Cérebros insuficientes'; end if;

  v_saldo := public.zz_credit(v_uid, -v_item.price, 'cosmetico', v_item.id);
  insert into public.zz_owned_cosmetics (user_id, cosmetic_id, source) values (v_uid, v_item.id, 'compra');
  insert into public.mc_audit_log (actor, action, target, meta)
  values (v_uid, 'zumbi.cosmetic_bought', v_item.id, jsonb_build_object('price', v_item.price));

  return jsonb_build_object(
    'cerebros', v_saldo,
    'cosmeticos', (select coalesce(jsonb_agg(cosmetic_id order by created_at), '[]'::jsonb)
                   from public.zz_owned_cosmetics where user_id = v_uid));
end;
$$;

-- Ranking público: só @ (nunca nome real ou e-mail), sem contas banidas ou sem @ escolhido.
create or replace function public.zz_ranking(p_limit int default 100)
returns table (pos bigint, username text, nivel int, extracoes int, chefes int, melhor_onda int,
               melhor_sobrevivencia int, poder int, primaria jsonb, visual jsonb)
language sql stable security definer set search_path = '' as $$
  select row_number() over (order by p.poder desc, p.updated_at) as pos,
         pr.username, p.nivel, p.extracoes, p.chefes, p.melhor_onda, p.melhor_sobrevivencia, p.poder, p.primaria, p.visual
  from public.zz_players p
  join public.mc_profiles pr on pr.id = p.user_id
  where not pr.banned and pr.onboarded and p.raids > 0
  order by p.poder desc, p.updated_at
  limit least(greatest(coalesce(p_limit, 100), 1), 200);
$$;

-- Posição de quem está logado.
create or replace function public.zz_my_rank()
returns table (pos bigint, poder int)
language sql stable security definer set search_path = '' as $$
  select r.pos, r.poder from (
    select p.user_id, p.poder, row_number() over (order by p.poder desc, p.updated_at) as pos
    from public.zz_players p
    join public.mc_profiles pr on pr.id = p.user_id
    where not pr.banned and pr.onboarded and p.raids > 0
  ) r where r.user_id = auth.uid();
$$;

-- ---------------------------------------------------------------- RLS e permissões
alter table public.zz_credit_packs    enable row level security;
alter table public.zz_wallets         enable row level security;
alter table public.zz_ledger          enable row level security;
alter table public.zz_cosmetics       enable row level security;
alter table public.zz_owned_cosmetics enable row level security;
alter table public.zz_players         enable row level security;
alter table public.zz_raids           enable row level security;

revoke all on public.zz_credit_packs, public.zz_wallets, public.zz_ledger, public.zz_cosmetics,
              public.zz_owned_cosmetics, public.zz_players, public.zz_raids
from anon, authenticated;

grant select on public.zz_credit_packs, public.zz_cosmetics to anon, authenticated;
grant select on public.zz_wallets, public.zz_ledger, public.zz_owned_cosmetics, public.zz_players to authenticated;

create policy "pacotes à venda" on public.zz_credit_packs for select to anon, authenticated using (active);
create policy "catálogo" on public.zz_cosmetics for select to anon, authenticated using (active);
create policy "minha carteira" on public.zz_wallets for select to authenticated using (user_id = (select auth.uid()));
create policy "meu extrato" on public.zz_ledger for select to authenticated using (user_id = (select auth.uid()));
create policy "meus cosméticos" on public.zz_owned_cosmetics for select to authenticated using (user_id = (select auth.uid()));
create policy "meu jogador" on public.zz_players for select to authenticated using (user_id = (select auth.uid()));
-- zz_raids: sem política = ninguém além do servidor.

revoke execute on function public.zz_credit(uuid, int, text, text) from public, anon, authenticated;
revoke execute on function public.zz_revoke_pack(uuid)               from public, anon, authenticated;
revoke execute on function public.zz_buy_cosmetic(text)              from public, anon;
revoke execute on function public.zz_ranking(int)                    from public;
revoke execute on function public.zz_my_rank()                       from public, anon;

grant execute on function public.zz_credit(uuid, int, text, text) to service_role;
grant execute on function public.zz_revoke_pack(uuid)               to service_role;
grant execute on function public.zz_buy_cosmetic(text)              to authenticated;
grant execute on function public.zz_ranking(int)                    to anon, authenticated, service_role;
grant execute on function public.zz_my_rank()                       to authenticated;
