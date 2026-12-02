-- =====================================================================
-- UkeZaraa · Centro de Membros — FASE 3: leitor de capítulos e o SISTEMA
-- Rode DEPOIS das migrações da fase 1 e da fase 2.
--
-- Histórias → capítulos → quadros (vídeo, foto, post do Instagram, YouTube).
-- Capítulo pode ser grátis, antecipado para apoiadores ou exclusivo.
-- O "Sistema" dá missões diárias, sequência de dias e avisos de nível.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Histórias, capítulos e quadros
-- ---------------------------------------------------------------------
create table public.mc_stories (
  id         text primary key check (id ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(id) between 2 and 60),
  title      text not null check (char_length(title) between 2 and 80),
  synopsis   text check (synopsis is null or char_length(synopsis) <= 600),
  cover_url  text check (cover_url is null or (cover_url ~ '^https://' and char_length(cover_url) <= 600)),
  status     text not null default 'em_andamento' check (status in ('em_andamento', 'pausada', 'concluida', 'rascunho')),
  sort       int  not null default 0,
  created_at timestamptz not null default now()
);

create table public.mc_chapters (
  id         uuid primary key default gen_random_uuid(),
  story_id   text not null references public.mc_stories(id) on delete cascade on update cascade,
  number     int  not null check (number between 0 and 9999),
  title      text check (title is null or char_length(title) <= 120),
  public_at  timestamptz not null default now(),
  min_tier   int  not null default 0 check (min_tier between 0 and 9),
  created_at timestamptz not null default now(),
  unique (story_id, number)
);

create table public.mc_panels (
  id         uuid primary key default gen_random_uuid(),
  chapter_id uuid not null references public.mc_chapters(id) on delete cascade,
  sort       int  not null default 0,
  kind       text not null check (kind in ('imagem', 'video', 'instagram', 'youtube')),
  url        text not null check (url ~ '^https://' and char_length(url) <= 600),
  caption    text check (caption is null or char_length(caption) <= 400),
  effect     text not null default 'surgir' check (effect in ('surgir', 'zoom', 'tremor', 'flash', 'deslizar', 'nenhum')),
  created_at timestamptz not null default now()
);
create index mc_panels_chapter_idx on public.mc_panels (chapter_id, sort);

create table public.mc_reads (
  user_id    uuid not null references auth.users(id) on delete cascade,
  chapter_id uuid not null references public.mc_chapters(id) on delete cascade,
  read_at    timestamptz not null default now(),
  primary key (user_id, chapter_id)
);
create index mc_reads_recent_idx on public.mc_reads (user_id, read_at desc);

create table public.mc_reactions (
  user_id    uuid not null references auth.users(id) on delete cascade,
  chapter_id uuid not null references public.mc_chapters(id) on delete cascade,
  kind       text not null check (kind in ('fogo', 'choque', 'risada', 'choro', 'amor')),
  created_at timestamptz not null default now(),
  primary key (user_id, chapter_id)
);

-- Capítulo liberado para quem está olhando (mesma regra dos vídeos antecipados).
create or replace function public.mc_chapter_is_open(p_public_at timestamptz, p_min_tier int)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.mc_my_tier() >= p_min_tier
     and now() >= p_public_at - make_interval(hours => public.mc_my_early_hours());
$$;

create or replace function public.mc_can_read_chapter(p_chapter uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.mc_chapters c
    join public.mc_stories s on s.id = c.story_id and s.status <> 'rascunho'
    where c.id = p_chapter and public.mc_chapter_is_open(c.public_at, c.min_tier)
  );
$$;

-- Lista de capítulos de uma história, com cadeado e "já li".
create or replace function public.mc_story_chapters(p_story text)
returns table (id uuid, number int, title text, public_at timestamptz, min_tier int, open boolean, read boolean, panels bigint)
language sql stable security definer set search_path = '' as $$
  select c.id, c.number, c.title, c.public_at, c.min_tier,
         public.mc_chapter_is_open(c.public_at, c.min_tier),
         exists (select 1 from public.mc_reads r where r.chapter_id = c.id and r.user_id = auth.uid()),
         (select count(*) from public.mc_panels p where p.chapter_id = c.id)
  from public.mc_chapters c
  join public.mc_stories s on s.id = c.story_id and s.status <> 'rascunho'
  where c.story_id = p_story
    -- capítulo futuro só aparece (trancado) a partir de 7 dias antes
    and c.public_at <= now() + interval '7 days'
  order by c.number;
$$;

-- Dados de um capítulo para o leitor (os quadros vêm pela tabela, com RLS).
create or replace function public.mc_chapter_info(p_story text, p_number int)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_c public.mc_chapters;
  v_s public.mc_stories;
  v_reactions jsonb;
begin
  select * into v_s from public.mc_stories where id = p_story and status <> 'rascunho';
  if not found then
    return null;
  end if;
  select * into v_c from public.mc_chapters where story_id = p_story and number = p_number;
  if not found or v_c.public_at > now() + interval '7 days' then
    return null;
  end if;

  select coalesce(jsonb_object_agg(kind, n), '{}'::jsonb) into v_reactions
  from (select kind, count(*) as n from public.mc_reactions where chapter_id = v_c.id group by kind) t;

  return jsonb_build_object(
    'id', v_c.id,
    'story_id', v_s.id,
    'story_title', v_s.title,
    'number', v_c.number,
    'title', v_c.title,
    'public_at', v_c.public_at,
    'min_tier', v_c.min_tier,
    'open', public.mc_chapter_is_open(v_c.public_at, v_c.min_tier),
    'prev', (select max(number) from public.mc_chapters where story_id = p_story and number < v_c.number and public_at <= now() + interval '7 days'),
    'next', (select min(number) from public.mc_chapters where story_id = p_story and number > v_c.number and public_at <= now() + interval '7 days'),
    'reactions', v_reactions,
    'my_reaction', (select kind from public.mc_reactions where chapter_id = v_c.id and user_id = auth.uid()),
    'read', exists (select 1 from public.mc_reads where chapter_id = v_c.id and user_id = auth.uid())
  );
end;
$$;

-- "Continuar lendo": último capítulo lido de cada história e o próximo.
create or replace function public.mc_continue_reading()
returns table (story_id text, story_title text, cover_url text, last_number int, next_number int, read_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select distinct on (c.story_id)
         c.story_id, s.title, s.cover_url, c.number,
         (select min(n.number) from public.mc_chapters n
          where n.story_id = c.story_id and n.number > c.number and n.public_at <= now() + interval '7 days'),
         r.read_at
  from public.mc_reads r
  join public.mc_chapters c on c.id = r.chapter_id
  join public.mc_stories s on s.id = c.story_id and s.status <> 'rascunho'
  where r.user_id = auth.uid()
  order by c.story_id, c.number desc
  limit 20;
$$;

-- Marca como lido (o leitor chama quando a pessoa chega no fim).
create or replace function public.mc_mark_read(p_chapter uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or exists (select 1 from public.mc_profiles where id = v_uid and banned) then
    return;
  end if;
  if not public.mc_can_read_chapter(p_chapter) then
    raise exception 'capítulo trancado';
  end if;
  if not public.mc_rate_limit('read:' || v_uid, 60, 3600) then
    return;
  end if;
  insert into public.mc_reads (user_id, chapter_id) values (v_uid, p_chapter)
  on conflict (user_id, chapter_id) do update set read_at = now();
end;
$$;

-- Reação ao capítulo (uma por pessoa; mandar null tira a reação).
create or replace function public.mc_react(p_chapter uuid, p_kind text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public.mc_require_member();
  v_out jsonb;
begin
  if not public.mc_can_read_chapter(p_chapter) then
    raise exception 'capítulo trancado';
  end if;
  if not public.mc_rate_limit('react:' || v_uid, 30, 60) then
    raise exception 'calma! muitas reações seguidas';
  end if;
  if p_kind is null then
    delete from public.mc_reactions where user_id = v_uid and chapter_id = p_chapter;
  elsif p_kind in ('fogo', 'choque', 'risada', 'choro', 'amor') then
    insert into public.mc_reactions (user_id, chapter_id, kind) values (v_uid, p_chapter, p_kind)
    on conflict (user_id, chapter_id) do update set kind = excluded.kind, created_at = now();
  else
    raise exception 'reação inválida';
  end if;
  select coalesce(jsonb_object_agg(kind, n), '{}'::jsonb) into v_out
  from (select kind, count(*) as n from public.mc_reactions where chapter_id = p_chapter group by kind) t;
  return jsonb_build_object('reactions', v_out, 'my_reaction', p_kind);
end;
$$;

-- ---------------------------------------------------------------------
-- O SISTEMA: missões diárias e sequência de dias
-- ---------------------------------------------------------------------
alter table public.mc_points drop constraint mc_points_source_check;
alter table public.mc_points add constraint mc_points_source_check
  check (source in ('quiz', 'palavra', 'voto', 'ideia_aprovada', 'ideia_usada', 'ajuste', 'missao'));

-- Dias seguidos com pelo menos uma missão resgatada.
create or replace function public.mc_streak(p_uid uuid)
returns int language plpgsql stable security definer set search_path = '' as $$
declare
  v_day   date := public.mc_today();
  v_count int := 0;
begin
  if not exists (
    select 1 from public.mc_points
    where user_id = p_uid and source = 'missao' and (created_at at time zone 'America/Sao_Paulo')::date = v_day
  ) then
    v_day := v_day - 1; -- hoje ainda dá tempo: conta a sequência até ontem
  end if;
  while exists (
    select 1 from public.mc_points
    where user_id = p_uid and source = 'missao'
      and created_at >= (v_day::timestamp at time zone 'America/Sao_Paulo')
      and created_at <  ((v_day + 1)::timestamp at time zone 'America/Sao_Paulo')
  ) loop
    v_count := v_count + 1;
    v_day := v_day - 1;
    exit when v_count >= 400;
  end loop;
  return v_count;
end;
$$;

create or replace function public.mc_missions_for(p_uid uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_start timestamptz := public.mc_today_start();
  v_day   date := public.mc_today();
  v_open_poll boolean := exists (
    select 1 from public.mc_polls where status = 'aberta' and (closes_at is null or closes_at > now()));
  v_list  jsonb := '[]'::jsonb;
  v_pts   int := public.mc_points_30d(p_uid);
  m record;
begin
  for m in
    select * from (values
      (1, 'ler', 'Ler um capítulo', 'Leia qualquer capítulo até o fim.', 10, '/historias',
       exists (select 1 from public.mc_reads where user_id = p_uid and read_at >= v_start), true),
      (2, 'votar', 'Decidir o destino', 'Vote no caminho do próximo episódio.', 10, '/#votacao',
       exists (select 1 from public.mc_votes where user_id = p_uid and created_at >= v_start), v_open_poll),
      (3, 'palavra', 'Desafiar o Oráculo', 'Jogue a Palavra do Oráculo de hoje.', 5, '/membros/jogos/palavra',
       exists (select 1 from public.mc_word_games where user_id = p_uid and day = v_day and coalesce(array_length(guesses, 1), 0) > 0), true),
      (4, 'arena', 'Duelo na Arena', 'Responda uma pergunta numa partida da Arena do Quiz.', 10, '/membros/jogos',
       exists (select 1 from public.mc_quiz_answers where user_id = p_uid and answered_at >= v_start), true),
      (5, 'chat', 'Falar com o Conselho', 'Mande uma mensagem no chat.', 5, '/membros/chat',
       exists (select 1 from public.mc_chat_messages where user_id = p_uid and created_at >= v_start and not hidden), true)
    ) as t(ord, id, title, description, reward, href, done, available)
    where available
    order by ord
  loop
    v_list := v_list || jsonb_build_object(
      'id', m.id, 'title', m.title, 'description', m.description, 'reward', m.reward, 'href', m.href,
      'done', m.done,
      'claimed', exists (select 1 from public.mc_points where user_id = p_uid and source = 'missao' and ref = v_day || ':' || m.id)
    );
  end loop;

  return jsonb_build_object(
    'day', v_day,
    'missions', v_list,
    'streak', public.mc_streak(p_uid),
    'points', v_pts,
    'level', public.mc_level_for(v_pts),
    'eligible', exists (
      select 1 from public.mc_profiles p join auth.users u on u.id = p.id
      where p.id = p_uid and not p.banned and u.email_confirmed_at is not null
        and p.created_at <= now() - interval '24 hours')
  );
end;
$$;

create or replace function public.mc_my_missions()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    return null;
  end if;
  return public.mc_missions_for(auth.uid());
end;
$$;

-- Resgata a recompensa de uma missão concluída. Tudo conferido aqui.
create or replace function public.mc_claim_mission(p_id text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid    uuid := public.mc_require_member();
  v_day    date := public.mc_today();
  v_state  jsonb;
  v_m      jsonb;
  v_got    int;
  v_bonus  int := 0;
  v_streak int;
begin
  if not public.mc_rate_limit('mission:' || v_uid, 20, 60) then
    raise exception 'calma! tente de novo em um minuto';
  end if;
  v_state := public.mc_missions_for(v_uid);
  select x into v_m from jsonb_array_elements(v_state -> 'missions') x where x ->> 'id' = p_id;
  if v_m is null then
    raise exception 'missão não encontrada';
  end if;
  if not (v_m ->> 'done')::boolean then
    raise exception 'missão ainda não concluída';
  end if;
  if (v_m ->> 'claimed')::boolean then
    raise exception 'recompensa já resgatada';
  end if;

  v_got := public.mc_award(v_uid, (v_m ->> 'reward')::int, 'missao', v_day || ':' || p_id, v_m ->> 'title');
  if v_got = 0 then
    raise exception 'o sistema ainda está avaliando sua conta: missões dão pontos depois de 24 horas de conta com e-mail confirmado';
  end if;

  -- a cada 7 dias seguidos, bônus de sequência
  v_streak := public.mc_streak(v_uid);
  if v_streak > 0 and v_streak % 7 = 0 then
    v_bonus := public.mc_award(v_uid, 30, 'missao', v_day || ':sequencia', 'Sequência de ' || v_streak || ' dias');
  end if;

  return public.mc_missions_for(v_uid) || jsonb_build_object('awarded', v_got, 'bonus', v_bonus);
end;
$$;

-- =====================================================================
-- Permissões
-- =====================================================================
alter table public.mc_stories   enable row level security;
alter table public.mc_chapters  enable row level security;
alter table public.mc_panels    enable row level security;
alter table public.mc_reads     enable row level security;
alter table public.mc_reactions enable row level security;

revoke all on public.mc_stories, public.mc_chapters, public.mc_panels, public.mc_reads, public.mc_reactions
from anon, authenticated;

-- Histórias e quadros liberados podem ser lidos até sem conta (atrai gente nova).
grant select on public.mc_stories, public.mc_panels to anon, authenticated;
create policy "histórias publicadas" on public.mc_stories for select to anon, authenticated
  using (status <> 'rascunho');
create policy "quadros liberados" on public.mc_panels for select to anon, authenticated
  using (public.mc_can_read_chapter(chapter_id));

revoke execute on function
  public.mc_chapter_is_open(timestamptz, int),
  public.mc_can_read_chapter(uuid),
  public.mc_story_chapters(text),
  public.mc_chapter_info(text, int),
  public.mc_continue_reading(),
  public.mc_mark_read(uuid),
  public.mc_react(uuid, text),
  public.mc_streak(uuid),
  public.mc_missions_for(uuid),
  public.mc_my_missions(),
  public.mc_claim_mission(text)
from public, anon, authenticated;

grant execute on function public.mc_can_read_chapter(uuid)          to anon, authenticated, service_role;
grant execute on function public.mc_story_chapters(text)            to anon, authenticated;
grant execute on function public.mc_chapter_info(text, int)         to anon, authenticated;
grant execute on function
  public.mc_continue_reading(),
  public.mc_mark_read(uuid),
  public.mc_react(uuid, text),
  public.mc_my_missions(),
  public.mc_claim_mission(text)
to authenticated;

-- ---------------------------------------------------------------------
-- Armazenamento dos quadros (Supabase Storage)
-- Pasta pública com nomes aleatórios: só quem pode ler o capítulo recebe o endereço.
-- O envio é feito pelo painel com link assinado (ninguém mais consegue subir arquivo).
-- ---------------------------------------------------------------------
do $$
begin
  if exists (select 1 from information_schema.tables where table_schema = 'storage' and table_name = 'buckets') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('quadros', 'quadros', true, 52428800,
            array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'video/mp4', 'video/webm'])
    on conflict (id) do nothing;
  end if;
end;
$$;
