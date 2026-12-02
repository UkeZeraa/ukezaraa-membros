-- =====================================================================
-- UkeZaraa · Centro de Membros — esquema inicial
-- Todas as tabelas usam o prefixo mc_ e RLS ligada.
-- Regra geral: o navegador (chave pública) só LÊ o que é público ou
-- é do próprio usuário. Toda escrita sensível passa por função
-- SECURITY DEFINER com validação, ou pelo servidor com service_role.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Perfis
-- ---------------------------------------------------------------------
create table public.mc_profiles (
  id            uuid primary key references auth.users(id) on delete cascade,
  username      text not null,
  display_name  text,
  instagram     text,
  role          text not null default 'member' check (role in ('member', 'admin')),
  banned        boolean not null default false,
  ban_reason    text,
  created_at    timestamptz not null default now(),
  constraint mc_profiles_username_format  check (username ~ '^[a-z0-9_.]{3,24}$'),
  constraint mc_profiles_instagram_format check (instagram is null or instagram ~ '^[a-z0-9_.]{1,30}$'),
  constraint mc_profiles_display_len      check (display_name is null or char_length(display_name) between 1 and 40)
);
create unique index mc_profiles_username_key on public.mc_profiles (username);

-- Cria o perfil quando uma conta nova nasce. O username vem do cadastro,
-- mas é revalidado aqui porque o metadado pode ser forjado por quem chama
-- a API direto.
create or replace function public.mc_handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_username  text := lower(coalesce(new.raw_user_meta_data ->> 'username', ''));
  v_instagram text := lower(nullif(trim(leading '@' from coalesce(new.raw_user_meta_data ->> 'instagram', '')), ''));
begin
  if v_username !~ '^[a-z0-9_.]{3,24}$'
     or exists (select 1 from public.mc_profiles p where p.username = v_username) then
    v_username := 'membro_' || substr(md5(new.id::text), 1, 8);
  end if;
  if v_instagram is not null and v_instagram !~ '^[a-z0-9_.]{1,30}$' then
    v_instagram := null;
  end if;
  insert into public.mc_profiles (id, username, display_name, instagram)
  values (new.id, v_username, left(coalesce(new.raw_user_meta_data ->> 'display_name', v_username), 40), v_instagram);
  return new;
end;
$$;

create trigger mc_on_auth_user_created
  after insert on auth.users
  for each row execute function public.mc_handle_new_user();

-- ---------------------------------------------------------------------
-- Planos, pagamentos e assinatura ativa
-- ---------------------------------------------------------------------
create table public.mc_plans (
  id            text primary key,
  name          text not null,
  tier          int  not null unique check (tier between 1 and 9),
  price_cents   int  not null check (price_cents >= 100),
  duration_days int  not null default 30 check (duration_days between 1 and 366),
  vote_weight   int  not null default 1 check (vote_weight between 1 and 10),
  early_hours   int  not null default 0 check (early_hours between 0 and 720),
  idea_daily_limit int not null default 5 check (idea_daily_limit between 1 and 100),
  perks         text[] not null default '{}',
  active        boolean not null default true,
  sort          int not null default 0
);

create table public.mc_payments (
  id                  uuid primary key default gen_random_uuid(),
  user_id             uuid not null references auth.users(id) on delete cascade,
  plan_id             text not null references public.mc_plans(id),
  amount_cents        int  not null check (amount_cents > 0),
  status              text not null default 'pending'
                      check (status in ('pending', 'approved', 'rejected', 'cancelled', 'expired', 'refunded', 'error')),
  provider            text not null default 'mercadopago',
  provider_payment_id text unique,
  qr_code             text,
  qr_code_base64      text,
  expires_at          timestamptz,
  paid_at             timestamptz,
  created_at          timestamptz not null default now()
);
create index mc_payments_user_idx on public.mc_payments (user_id, created_at desc);

create table public.mc_memberships (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  plan_id    text not null references public.mc_plans(id),
  tier       int  not null,
  expires_at timestamptz not null,
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Conteúdo: novidades, crescimento do canal, metas
-- ---------------------------------------------------------------------
create table public.mc_posts (
  id           uuid primary key default gen_random_uuid(),
  title        text not null check (char_length(title) between 3 and 120),
  body         text not null check (char_length(body) between 1 and 8000),
  kind         text not null default 'novidade' check (kind in ('novidade', 'historia', 'crescimento', 'bastidores')),
  min_tier     int  not null default 0 check (min_tier between 0 and 9),
  pinned       boolean not null default false,
  published_at timestamptz not null default now(),
  created_at   timestamptz not null default now()
);
create index mc_posts_published_idx on public.mc_posts (published_at desc);

create table public.mc_channel_stats (
  id                  uuid primary key default gen_random_uuid(),
  recorded_on         date not null unique,
  instagram_followers int check (instagram_followers >= 0),
  tiktok_followers    int check (tiktok_followers >= 0),
  youtube_subscribers int check (youtube_subscribers >= 0),
  note                text check (note is null or char_length(note) <= 200),
  created_at          timestamptz not null default now()
);

create table public.mc_goals (
  id            uuid primary key default gen_random_uuid(),
  title         text not null check (char_length(title) between 3 and 100),
  description   text check (description is null or char_length(description) <= 500),
  metric        text not null default 'outra' check (metric in ('seguidores_instagram', 'curtidas_episodio', 'apoiadores', 'outra')),
  current_value bigint not null default 0 check (current_value >= 0),
  target_value  bigint not null check (target_value > 0),
  reward        text check (reward is null or char_length(reward) <= 200),
  status        text not null default 'ativa' check (status in ('ativa', 'batida', 'arquivada')),
  sort          int not null default 0,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Votação dos episódios (sempre duas opções, regra aplicada no painel)
-- ---------------------------------------------------------------------
create table public.mc_polls (
  id               uuid primary key default gen_random_uuid(),
  series           text not null check (char_length(series) between 1 and 60),
  episode_label    text not null check (char_length(episode_label) between 1 and 40),
  question         text not null check (char_length(question) between 3 and 160),
  status           text not null default 'aberta' check (status in ('rascunho', 'aberta', 'encerrada')),
  closes_at        timestamptz,
  winner_option_id uuid,
  created_at       timestamptz not null default now()
);

create table public.mc_poll_options (
  id              uuid primary key default gen_random_uuid(),
  poll_id         uuid not null references public.mc_polls(id) on delete cascade,
  label           text not null check (char_length(label) between 1 and 80),
  description     text check (description is null or char_length(description) <= 300),
  instagram_votes int  not null default 0 check (instagram_votes >= 0),
  sort            int  not null default 0
);
create index mc_poll_options_poll_idx on public.mc_poll_options (poll_id, sort);

create table public.mc_votes (
  poll_id    uuid not null references public.mc_polls(id) on delete cascade,
  option_id  uuid not null references public.mc_poll_options(id) on delete cascade,
  user_id    uuid not null references auth.users(id) on delete cascade,
  weight     int  not null default 1,
  created_at timestamptz not null default now(),
  primary key (poll_id, user_id)
);

-- ---------------------------------------------------------------------
-- Vídeos antecipados
-- ---------------------------------------------------------------------
create table public.mc_videos (
  id            uuid primary key default gen_random_uuid(),
  title         text not null check (char_length(title) between 3 and 120),
  description   text check (description is null or char_length(description) <= 1000),
  series        text check (series is null or char_length(series) <= 60),
  episode_label text check (episode_label is null or char_length(episode_label) <= 40),
  embed_url     text not null check (embed_url ~ '^https://'),
  thumbnail_url text check (thumbnail_url is null or thumbnail_url ~ '^https://'),
  public_at     timestamptz not null,
  min_tier      int not null default 0 check (min_tier between 0 and 9),
  created_at    timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Ideias e roteiros da comunidade
-- ---------------------------------------------------------------------
create table public.mc_ideas (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kind        text not null default 'ideia' check (kind in ('ideia', 'roteiro', 'personagem', 'historia')),
  title       text not null check (char_length(title) between 3 and 100),
  body        text not null check (char_length(body) between 20 and 6000),
  status      text not null default 'enviada' check (status in ('enviada', 'em_analise', 'aprovada', 'usada', 'recusada')),
  credited_as text check (credited_as is null or credited_as ~ '^[a-z0-9_.]{1,30}$'),
  used_in     text check (used_in is null or char_length(used_in) <= 120),
  admin_note  text check (admin_note is null or char_length(admin_note) <= 500),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index mc_ideas_user_idx on public.mc_ideas (user_id, created_at desc);
create index mc_ideas_status_idx on public.mc_ideas (status, updated_at desc);

-- ---------------------------------------------------------------------
-- Uso interno: auditoria e limite de requisições
-- ---------------------------------------------------------------------
create table public.mc_audit_log (
  id         bigint generated always as identity primary key,
  actor      uuid,
  action     text not null,
  target     text,
  meta       jsonb not null default '{}',
  ip         text,
  created_at timestamptz not null default now()
);
create index mc_audit_log_created_idx on public.mc_audit_log (created_at desc);

create table public.mc_rate_limits (
  key          text primary key,
  window_start timestamptz not null default now(),
  hits         int not null default 0
);

-- =====================================================================
-- Funções auxiliares
-- =====================================================================

-- Nível do plano ativo de quem está logado (0 = sem plano).
create or replace function public.mc_my_tier()
returns int language sql stable security definer set search_path = '' as $$
  select coalesce((
    select m.tier from public.mc_memberships m
    where m.user_id = auth.uid() and m.expires_at > now()
  ), 0);
$$;

-- Horas de antecedência nos vídeos do plano ativo de quem está logado.
create or replace function public.mc_my_early_hours()
returns int language sql stable security definer set search_path = '' as $$
  select coalesce((
    select p.early_hours from public.mc_memberships m
    join public.mc_plans p on p.id = m.plan_id
    where m.user_id = auth.uid() and m.expires_at > now()
  ), 0);
$$;

create or replace function public.mc_is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.mc_profiles p
    where p.id = auth.uid() and p.role = 'admin' and not p.banned
  );
$$;

-- Limite de requisições por chave (IP, usuário...). Só o servidor usa.
create or replace function public.mc_rate_limit(p_key text, p_limit int, p_window_seconds int)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_hits int;
begin
  insert into public.mc_rate_limits as r (key, window_start, hits)
  values (p_key, now(), 1)
  on conflict (key) do update set
    hits = case when r.window_start < now() - make_interval(secs => p_window_seconds) then 1 else r.hits + 1 end,
    window_start = case when r.window_start < now() - make_interval(secs => p_window_seconds) then now() else r.window_start end
  returning hits into v_hits;

  -- faxina ocasional para a tabela não crescer sem limite
  if random() < 0.01 then
    delete from public.mc_rate_limits where window_start < now() - interval '1 day';
  end if;

  return v_hits <= p_limit;
end;
$$;

-- Confirma um pagamento Pix e libera/estende o plano. Idempotente.
create or replace function public.mc_activate_payment(p_provider_payment_id text, p_amount_cents int)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_pay  public.mc_payments;
  v_plan public.mc_plans;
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

  select * into v_plan from public.mc_plans where id = v_pay.plan_id;

  update public.mc_payments set status = 'approved', paid_at = now() where id = v_pay.id;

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

-- Voto do membro. Valida tudo no banco, então chamar a API direto não fura regra.
create or replace function public.mc_cast_vote(p_poll uuid, p_option uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid    uuid := auth.uid();
  v_poll   public.mc_polls;
  v_weight int;
begin
  if v_uid is null then
    raise exception 'entre na sua conta para votar';
  end if;
  if exists (select 1 from public.mc_profiles where id = v_uid and banned) then
    raise exception 'conta bloqueada';
  end if;
  if not exists (select 1 from auth.users where id = v_uid and email_confirmed_at is not null) then
    raise exception 'confirme seu e-mail para votar';
  end if;

  select * into v_poll from public.mc_polls where id = p_poll;
  if not found or v_poll.status <> 'aberta' or (v_poll.closes_at is not null and v_poll.closes_at <= now()) then
    raise exception 'votação encerrada';
  end if;
  if not exists (select 1 from public.mc_poll_options where id = p_option and poll_id = p_poll) then
    raise exception 'opção inválida';
  end if;

  select coalesce((
    select p.vote_weight from public.mc_memberships m
    join public.mc_plans p on p.id = m.plan_id
    where m.user_id = v_uid and m.expires_at > now()
  ), 1) into v_weight;

  insert into public.mc_votes as v (poll_id, option_id, user_id, weight)
  values (p_poll, p_option, v_uid, v_weight)
  on conflict (poll_id, user_id) do update set
    option_id = excluded.option_id, weight = excluded.weight, created_at = now();
end;
$$;

-- Resultado agregado (ninguém vê quem votou em quê).
create or replace function public.mc_poll_results(p_poll uuid)
returns table (option_id uuid, voters bigint, weighted bigint, instagram_votes int)
language sql stable security definer set search_path = '' as $$
  select o.id,
         count(v.user_id),
         coalesce(sum(v.weight), 0),
         o.instagram_votes
  from public.mc_poll_options o
  join public.mc_polls p on p.id = o.poll_id and p.status <> 'rascunho'
  left join public.mc_votes v on v.option_id = o.id
  where o.poll_id = p_poll
  group by o.id, o.instagram_votes, o.sort
  order by o.sort;
$$;

-- Números públicos da comunidade.
create or replace function public.mc_public_stats()
returns table (members bigint, supporters bigint, ideas_used bigint)
language sql stable security definer set search_path = '' as $$
  select (select count(*) from public.mc_profiles where not banned),
         (select count(*) from public.mc_memberships where expires_at > now()),
         (select count(*) from public.mc_ideas where status = 'usada');
$$;

-- Mural de criadores: ideias usadas, só com o crédito escolhido.
create or replace function public.mc_creators_hall()
returns table (credited_as text, title text, kind text, used_in text, updated_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select coalesce(i.credited_as, p.username), i.title, i.kind, i.used_in, i.updated_at
  from public.mc_ideas i
  join public.mc_profiles p on p.id = i.user_id
  where i.status = 'usada'
  order by i.updated_at desc
  limit 200;
$$;

-- Prévia de novidades trancadas (sem o texto).
create or replace function public.mc_locked_posts()
returns table (id uuid, title text, kind text, min_tier int, published_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select id, title, kind, min_tier, published_at
  from public.mc_posts
  where published_at <= now() and min_tier > public.mc_my_tier()
  order by published_at desc
  limit 20;
$$;

-- Prévia de vídeos que ainda não liberaram para quem está logado (sem o link).
create or replace function public.mc_upcoming_videos()
returns table (id uuid, title text, series text, episode_label text, thumbnail_url text, public_at timestamptz, min_tier int)
language sql stable security definer set search_path = '' as $$
  select id, title, series, episode_label, thumbnail_url, public_at, min_tier
  from public.mc_videos
  where not (
    now() >= public_at - make_interval(hours => public.mc_my_early_hours())
    and public.mc_my_tier() >= min_tier
  )
  and public_at > now() - interval '30 days'
  order by public_at
  limit 20;
$$;

-- Limite diário de ideias por conta, aplicado no próprio banco.
create or replace function public.mc_ideas_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_limit int;
  v_count int;
begin
  if new.user_id is distinct from auth.uid() then
    raise exception 'operação não permitida';
  end if;
  if exists (select 1 from public.mc_profiles where id = new.user_id and banned) then
    raise exception 'conta bloqueada';
  end if;
  if not exists (select 1 from auth.users where id = new.user_id and email_confirmed_at is not null) then
    raise exception 'confirme seu e-mail para enviar ideias';
  end if;

  select coalesce((
    select p.idea_daily_limit from public.mc_memberships m
    join public.mc_plans p on p.id = m.plan_id
    where m.user_id = new.user_id and m.expires_at > now()
  ), 3) into v_limit;

  select count(*) into v_count from public.mc_ideas
  where user_id = new.user_id and created_at > now() - interval '24 hours';

  if v_count >= v_limit then
    raise exception 'limite diário de ideias atingido';
  end if;

  -- quem envia nunca escolhe status nem crédito
  new.status := 'enviada';
  new.credited_as := null;
  new.used_in := null;
  new.admin_note := null;
  return new;
end;
$$;

create trigger mc_ideas_before_insert
  before insert on public.mc_ideas
  for each row execute function public.mc_ideas_guard();

-- =====================================================================
-- Permissões: começa tudo fechado e abre só o necessário
-- =====================================================================
alter table public.mc_profiles      enable row level security;
alter table public.mc_plans         enable row level security;
alter table public.mc_payments      enable row level security;
alter table public.mc_memberships   enable row level security;
alter table public.mc_posts         enable row level security;
alter table public.mc_channel_stats enable row level security;
alter table public.mc_goals         enable row level security;
alter table public.mc_polls         enable row level security;
alter table public.mc_poll_options  enable row level security;
alter table public.mc_votes         enable row level security;
alter table public.mc_videos        enable row level security;
alter table public.mc_ideas         enable row level security;
alter table public.mc_audit_log     enable row level security;
alter table public.mc_rate_limits   enable row level security;

revoke all on
  public.mc_profiles, public.mc_plans, public.mc_payments, public.mc_memberships,
  public.mc_posts, public.mc_channel_stats, public.mc_goals, public.mc_polls,
  public.mc_poll_options, public.mc_votes, public.mc_videos, public.mc_ideas,
  public.mc_audit_log, public.mc_rate_limits
from anon, authenticated;

-- Leitura pública
grant select on public.mc_plans, public.mc_posts, public.mc_channel_stats, public.mc_goals,
                public.mc_polls, public.mc_poll_options to anon, authenticated;

create policy "planos ativos" on public.mc_plans for select to anon, authenticated using (active);
create policy "metas visíveis" on public.mc_goals for select to anon, authenticated using (status <> 'arquivada');
create policy "crescimento" on public.mc_channel_stats for select to anon, authenticated using (true);
create policy "votações publicadas" on public.mc_polls for select to anon, authenticated using (status <> 'rascunho');
create policy "opções publicadas" on public.mc_poll_options for select to anon, authenticated
  using (exists (select 1 from public.mc_polls p where p.id = poll_id and p.status <> 'rascunho'));
create policy "novidades liberadas" on public.mc_posts for select to anon, authenticated
  using (published_at <= now() and (min_tier = 0 or (select public.mc_my_tier()) >= min_tier));

-- Dados do próprio usuário
grant select on public.mc_profiles, public.mc_payments, public.mc_memberships, public.mc_votes,
                public.mc_videos, public.mc_ideas to authenticated;
grant update (display_name, instagram) on public.mc_profiles to authenticated;
grant insert (kind, title, body) on public.mc_ideas to authenticated;

create policy "meu perfil" on public.mc_profiles for select to authenticated using (id = (select auth.uid()));
create policy "editar meu perfil" on public.mc_profiles for update to authenticated
  using (id = (select auth.uid()) and not banned) with check (id = (select auth.uid()));
create policy "meus pagamentos" on public.mc_payments for select to authenticated using (user_id = (select auth.uid()));
create policy "meu plano" on public.mc_memberships for select to authenticated using (user_id = (select auth.uid()));
create policy "meus votos" on public.mc_votes for select to authenticated using (user_id = (select auth.uid()));
create policy "minhas ideias" on public.mc_ideas for select to authenticated using (user_id = (select auth.uid()));
create policy "enviar ideia" on public.mc_ideas for insert to authenticated with check (user_id = (select auth.uid()));
create policy "vídeos liberados" on public.mc_videos for select to authenticated
  using (
    (select public.mc_my_tier()) >= min_tier
    and now() >= public_at - make_interval(hours => (select public.mc_my_early_hours()))
  );

-- Funções: quem pode chamar o quê
revoke execute on function public.mc_rate_limit(text, int, int)       from public, anon, authenticated;
revoke execute on function public.mc_activate_payment(text, int)      from public, anon, authenticated;
revoke execute on function public.mc_handle_new_user()                from public, anon, authenticated;
revoke execute on function public.mc_ideas_guard()                    from public, anon, authenticated;
revoke execute on function public.mc_cast_vote(uuid, uuid)            from public, anon;
revoke execute on function public.mc_locked_posts()                   from public, anon;
revoke execute on function public.mc_upcoming_videos()                from public, anon;
revoke execute on function public.mc_my_tier()                        from public;
revoke execute on function public.mc_my_early_hours()                 from public;
revoke execute on function public.mc_is_admin()                       from public;

grant execute on function public.mc_rate_limit(text, int, int)  to service_role;
grant execute on function public.mc_activate_payment(text, int) to service_role;
grant execute on function public.mc_cast_vote(uuid, uuid)       to authenticated;
grant execute on function public.mc_locked_posts()              to authenticated;
grant execute on function public.mc_upcoming_videos()           to authenticated;
grant execute on function public.mc_my_tier()                   to anon, authenticated;
grant execute on function public.mc_my_early_hours()            to anon, authenticated;
grant execute on function public.mc_is_admin()                  to authenticated;
grant execute on function public.mc_poll_results(uuid)          to anon, authenticated;
grant execute on function public.mc_public_stats()              to anon, authenticated;
grant execute on function public.mc_creators_hall()             to anon, authenticated;

-- =====================================================================
-- Planos iniciais (edite preços e vantagens à vontade no painel do Supabase)
-- =====================================================================
insert into public.mc_plans (id, name, tier, price_cents, duration_days, vote_weight, early_hours, idea_daily_limit, perks, sort) values
  ('aventureiro', 'Aventureiro', 1,  500, 30, 2, 24,  6,
   array['Assiste aos episódios 24 horas antes', 'Seu voto vale 2 na escolha do próximo episódio', 'Novidades exclusivas de bastidores'], 1),
  ('guardiao',    'Guardião',    2, 1500, 30, 3, 48, 10,
   array['Assiste aos episódios 48 horas antes', 'Seu voto vale 3', 'Ideias e roteiros com leitura prioritária', 'Tudo do Aventureiro'], 2),
  ('lenda',       'Lenda',       3, 3000, 30, 5, 72, 20,
   array['Assiste aos episódios 72 horas antes', 'Seu voto vale 5', 'Seu @ nos créditos do episódio do mês', 'Tudo do Guardião'], 3);
