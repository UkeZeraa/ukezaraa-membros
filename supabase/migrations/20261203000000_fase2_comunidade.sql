-- =====================================================================
-- UkeZaraa · Centro de Membros — FASE 2: chat, minigames e influência
-- Rode DEPOIS de 20261202000000_centro_de_membros.sql.
--
-- Mesma regra da fase 1: o navegador só lê o que pode e toda escrita
-- passa por função no banco que confere quem é, se pode e quantas vezes.
-- Pontuação de jogo é calculada aqui dentro, nunca enviada pelo jogo.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Perfil: silenciar no chat
-- ---------------------------------------------------------------------
alter table public.mc_profiles add column if not exists muted_until timestamptz;

-- ---------------------------------------------------------------------
-- Funções auxiliares
-- ---------------------------------------------------------------------

-- Exige conta logada, não bloqueada, com e-mail confirmado e com idade mínima.
-- Devolve o id de quem chamou. As mensagens de erro aparecem para o membro.
create or replace function public.mc_require_member(p_min_age interval default interval '0')
returns uuid language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_p   public.mc_profiles;
begin
  if v_uid is null then
    raise exception 'entre na sua conta';
  end if;
  select * into v_p from public.mc_profiles where id = v_uid;
  if not found or v_p.banned then
    raise exception 'conta bloqueada';
  end if;
  if not exists (select 1 from auth.users where id = v_uid and email_confirmed_at is not null) then
    raise exception 'confirme seu e-mail primeiro (o link está na sua caixa de entrada)';
  end if;
  if v_p.created_at > now() - p_min_age then
    raise exception 'sua conta é muito nova para isso. Tente de novo em alguns minutos';
  end if;
  return v_uid;
end;
$$;

-- Tira acentos e troca números usados para driblar filtro (p0rr4 → porra).
create or replace function public.mc_normalize(p text)
returns text language sql immutable set search_path = '' as $$
  select translate(lower(coalesce(p, '')),
                   'áàâãäéèêëíìîïóòôõöúùûüçñ013457@$',
                   'aaaaaeeeeiiiiooooouuuucnoieastas');
$$;

-- Início do dia de hoje no horário de Brasília.
create or replace function public.mc_today_start()
returns timestamptz language sql stable set search_path = '' as $$
  select date_trunc('day', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo';
$$;

create or replace function public.mc_today()
returns date language sql stable set search_path = '' as $$
  select (now() at time zone 'America/Sao_Paulo')::date;
$$;

-- =====================================================================
-- INFLUÊNCIA: pontos que viram peso no voto e vaga no Conselho de Roteiro
-- =====================================================================
create table public.mc_points (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references auth.users(id) on delete cascade,
  amount     int  not null check (amount between -5000 and 5000 and amount <> 0),
  source     text not null check (source in ('quiz', 'palavra', 'voto', 'ideia_aprovada', 'ideia_usada', 'ajuste')),
  ref        text not null check (char_length(ref) between 1 and 80),
  note       text check (note is null or char_length(note) <= 120),
  created_at timestamptz not null default now(),
  -- a mesma conquista nunca soma duas vezes
  constraint mc_points_once unique (user_id, source, ref)
);
create index mc_points_recent_idx on public.mc_points (created_at desc);
create index mc_points_user_idx on public.mc_points (user_id, created_at desc);

-- Níveis pelos pontos dos últimos 30 dias.
create or replace function public.mc_level_for(p_points int)
returns int language sql immutable set search_path = '' as $$
  select case when p_points >= 1200 then 3 when p_points >= 500 then 2 when p_points >= 150 then 1 else 0 end;
$$;

-- Voto extra que a influência dá (somado ao peso do plano).
create or replace function public.mc_bonus_for_level(p_level int)
returns int language sql immutable set search_path = '' as $$
  select case when p_level >= 3 then 2 when p_level = 2 then 1 else 0 end;
$$;

create or replace function public.mc_points_30d(p_uid uuid)
returns int language sql stable security definer set search_path = '' as $$
  select coalesce(sum(amount), 0)::int from public.mc_points
  where user_id = p_uid and created_at > now() - interval '30 days';
$$;

-- Ranking interno (com user_id). Não é exposto direto.
create or replace function public.mc_ranked()
returns table (user_id uuid, points int, rank bigint)
language sql stable security definer set search_path = '' as $$
  with s as (
    select pt.user_id, sum(pt.amount)::int as points, max(pt.created_at) as last_at
    from public.mc_points pt
    where pt.created_at > now() - interval '30 days'
    group by pt.user_id
    having sum(pt.amount) > 0
  )
  select s.user_id, s.points, row_number() over (order by s.points desc, s.last_at asc)
  from s
  join public.mc_profiles p on p.id = s.user_id and not p.banned;
$$;

-- Os 10 primeiros do mês (com pelo menos o nível 1) formam o Conselho de Roteiro.
create or replace function public.mc_is_council(p_uid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.mc_ranked() r where r.user_id = p_uid and r.rank <= 10 and r.points >= 150);
$$;

-- Dá pontos. Idempotente. Jogos têm teto diário e só contam para contas com
-- e-mail confirmado e mais de 24 horas (contas falsas novas não farmam).
create or replace function public.mc_award(p_uid uuid, p_amount int, p_source text, p_ref text,
                                           p_note text default null, p_check boolean default true)
returns int language plpgsql security definer set search_path = '' as $$
declare
  v_amount int := p_amount;
  v_today  int;
begin
  if p_uid is null or p_amount = 0 then
    return 0;
  end if;
  if p_check and not exists (
    select 1 from public.mc_profiles p join auth.users u on u.id = p.id
    where p.id = p_uid and not p.banned and u.email_confirmed_at is not null
      and p.created_at <= now() - interval '24 hours'
  ) then
    return 0;
  end if;
  if p_source in ('quiz', 'palavra') then
    select coalesce(sum(amount), 0) into v_today from public.mc_points
    where user_id = p_uid and source in ('quiz', 'palavra') and created_at >= public.mc_today_start();
    v_amount := least(v_amount, greatest(0, 90 - v_today));
    if v_amount <= 0 then
      return 0;
    end if;
  end if;
  insert into public.mc_points (user_id, amount, source, ref, note)
  values (p_uid, v_amount, p_source, p_ref, left(p_note, 120))
  on conflict on constraint mc_points_once do nothing;
  if not found then
    return 0;
  end if;
  return v_amount;
end;
$$;

-- Ranking público: só @, nome e pontos.
create or replace function public.mc_influence_board(p_limit int default 50)
returns table (rank bigint, username text, display_name text, points int, level int, council boolean)
language sql stable security definer set search_path = '' as $$
  select r.rank, p.username, p.display_name, r.points, public.mc_level_for(r.points),
         (r.rank <= 10 and r.points >= 150)
  from public.mc_ranked() r
  join public.mc_profiles p on p.id = r.user_id
  order by r.rank
  limit least(greatest(coalesce(p_limit, 50), 1), 100);
$$;

-- Situação de quem está logado.
create or replace function public.mc_my_influence()
returns table (points int, level int, rank bigint, vote_bonus int, council boolean)
language sql stable security definer set search_path = '' as $$
  with me as (select public.mc_points_30d(auth.uid()) as pts)
  select me.pts, public.mc_level_for(me.pts),
         (select r.rank from public.mc_ranked() r where r.user_id = auth.uid()),
         public.mc_bonus_for_level(public.mc_level_for(me.pts)),
         public.mc_is_council(auth.uid())
  from me
  where auth.uid() is not null;
$$;

-- Histórico dos meus pontos.
create or replace function public.mc_my_points(p_limit int default 30)
returns table (amount int, source text, note text, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select amount, source, note, created_at from public.mc_points
  where user_id = auth.uid()
  order by created_at desc
  limit least(greatest(coalesce(p_limit, 30), 1), 100);
$$;

-- Voto: agora soma o bônus de influência e dá pontos por participar.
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
  v_weight := v_weight + public.mc_bonus_for_level(public.mc_level_for(public.mc_points_30d(v_uid)));

  insert into public.mc_votes as v (poll_id, option_id, user_id, weight)
  values (p_poll, p_option, v_uid, v_weight)
  on conflict (poll_id, user_id) do update set
    option_id = excluded.option_id, weight = excluded.weight, created_at = now();

  perform public.mc_award(v_uid, 5, 'voto', p_poll::text, left(v_poll.episode_label, 80));
end;
$$;

-- Ideia aprovada ou usada na história dá pontos ao autor.
create or replace function public.mc_ideas_award()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status is distinct from old.status and new.status in ('aprovada', 'usada') then
    perform public.mc_award(new.user_id, 30, 'ideia_aprovada', new.id::text, left(new.title, 120), false);
    if new.status = 'usada' then
      perform public.mc_award(new.user_id, 100, 'ideia_usada', new.id::text, left(new.title, 120), false);
    end if;
  end if;
  return new;
end;
$$;

create trigger mc_ideas_after_status
  after update of status on public.mc_ideas
  for each row execute function public.mc_ideas_award();

-- =====================================================================
-- CHAT
-- =====================================================================
create table public.mc_chat_rooms (
  id            text primary key check (id ~ '^[a-z0-9_-]{2,24}$'),
  name          text not null check (char_length(name) between 2 and 40),
  description   text check (description is null or char_length(description) <= 140),
  min_tier      int  not null default 0 check (min_tier between 0 and 9),
  council_only  boolean not null default false,
  slow_seconds  int  not null default 3 check (slow_seconds between 1 and 300),
  active        boolean not null default true,
  sort          int  not null default 0
);

create table public.mc_chat_messages (
  id         bigint generated always as identity primary key,
  room_id    text not null references public.mc_chat_rooms(id) on delete cascade,
  user_id    uuid not null references auth.users(id) on delete cascade,
  username   text not null,
  tier       int  not null default 0,
  is_admin   boolean not null default false,
  body       text not null check (char_length(body) between 1 and 500),
  hidden     boolean not null default false,
  created_at timestamptz not null default now()
);
create index mc_chat_messages_room_idx on public.mc_chat_messages (room_id, id desc);
create index mc_chat_messages_user_idx on public.mc_chat_messages (user_id, created_at desc);

-- Texto original de mensagens removidas (só o painel lê).
create table public.mc_chat_removed (
  message_id bigint primary key references public.mc_chat_messages(id) on delete cascade,
  body       text not null,
  reason     text not null,
  removed_at timestamptz not null default now()
);

create table public.mc_chat_reports (
  message_id  bigint not null references public.mc_chat_messages(id) on delete cascade,
  reporter_id uuid   not null references auth.users(id) on delete cascade,
  reason      text   not null default 'outro' check (reason in ('ofensa', 'spam', 'golpe', 'spoiler', 'outro')),
  created_at  timestamptz not null default now(),
  primary key (message_id, reporter_id)
);

create table public.mc_blocked_words (
  word text primary key check (word ~ '^[a-z]{2,30}( [a-z]{2,30}){0,2}$')
);

-- Quem pode ler (e escrever) numa sala.
create or replace function public.mc_can_read_room(p_room text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.mc_chat_rooms r
    where r.id = p_room and r.active
      and exists (select 1 from public.mc_profiles p where p.id = auth.uid() and not p.banned)
      and (
        public.mc_is_admin()
        or (public.mc_my_tier() >= r.min_tier
            and case when r.council_only then public.mc_is_council(auth.uid()) else true end)
      )
  );
$$;

-- Salas que eu vejo.
create or replace function public.mc_my_rooms()
returns table (id text, name text, description text, min_tier int, council_only boolean, can_read boolean)
language sql stable security definer set search_path = '' as $$
  select r.id, r.name, r.description, r.min_tier, r.council_only, public.mc_can_read_room(r.id)
  from public.mc_chat_rooms r
  where r.active and auth.uid() is not null
  order by r.sort, r.id;
$$;

create or replace function public.mc_hide_message_internal(p_id bigint, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_body text;
begin
  select body into v_body from public.mc_chat_messages where id = p_id and not hidden for update;
  if not found then
    return;
  end if;
  insert into public.mc_chat_removed (message_id, body, reason) values (p_id, v_body, left(p_reason, 60))
  on conflict (message_id) do nothing;
  update public.mc_chat_messages set body = 'mensagem removida pela moderação', hidden = true where id = p_id;
end;
$$;

-- Envia mensagem. Todas as travas anti-spam ficam aqui, então chamar a API
-- direto (sem o site) não fura nenhuma.
create or replace function public.mc_send_message(p_room text, p_body text)
returns bigint language plpgsql security definer set search_path = '' as $$
declare
  v_uid   uuid;
  v_prof  public.mc_profiles;
  v_room  public.mc_chat_rooms;
  v_body  text;
  v_norm  text;
  v_admin boolean;
  v_id    bigint;
begin
  -- conta precisa ter 10 minutos: robô que acabou de criar conta não consegue spammar
  v_uid := public.mc_require_member(interval '10 minutes');
  select * into v_prof from public.mc_profiles where id = v_uid;
  v_admin := v_prof.role = 'admin';

  if v_prof.muted_until is not null and v_prof.muted_until > now() then
    raise exception 'você está silenciado no chat até %', to_char(v_prof.muted_until at time zone 'America/Sao_Paulo', 'DD/MM HH24:MI');
  end if;

  select * into v_room from public.mc_chat_rooms where id = p_room;
  if not found or not public.mc_can_read_room(p_room) then
    raise exception 'você não tem acesso a essa sala';
  end if;

  -- limpa caracteres de controle e invisíveis; o chat é de uma linha só
  v_body := regexp_replace(coalesce(p_body, ''), '[[:cntrl:]]', ' ', 'g');
  v_body := regexp_replace(v_body, '[​-‏‪-‮⁠-⁯﻿]', '', 'g');
  v_body := btrim(regexp_replace(v_body, '\s{2,}', ' ', 'g'));
  if char_length(v_body) = 0 then
    raise exception 'mensagem vazia';
  end if;
  if char_length(v_body) > 500 then
    raise exception 'mensagem longa demais (máximo 500 caracteres)';
  end if;

  if not v_admin then
    -- ritmo: modo lento da sala + teto por minuto + teto por hora
    if not public.mc_rate_limit('chat:slow:' || v_uid || ':' || p_room, 1, v_room.slow_seconds) then
      raise exception 'calma! espere % segundos entre mensagens', v_room.slow_seconds;
    end if;
    if not public.mc_rate_limit('chat:min:' || v_uid, 12, 60) then
      raise exception 'muitas mensagens seguidas. Espere um minuto';
    end if;
    if not public.mc_rate_limit('chat:hora:' || v_uid, 200, 3600) then
      raise exception 'você chegou no limite de mensagens desta hora';
    end if;

    -- mensagem repetida
    if exists (
      select 1 from public.mc_chat_messages
      where user_id = v_uid and created_at > now() - interval '2 minutes' and lower(body) = lower(v_body)
    ) then
      raise exception 'você acabou de mandar essa mesma mensagem';
    end if;

    v_norm := public.mc_normalize(v_body);

    -- links, e-mails e convites: principal porta de golpe e spam
    if lower(v_body) ~ '(https?:|www\.|discord\.gg|t\.me/|wa\.me/|bit\.ly|[a-z0-9._-]+@[a-z0-9-]+\.[a-z]{2,}|[a-z0-9-]{2,} ?\. ?(com|net|org|br|io|gg|xyz|ly|me|app|site|link|info|ru|tk|top|shop|store|online|click|live|tv|cc|co)([^a-z]|$))' then
      raise exception 'links não são permitidos no chat';
    end if;

    -- GRITARIA: mais de 20 letras e quase tudo maiúsculo
    if char_length(regexp_replace(v_body, '[^[:alpha:]]', '', 'g')) > 20
       and char_length(regexp_replace(v_body, '[^[:upper:]]', '', 'g'))::numeric
           / char_length(regexp_replace(v_body, '[^[:alpha:]]', '', 'g')) > 0.8 then
      v_body := lower(v_body);
    end if;

    if exists (
      select 1 from public.mc_blocked_words w
      where v_norm ~ ('(^|[^a-z])' || w.word || 's?([^a-z]|$)')
    ) then
      raise exception 'sua mensagem tem uma palavra que não é permitida aqui';
    end if;
  end if;

  insert into public.mc_chat_messages (room_id, user_id, username, tier, is_admin, body)
  values (p_room, v_uid, v_prof.username, public.mc_my_tier(), v_admin, v_body)
  returning id into v_id;
  return v_id;
end;
$$;

-- Denunciar. Com 3 denúncias de contas diferentes (com mais de 24h) a mensagem some sozinha.
create or replace function public.mc_report_message(p_id bigint, p_reason text default 'outro')
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public.mc_require_member(interval '10 minutes');
  v_msg public.mc_chat_messages;
  v_count int;
begin
  select * into v_msg from public.mc_chat_messages where id = p_id;
  if not found or not public.mc_can_read_room(v_msg.room_id) then
    raise exception 'mensagem não encontrada';
  end if;
  if v_msg.user_id = v_uid then
    raise exception 'você não pode denunciar a própria mensagem';
  end if;
  if not public.mc_rate_limit('report:' || v_uid, 15, 3600) then
    raise exception 'muitas denúncias seguidas. Tente mais tarde';
  end if;

  insert into public.mc_chat_reports (message_id, reporter_id, reason)
  values (p_id, v_uid, case when p_reason in ('ofensa', 'spam', 'golpe', 'spoiler', 'outro') then p_reason else 'outro' end)
  on conflict do nothing;

  select count(*) into v_count
  from public.mc_chat_reports r
  join public.mc_profiles p on p.id = r.reporter_id
  where r.message_id = p_id and p.created_at <= now() - interval '24 hours' and not p.banned;

  if v_count >= 3 and not v_msg.is_admin then
    perform public.mc_hide_message_internal(p_id, 'denúncias');
  end if;
end;
$$;

-- Moderação direto pelo chat (só admin).
create or replace function public.mc_mod_hide_message(p_id bigint)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.mc_is_admin() then
    raise exception 'só a moderação pode fazer isso';
  end if;
  perform public.mc_hide_message_internal(p_id, 'moderação');
  insert into public.mc_audit_log (actor, action, target) values (auth.uid(), 'chat.hide', p_id::text);
end;
$$;

create or replace function public.mc_mod_mute(p_user uuid, p_minutes int)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.mc_is_admin() then
    raise exception 'só a moderação pode fazer isso';
  end if;
  if p_minutes < 0 or p_minutes > 60 * 24 * 365 then
    raise exception 'tempo inválido';
  end if;
  update public.mc_profiles
  set muted_until = case when p_minutes = 0 then null else now() + make_interval(mins => p_minutes) end
  where id = p_user and role <> 'admin';
  insert into public.mc_audit_log (actor, action, target, meta)
  values (auth.uid(), 'chat.mute', p_user::text, jsonb_build_object('minutes', p_minutes));
end;
$$;

-- =====================================================================
-- MINIGAME 1: Arena do Quiz (multiplayer ao vivo)
-- O relógio é do banco: a pergunta só aparece quando a rodada começa,
-- a resposta só é aceita dentro do tempo e a nota é calculada aqui.
-- =====================================================================
create or replace function public.mc_valid_options(p text[])
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(array_length(p, 1), 0) between 2 and 4
     and not exists (select 1 from unnest(p) o where o is null or char_length(btrim(o)) not between 1 and 80);
$$;

create table public.mc_quiz_questions (
  id         uuid primary key default gen_random_uuid(),
  prompt     text not null check (char_length(prompt) between 5 and 240),
  options    text[] not null check (public.mc_valid_options(options)),
  correct    smallint not null check (correct >= 0 and correct < array_length(options, 1)),
  topic      text check (topic is null or char_length(topic) <= 40),
  active     boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.mc_game_rooms (
  id             uuid primary key default gen_random_uuid(),
  code           text not null unique check (code ~ '^[A-HJ-NP-Z2-9]{6}$'),
  game           text not null default 'quiz' check (game in ('quiz')),
  host_id        uuid not null references auth.users(id) on delete cascade,
  host_username  text not null,
  status         text not null default 'lobby' check (status in ('lobby', 'playing', 'finished', 'cancelled')),
  question_ids   uuid[] not null default '{}',
  round_seconds  int not null default 15 check (round_seconds between 8 and 30),
  reveal_seconds int not null default 4 check (reveal_seconds between 2 and 10),
  max_players    int not null default 20 check (max_players between 2 and 50),
  started_at     timestamptz,
  ends_at        timestamptz,
  awarded        boolean not null default false,
  created_at     timestamptz not null default now()
);
create index mc_game_rooms_status_idx on public.mc_game_rooms (status, created_at desc);
create index mc_game_rooms_host_idx on public.mc_game_rooms (host_id, status);

create table public.mc_game_players (
  room_id   uuid not null references public.mc_game_rooms(id) on delete cascade,
  user_id   uuid not null references auth.users(id) on delete cascade,
  username  text not null,
  score     int  not null default 0,
  correct   int  not null default 0,
  answered  int  not null default 0,
  joined_at timestamptz not null default now(),
  primary key (room_id, user_id)
);

create table public.mc_quiz_answers (
  room_id     uuid not null references public.mc_game_rooms(id) on delete cascade,
  user_id     uuid not null references auth.users(id) on delete cascade,
  round       int  not null,
  choice      smallint not null,
  is_correct  boolean not null,
  points      int not null,
  answered_at timestamptz not null default now(),
  primary key (room_id, user_id, round)
);

-- Encerra a partida que já passou do fim e entrega os pontos (uma vez só).
create or replace function public.mc_quiz_finalize_internal(p_room uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_room   public.mc_game_rooms;
  v_active int;
  v_pl     record;
  v_pts    int;
begin
  select * into v_room from public.mc_game_rooms where id = p_room for update;
  if not found or v_room.status <> 'playing' or v_room.ends_at > now() then
    return;
  end if;

  update public.mc_game_rooms set status = 'finished' where id = p_room;

  if v_room.awarded then
    return;
  end if;

  select count(*) into v_active from public.mc_game_players where room_id = p_room and answered > 0;
  -- precisa de pelo menos 2 pessoas jogando de verdade para valer pontos
  if v_active >= 2 then
    for v_pl in
      select user_id, score, correct,
             row_number() over (order by score desc, correct desc, joined_at asc) as pos
      from public.mc_game_players
      where room_id = p_room and answered > 0
    loop
      v_pts := case
        when v_pl.pos = 1 and v_pl.score > 0 then 30
        when v_pl.pos = 2 and v_pl.score > 0 then 20
        when v_pl.pos = 3 and v_pl.score > 0 then 10
        when v_pl.correct > 0 then 5
        else 0 end;
      if v_pts > 0 then
        perform public.mc_award(v_pl.user_id, v_pts, 'quiz', p_room::text,
                                'Arena do Quiz · ' || v_pl.pos || 'º lugar');
      end if;
    end loop;
  end if;

  update public.mc_game_rooms set awarded = true where id = p_room;
end;
$$;

-- Faxina: salas paradas no lobby viram canceladas, partidas vencidas são encerradas.
create or replace function public.mc_quiz_housekeeping()
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  update public.mc_game_rooms set status = 'cancelled'
  where status = 'lobby' and created_at < now() - interval '45 minutes';
  for v_id in
    select id from public.mc_game_rooms where status = 'playing' and ends_at <= now() limit 20
  loop
    perform public.mc_quiz_finalize_internal(v_id);
  end loop;
end;
$$;

create or replace function public.mc_quiz_new_code()
returns text language plpgsql volatile set search_path = '' as $$
declare
  v_alpha constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_code text;
begin
  loop
    v_code := '';
    for i in 1..6 loop
      v_code := v_code || substr(v_alpha, 1 + floor(random() * length(v_alpha))::int, 1);
    end loop;
    exit when not exists (select 1 from public.mc_game_rooms where code = v_code);
  end loop;
  return v_code;
end;
$$;

create or replace function public.mc_quiz_create()
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_uid  uuid := public.mc_require_member(interval '10 minutes');
  v_user text;
  v_code text;
  v_id   uuid;
begin
  perform public.mc_quiz_housekeeping();

  select code into v_code from public.mc_game_rooms
  where host_id = v_uid and status in ('lobby', 'playing')
  order by created_at desc limit 1;
  if found then
    return v_code; -- já tem uma aberta: volta para ela
  end if;

  if not public.mc_rate_limit('quiz:create:' || v_uid, 8, 3600) then
    raise exception 'você abriu muitas partidas nesta hora. Entre numa que já existe';
  end if;
  if (select count(*) from public.mc_game_rooms where status in ('lobby', 'playing')) >= 200 then
    raise exception 'a arena está lotada agora. Entre numa partida aberta';
  end if;

  select username into v_user from public.mc_profiles where id = v_uid;
  v_code := public.mc_quiz_new_code();
  insert into public.mc_game_rooms (code, host_id, host_username) values (v_code, v_uid, v_user)
  returning id into v_id;
  insert into public.mc_game_players (room_id, user_id, username) values (v_id, v_uid, v_user);
  return v_code;
end;
$$;

create or replace function public.mc_quiz_join(p_code text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_uid  uuid := public.mc_require_member(interval '10 minutes');
  v_room public.mc_game_rooms;
begin
  if not public.mc_rate_limit('quiz:join:' || v_uid, 40, 600) then
    raise exception 'muitas tentativas. Espere uns minutos';
  end if;
  select * into v_room from public.mc_game_rooms where code = upper(btrim(p_code)) for update;
  if not found or v_room.status = 'cancelled' then
    raise exception 'partida não encontrada';
  end if;
  if exists (select 1 from public.mc_game_players where room_id = v_room.id and user_id = v_uid) then
    return v_room.id;
  end if;
  if v_room.status <> 'lobby' then
    raise exception 'essa partida já começou';
  end if;
  if (select count(*) from public.mc_game_players where room_id = v_room.id) >= v_room.max_players then
    raise exception 'partida cheia';
  end if;
  insert into public.mc_game_players (room_id, user_id, username)
  select v_room.id, v_uid, p.username from public.mc_profiles p where p.id = v_uid;
  return v_room.id;
end;
$$;

create or replace function public.mc_quiz_leave(p_room uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid  uuid := auth.uid();
  v_room public.mc_game_rooms;
begin
  select * into v_room from public.mc_game_rooms where id = p_room for update;
  if not found or v_room.status <> 'lobby' then
    return;
  end if;
  if v_room.host_id = v_uid then
    update public.mc_game_rooms set status = 'cancelled' where id = p_room;
  else
    delete from public.mc_game_players where room_id = p_room and user_id = v_uid;
  end if;
end;
$$;

create or replace function public.mc_quiz_start(p_room uuid, p_rounds int default 8)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid  uuid := public.mc_require_member();
  v_room public.mc_game_rooms;
  v_ids  uuid[];
  v_n    int;
begin
  select * into v_room from public.mc_game_rooms where id = p_room for update;
  if not found or v_room.host_id <> v_uid then
    raise exception 'só quem criou a partida pode começar';
  end if;
  if v_room.status <> 'lobby' then
    raise exception 'essa partida já começou';
  end if;

  select array_agg(id) into v_ids from (
    select id from public.mc_quiz_questions where active order by random()
    limit least(greatest(coalesce(p_rounds, 8), 3), 15)
  ) q;
  v_n := coalesce(array_length(v_ids, 1), 0);
  if v_n < 3 then
    raise exception 'ainda não há perguntas suficientes no quiz';
  end if;

  update public.mc_game_rooms set
    status       = 'playing',
    question_ids = v_ids,
    started_at   = now() + interval '4 seconds',
    ends_at      = now() + interval '4 seconds' + make_interval(secs => v_n * (round_seconds + reveal_seconds))
  where id = p_room;
end;
$$;

-- Estado da partida para a tela. Nunca devolve a resposta certa antes da hora.
create or replace function public.mc_quiz_state(p_room uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid      uuid := auth.uid();
  v_room     public.mc_game_rooms;
  v_slot     int;
  v_n        int;
  v_round    int;
  v_rstart   timestamptz;
  v_deadline timestamptz;
  v_phase    text;
  v_next     timestamptz;
  v_q        public.mc_quiz_questions;
  v_mine     public.mc_quiz_answers;
  v_question jsonb := null;
  v_players  jsonb;
begin
  if v_uid is null or exists (select 1 from public.mc_profiles where id = v_uid and banned) then
    raise exception 'entre na sua conta';
  end if;
  if not public.mc_rate_limit('quiz:state:' || v_uid, 240, 60) then
    raise exception 'muitas requisições. Espere um pouco';
  end if;

  select * into v_room from public.mc_game_rooms where id = p_room;
  if not found then
    raise exception 'partida não encontrada';
  end if;

  if v_room.status = 'playing' and v_room.ends_at <= now() then
    perform public.mc_quiz_finalize_internal(p_room);
    select * into v_room from public.mc_game_rooms where id = p_room;
  end if;

  v_slot := v_room.round_seconds + v_room.reveal_seconds;
  v_n    := coalesce(array_length(v_room.question_ids, 1), 0);
  v_phase := v_room.status;

  if v_room.status = 'playing' then
    if now() < v_room.started_at then
      v_phase := 'countdown';
      v_round := 0;
      v_next  := v_room.started_at;
    else
      v_round    := floor(extract(epoch from now() - v_room.started_at) / v_slot)::int + 1;
      v_round    := least(v_round, v_n);
      v_rstart   := v_room.started_at + make_interval(secs => (v_round - 1) * v_slot);
      v_deadline := v_rstart + make_interval(secs => v_room.round_seconds);
      select * into v_q from public.mc_quiz_questions where id = v_room.question_ids[v_round];
      select * into v_mine from public.mc_quiz_answers where room_id = p_room and user_id = v_uid and round = v_round;
      if now() < v_deadline then
        v_phase := 'question';
        v_next  := v_deadline;
      else
        v_phase := 'reveal';
        v_next  := v_rstart + make_interval(secs => v_slot);
      end if;
      v_question := jsonb_build_object(
        'prompt', v_q.prompt,
        'options', to_jsonb(v_q.options),
        'topic', v_q.topic,
        'my_choice', v_mine.choice,
        'my_points', v_mine.points,
        'correct', case when v_phase = 'reveal' then v_q.correct else null end
      );
    end if;
  end if;

  -- Durante a pergunta o placar não mostra os pontos da rodada (senão entrega quem acertou);
  -- só mostra quem já respondeu.
  select coalesce(jsonb_agg(jsonb_build_object(
           'username', x.username, 'score', x.score, 'correct', x.correct, 'answered_now', x.answered_now,
           'me', x.user_id = v_uid, 'host', x.user_id = v_room.host_id)
           order by x.score desc, x.correct desc, x.joined_at), '[]'::jsonb)
  into v_players
  from (
    select gp.user_id, gp.username, gp.joined_at,
           gp.score   - case when v_phase = 'question' then coalesce(a.points, 0) else 0 end as score,
           gp.correct - case when v_phase = 'question' and a.is_correct then 1 else 0 end as correct,
           (v_phase = 'question' and a.user_id is not null) as answered_now
    from public.mc_game_players gp
    left join public.mc_quiz_answers a
      on a.room_id = gp.room_id and a.user_id = gp.user_id and a.round = v_round
    where gp.room_id = p_room
  ) x;

  return jsonb_build_object(
    'room_id', v_room.id,
    'code', v_room.code,
    'status', v_room.status,
    'phase', v_phase,
    'host', v_room.host_username,
    'is_host', v_room.host_id = v_uid,
    'joined', exists (select 1 from public.mc_game_players where room_id = p_room and user_id = v_uid),
    'round', v_round,
    'rounds', v_n,
    'round_seconds', v_room.round_seconds,
    'deadline', v_deadline,
    'next_at', v_next,
    'server_now', now(),
    'question', v_question,
    'players', v_players
  );
end;
$$;

create or replace function public.mc_quiz_answer(p_room uuid, p_round int, p_choice int)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid      uuid := auth.uid();
  v_room     public.mc_game_rooms;
  v_slot     int;
  v_round    int;
  v_rstart   timestamptz;
  v_deadline timestamptz;
  v_q        public.mc_quiz_questions;
  v_ok       boolean;
  v_pts      int := 0;
begin
  if v_uid is null then
    raise exception 'entre na sua conta';
  end if;
  if not public.mc_rate_limit('quiz:answer:' || v_uid, 60, 60) then
    raise exception 'muitas respostas seguidas';
  end if;

  select * into v_room from public.mc_game_rooms where id = p_room;
  if not found or v_room.status <> 'playing' or now() < v_room.started_at then
    raise exception 'a rodada não está aberta';
  end if;
  if not exists (select 1 from public.mc_game_players where room_id = p_room and user_id = v_uid) then
    raise exception 'você não está nessa partida';
  end if;

  v_slot     := v_room.round_seconds + v_room.reveal_seconds;
  v_round    := floor(extract(epoch from now() - v_room.started_at) / v_slot)::int + 1;
  v_rstart   := v_room.started_at + make_interval(secs => (v_round - 1) * v_slot);
  v_deadline := v_rstart + make_interval(secs => v_room.round_seconds);
  if v_round <> p_round or v_round > coalesce(array_length(v_room.question_ids, 1), 0) or now() >= v_deadline then
    raise exception 'tempo esgotado para essa pergunta';
  end if;

  select * into v_q from public.mc_quiz_questions where id = v_room.question_ids[v_round];
  if p_choice is null or p_choice < 0 or p_choice >= array_length(v_q.options, 1) then
    raise exception 'opção inválida';
  end if;

  v_ok := p_choice = v_q.correct;
  if v_ok then
    -- 500 por acertar + até 500 pela rapidez (medida pelo relógio do banco)
    v_pts := 500 + round(500 * greatest(0, extract(epoch from v_deadline - now())) / v_room.round_seconds)::int;
  end if;

  begin
    insert into public.mc_quiz_answers (room_id, user_id, round, choice, is_correct, points)
    values (p_room, v_uid, v_round, p_choice, v_ok, v_pts);
  exception when unique_violation then
    raise exception 'você já respondeu essa pergunta';
  end;

  update public.mc_game_players
  set score = score + v_pts, correct = correct + v_ok::int, answered = answered + 1
  where room_id = p_room and user_id = v_uid;

  return jsonb_build_object('round', v_round, 'choice', p_choice);
end;
$$;

-- Partidas abertas e em andamento para o saguão.
create or replace function public.mc_quiz_rooms()
returns table (code text, host text, status text, players bigint, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select r.code, r.host_username, r.status, count(p.user_id), r.created_at
  from public.mc_game_rooms r
  left join public.mc_game_players p on p.room_id = r.id
  where r.status in ('lobby', 'playing') and r.created_at > now() - interval '2 hours'
    and auth.uid() is not null
  group by r.id
  order by (r.status = 'lobby') desc, r.created_at desc
  limit 30;
$$;

-- =====================================================================
-- MINIGAME 2: Palavra do Oráculo (desafio diário, igual para todos)
-- A palavra nunca sai do banco antes de a pessoa terminar.
-- =====================================================================
create table public.mc_word_bank (
  word    text primary key check (word ~ '^[a-z]{5}$'),
  hint    text check (hint is null or char_length(hint) <= 120),
  active  boolean not null default true,
  used_on date unique
);

create table public.mc_word_games (
  user_id    uuid not null references auth.users(id) on delete cascade,
  day        date not null,
  guesses    text[] not null default '{}',
  solved     boolean not null default false,
  finished   boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, day)
);
create index mc_word_games_day_idx on public.mc_word_games (day, solved);

-- Palavra do dia (sorteada na primeira jogada do dia, ou a que o painel agendou).
create or replace function public.mc_word_of_day(p_day date)
returns public.mc_word_bank language plpgsql security definer set search_path = '' as $$
declare
  v_w public.mc_word_bank;
begin
  select * into v_w from public.mc_word_bank where used_on = p_day;
  if found then
    return v_w;
  end if;
  for i in 1..5 loop
    begin
      update public.mc_word_bank set used_on = p_day
      where word = (select word from public.mc_word_bank where active and used_on is null order by random() limit 1)
      returning * into v_w;
      if found then
        return v_w;
      end if;
      -- acabaram as palavras novas: recicla a mais antiga
      update public.mc_word_bank set used_on = p_day
      where word = (select word from public.mc_word_bank where active and used_on < p_day - 60 order by used_on limit 1)
      returning * into v_w;
      if found then
        return v_w;
      end if;
      raise exception 'o oráculo ainda não tem palavras cadastradas';
    exception when unique_violation then
      -- outra pessoa sorteou ao mesmo tempo: lê a dela
      select * into v_w from public.mc_word_bank where used_on = p_day;
      if found then
        return v_w;
      end if;
    end;
  end loop;
  raise exception 'tente de novo';
end;
$$;

-- Cores de cada letra: C = lugar certo, P = está na palavra, A = não está.
create or replace function public.mc_word_pattern(p_guess text, p_answer text)
returns text language plpgsql immutable set search_path = '' as $$
declare
  v_res  text[] := array['A', 'A', 'A', 'A', 'A'];
  v_left text[] := array[]::text[];
  v_idx  int;
begin
  for i in 1..5 loop
    if substr(p_guess, i, 1) = substr(p_answer, i, 1) then
      v_res[i] := 'C';
    else
      v_left := v_left || substr(p_answer, i, 1);
    end if;
  end loop;
  for i in 1..5 loop
    if v_res[i] <> 'C' then
      v_idx := array_position(v_left, substr(p_guess, i, 1));
      if v_idx is not null then
        v_res[i] := 'P';
        v_left[v_idx] := '#';
      end if;
    end if;
  end loop;
  return array_to_string(v_res, '');
end;
$$;

create or replace function public.mc_word_state_internal(p_uid uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_day  date := public.mc_today();
  v_word public.mc_word_bank;
  v_game public.mc_word_games;
  v_rows jsonb;
  v_today jsonb;
begin
  v_word := public.mc_word_of_day(v_day);
  select * into v_game from public.mc_word_games where user_id = p_uid and day = v_day;

  select coalesce(jsonb_agg(jsonb_build_object('guess', g, 'pattern', public.mc_word_pattern(g, v_word.word)) order by ord), '[]'::jsonb)
  into v_rows
  from unnest(coalesce(v_game.guesses, '{}'::text[])) with ordinality as t(g, ord);

  select jsonb_build_object(
    'players', count(*),
    'solved', count(*) filter (where solved),
    'avg', round(avg(array_length(guesses, 1)) filter (where solved), 1)
  ) into v_today
  from public.mc_word_games where day = v_day;

  return jsonb_build_object(
    'day', v_day,
    'hint', v_word.hint,
    'max', 6,
    'rows', v_rows,
    'solved', coalesce(v_game.solved, false),
    'finished', coalesce(v_game.finished, false),
    'answer', case when coalesce(v_game.finished, false) then v_word.word else null end,
    'today', v_today
  );
end;
$$;

create or replace function public.mc_word_state()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or exists (select 1 from public.mc_profiles where id = v_uid and banned) then
    raise exception 'entre na sua conta';
  end if;
  return public.mc_word_state_internal(v_uid);
end;
$$;

create or replace function public.mc_word_guess(p_guess text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid   uuid := public.mc_require_member();
  v_day   date := public.mc_today();
  v_word  public.mc_word_bank;
  v_game  public.mc_word_games;
  v_guess text := public.mc_normalize(btrim(coalesce(p_guess, '')));
  v_tries int;
begin
  if v_guess !~ '^[a-z]{5}$' then
    raise exception 'digite uma palavra de 5 letras';
  end if;
  if not public.mc_rate_limit('word:' || v_uid, 20, 60) then
    raise exception 'muitas tentativas seguidas. Respire!';
  end if;

  v_word := public.mc_word_of_day(v_day);

  insert into public.mc_word_games (user_id, day) values (v_uid, v_day) on conflict do nothing;
  select * into v_game from public.mc_word_games where user_id = v_uid and day = v_day for update;
  if v_game.finished then
    raise exception 'você já jogou hoje. Volte amanhã para a próxima palavra';
  end if;
  if v_guess = any (v_game.guesses) then
    raise exception 'você já tentou essa palavra';
  end if;

  v_tries := coalesce(array_length(v_game.guesses, 1), 0) + 1;
  update public.mc_word_games set
    guesses    = guesses || v_guess,
    solved     = (v_guess = v_word.word),
    finished   = (v_guess = v_word.word) or v_tries >= 6,
    updated_at = now()
  where user_id = v_uid and day = v_day;

  if v_guess = v_word.word then
    -- 1 tentativa = 30 pontos ... 6 tentativas = 5 pontos
    perform public.mc_award(v_uid, (7 - v_tries) * 5, 'palavra', v_day::text,
                            'Palavra do Oráculo em ' || v_tries || ' tentativa' || case when v_tries > 1 then 's' else '' end);
  end if;

  return public.mc_word_state_internal(v_uid);
end;
$$;

-- Quem acertou hoje, por menos tentativas e mais cedo.
create or replace function public.mc_word_board()
returns table (username text, tries int, finished_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select p.username, array_length(g.guesses, 1), g.updated_at
  from public.mc_word_games g
  join public.mc_profiles p on p.id = g.user_id and not p.banned
  where g.day = public.mc_today() and g.solved and auth.uid() is not null
  order by array_length(g.guesses, 1), g.updated_at
  limit 20;
$$;

-- =====================================================================
-- Permissões
-- =====================================================================
alter table public.mc_points          enable row level security;
alter table public.mc_chat_rooms      enable row level security;
alter table public.mc_chat_messages   enable row level security;
alter table public.mc_chat_removed    enable row level security;
alter table public.mc_chat_reports    enable row level security;
alter table public.mc_blocked_words   enable row level security;
alter table public.mc_quiz_questions  enable row level security;
alter table public.mc_game_rooms      enable row level security;
alter table public.mc_game_players    enable row level security;
alter table public.mc_quiz_answers    enable row level security;
alter table public.mc_word_bank       enable row level security;
alter table public.mc_word_games      enable row level security;

revoke all on
  public.mc_points, public.mc_chat_rooms, public.mc_chat_messages, public.mc_chat_removed,
  public.mc_chat_reports, public.mc_blocked_words, public.mc_quiz_questions, public.mc_game_rooms,
  public.mc_game_players, public.mc_quiz_answers, public.mc_word_bank, public.mc_word_games
from anon, authenticated;

-- Leitura direta só onde o tempo real precisa (o Realtime respeita a RLS).
grant select on public.mc_chat_messages, public.mc_game_rooms, public.mc_game_players to authenticated;

create policy "mensagens das minhas salas" on public.mc_chat_messages for select to authenticated
  using (public.mc_can_read_room(room_id));
create policy "salas de jogo" on public.mc_game_rooms for select to authenticated
  using ((select auth.uid()) is not null);
create policy "jogadores" on public.mc_game_players for select to authenticated
  using ((select auth.uid()) is not null);

-- O resto (perguntas com gabarito, palavra do dia, denúncias, pontos) fica
-- trancado: só funções e o painel (service_role) acessam.

-- Funções: fecha todas e abre uma a uma.
revoke execute on function
  public.mc_require_member(interval),
  public.mc_normalize(text),
  public.mc_today_start(),
  public.mc_today(),
  public.mc_level_for(int),
  public.mc_bonus_for_level(int),
  public.mc_points_30d(uuid),
  public.mc_ranked(),
  public.mc_is_council(uuid),
  public.mc_award(uuid, int, text, text, text, boolean),
  public.mc_influence_board(int),
  public.mc_my_influence(),
  public.mc_my_points(int),
  public.mc_cast_vote(uuid, uuid),
  public.mc_ideas_award(),
  public.mc_can_read_room(text),
  public.mc_my_rooms(),
  public.mc_hide_message_internal(bigint, text),
  public.mc_send_message(text, text),
  public.mc_report_message(bigint, text),
  public.mc_mod_hide_message(bigint),
  public.mc_mod_mute(uuid, int),
  public.mc_valid_options(text[]),
  public.mc_quiz_finalize_internal(uuid),
  public.mc_quiz_housekeeping(),
  public.mc_quiz_new_code(),
  public.mc_quiz_create(),
  public.mc_quiz_join(text),
  public.mc_quiz_leave(uuid),
  public.mc_quiz_start(uuid, int),
  public.mc_quiz_state(uuid),
  public.mc_quiz_answer(uuid, int, int),
  public.mc_quiz_rooms(),
  public.mc_word_of_day(date),
  public.mc_word_pattern(text, text),
  public.mc_word_state_internal(uuid),
  public.mc_word_state(),
  public.mc_word_guess(text),
  public.mc_word_board()
from public, anon, authenticated;

-- usadas dentro de checagens de tabela e da RLS
grant execute on function public.mc_valid_options(text[])  to anon, authenticated, service_role;
grant execute on function public.mc_can_read_room(text)    to authenticated, service_role;

-- leitura pública do ranking
grant execute on function public.mc_influence_board(int)   to anon, authenticated;
grant execute on function public.mc_level_for(int)         to anon, authenticated;

-- membro logado
grant execute on function
  public.mc_my_influence(),
  public.mc_my_points(int),
  public.mc_cast_vote(uuid, uuid),
  public.mc_my_rooms(),
  public.mc_send_message(text, text),
  public.mc_report_message(bigint, text),
  public.mc_mod_hide_message(bigint),
  public.mc_mod_mute(uuid, int),
  public.mc_quiz_create(),
  public.mc_quiz_join(text),
  public.mc_quiz_leave(uuid),
  public.mc_quiz_start(uuid, int),
  public.mc_quiz_state(uuid),
  public.mc_quiz_answer(uuid, int, int),
  public.mc_quiz_rooms(),
  public.mc_word_state(),
  public.mc_word_guess(text),
  public.mc_word_board()
to authenticated;

-- painel (servidor com service_role)
grant execute on function
  public.mc_award(uuid, int, text, text, text, boolean),
  public.mc_hide_message_internal(bigint, text),
  public.mc_points_30d(uuid),
  public.mc_ranked(),
  public.mc_quiz_housekeeping()
to service_role;

-- =====================================================================
-- Tempo real: chat e partidas
-- =====================================================================
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.mc_chat_messages, public.mc_game_rooms, public.mc_game_players;
  end if;
end;
$$;

-- =====================================================================
-- Dados iniciais (edite à vontade no painel)
-- =====================================================================
insert into public.mc_chat_rooms (id, name, description, min_tier, council_only, slow_seconds, sort) values
  ('geral',      'Praça',               'Papo geral sobre as histórias do UkeZaraa', 0, false, 3, 1),
  ('teorias',    'Teorias',             'Palpites sobre o que vem por aí (cuidado com spoiler!)', 0, false, 3, 2),
  ('jogos',      'Jogos',               'Chame a galera para a Arena do Quiz', 0, false, 2, 3),
  ('apoiadores', 'Taverna',             'Sala dos apoiadores', 1, false, 2, 4),
  ('conselho',   'Conselho de Roteiro', 'Os 10 mais influentes do mês discutem os próximos arcos', 0, true, 2, 5);

-- Filtro inicial. Adicione ou remova no painel (Comunidade).
insert into public.mc_blocked_words (word) values
  ('porra'), ('caralho'), ('krl'), ('puta'), ('puto'), ('putaria'), ('buceta'), ('xoxota'), ('piroca'),
  ('arrombado'), ('arrombada'), ('cuzao'), ('fdp'), ('vsf'), ('tnc'), ('pqp'), ('foder'), ('fodase'),
  ('foda se'), ('vai se foder'), ('filho da puta'), ('desgracado'), ('desgracada'), ('vagabunda'),
  ('vagabundo'), ('piranha'), ('viado'), ('retardado'), ('retardada'), ('macaco imundo'), ('crioulo'),
  ('sapatao'), ('traveco'), ('estupro'), ('nazista'), ('se mata'), ('se mate');

-- Perguntas de exemplo para a arena funcionar no primeiro dia.
-- Troque por perguntas das suas histórias no painel (Jogos).
insert into public.mc_quiz_questions (prompt, options, correct, topic) values
  ('Qual criatura do folclore tem uma perna só e um gorro vermelho?', array['Saci', 'Curupira', 'Boitatá', 'Mapinguari'], 0, 'Folclore'),
  ('O Curupira é conhecido por ter os pés…', array['Gigantes', 'Virados para trás', 'De fogo', 'De pedra'], 1, 'Folclore'),
  ('Qual lenda é uma serpente de fogo que protege as matas?', array['Iara', 'Cuca', 'Boitatá', 'Boto'], 2, 'Folclore'),
  ('Quem atrai pescadores com seu canto nos rios?', array['Iara', 'Mula sem cabeça', 'Caipora', 'Lobisomem'], 0, 'Folclore'),
  ('O Boto cor-de-rosa vira um homem elegante usando…', array['Uma capa', 'Um chapéu', 'Uma coroa', 'Uma máscara'], 1, 'Folclore'),
  ('Qual criatura solta fogo pelo pescoço e não tem cabeça?', array['Cuca', 'Mula sem cabeça', 'Saci', 'Corpo-seco'], 1, 'Folclore'),
  ('A Cuca costuma ser desenhada como um…', array['Jacaré', 'Lobo', 'Corvo', 'Sapo'], 0, 'Folclore'),
  ('Quantas patas tem uma aranha?', array['6', '8', '10', '12'], 1, 'Natureza'),
  ('Qual destes animais é noturno?', array['Coruja', 'Galinha', 'Abelha', 'Borboleta'], 0, 'Natureza'),
  ('Em histórias de terror, o que costuma proteger contra vampiros?', array['Alho', 'Sal grosso', 'Canela', 'Pimenta'], 0, 'Histórias'),
  ('Qual é o nome da criatura que vira lobo em noite de lua cheia?', array['Lobisomem', 'Corpo-seco', 'Caipora', 'Saci'], 0, 'Folclore'),
  ('Na votação do Conselho, quem apoia com plano tem…', array['Voto com mais peso', 'Dois perfis', 'Senha especial', 'Nada a mais'], 0, 'Conselho'),
  ('O que acontece quando sua ideia entra na história?', array['Seu @ aparece como criador', 'Ganha um carro', 'Nada', 'Vira admin'], 0, 'Conselho'),
  ('Quem tem mais influência no Conselho?', array['Quem participa: vota, joga e manda ideias', 'Quem cria mais contas', 'Quem manda mais mensagens', 'Ninguém'], 0, 'Conselho'),
  ('Qual destes é um mamífero que voa?', array['Morcego', 'Coruja', 'Mariposa', 'Gavião'], 0, 'Natureza');

insert into public.mc_word_bank (word, hint) values
  ('lenda', 'Toda vila tem uma'), ('magia', 'Feitiço, encanto'), ('bruxa', 'Caldeirão e vassoura'),
  ('sonho', 'Acontece quando você dorme'), ('corvo', 'Ave preta de mau agouro'), ('noite', 'Quando os monstros saem'),
  ('chave', 'Abre o que estava trancado'), ('porta', 'Melhor não abrir…'), ('runas', 'Símbolos antigos'),
  ('selva', 'Mata fechada'), ('monte', 'Lugar alto'), ('fenda', 'Rachadura na pedra'),
  ('grito', 'Ouvido no meio da noite'), ('susto', 'Coração na boca'), ('vulto', 'Passou ali no canto'),
  ('presa', 'Quem está sendo caçado'), ('garra', 'Arma do predador'), ('teias', 'Armadilha de aranha'),
  ('ninho', 'Casa de ovos'), ('ponte', 'Liga dois lados'), ('nuvem', 'Passa no céu'),
  ('vento', 'Uiva lá fora'), ('tempo', 'Ninguém consegue parar'), ('reino', 'Tem rei e rainha'),
  ('heroi', 'Salva o dia'), ('vilao', 'Quer dominar tudo'), ('amigo', 'Fica do seu lado'),
  ('pacto', 'Acordo perigoso'), ('visao', 'O oráculo teve uma'), ('ossos', 'Sobrou do banquete'),
  ('tumba', 'Lugar de descanso eterno'), ('velas', 'Iluminam o ritual'), ('sinos', 'Tocam à meia-noite'),
  ('magos', 'Usam cajado'), ('elfos', 'Orelhas pontudas'), ('cobra', 'Rasteja e dá o bote'),
  ('almas', 'Vagam por aí'), ('anjos', 'Guardam alguém'), ('praga', 'Maldição antiga'),
  ('fogos', 'Iluminam a festa'), ('mapas', 'Levam ao tesouro'), ('trono', 'Onde o rei senta'),
  ('poder', 'Todo vilão quer'), ('medos', 'Todo mundo tem os seus'), ('olhos', 'Brilhando no escuro'),
  ('caixa', 'Melhor não abrir'), ('ruina', 'O que restou do castelo'), ('jaula', 'Prende a fera'),
  ('fuzil', 'Arma de caçador'), ('lagoa', 'Onde mora a Iara');
