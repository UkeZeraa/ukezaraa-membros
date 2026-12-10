-- =====================================================================
-- UkeZaraa · Centro de Membros — EPISÓDIOS DO HUB
-- Rode DEPOIS das migrações anteriores.
--
-- O UkeZaraa Hub manda para o site (POST /api/webhooks/hub) cada vídeo
-- publicado, com as métricas e os votos A/B dos comentários. O site guarda
-- aqui, abre a votação do episódio e devolve ao Hub o resultado combinado.
-- =====================================================================

create table public.mc_hub_videos (
  id            uuid primary key default gen_random_uuid(),
  hub_id        text not null check (char_length(hub_id) between 1 and 80),
  network       text not null check (network in ('instagram', 'tiktok', 'youtube')),
  permalink     text not null check (permalink ~ '^https://' and char_length(permalink) <= 600),
  title         text check (title is null or char_length(title) <= 200),
  caption       text check (caption is null or char_length(caption) <= 2200),
  thumbnail_url text check (thumbnail_url is null or (thumbnail_url ~ '^https://' and char_length(thumbnail_url) <= 1000)),
  published_at  timestamptz not null,
  story_id      text references public.mc_stories(id) on delete set null on update cascade,
  part          int check (part is null or part between 0 and 9999),
  views         bigint check (views is null or views >= 0),
  likes         bigint check (likes is null or likes >= 0),
  comments      bigint check (comments is null or comments >= 0),
  shares        bigint check (shares is null or shares >= 0),
  saves         bigint check (saves is null or saves >= 0),
  reach         bigint check (reach is null or reach >= 0),
  metrics_at    timestamptz,
  hidden        boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (network, hub_id)
);
create index mc_hub_videos_feed_idx on public.mc_hub_videos (network, published_at desc) where not hidden;
create index mc_hub_videos_story_idx on public.mc_hub_videos (story_id, part);

-- Cada votação pode nascer de um vídeo e tem o peso do site na decisão final.
-- site_weight_pct = quanto a votação do site vale no resultado (o resto é o Instagram).
alter table public.mc_polls
  add column if not exists video_id uuid references public.mc_hub_videos(id) on delete set null,
  add column if not exists site_weight_pct int not null default 50 check (site_weight_pct between 0 and 100),
  add column if not exists source text not null default 'painel' check (source in ('painel', 'hub'));
create unique index if not exists mc_polls_video_uniq on public.mc_polls (video_id) where video_id is not null;

-- Chave da opção vinda do Hub (A, B). Votos do Instagram passam a vir do Hub.
alter table public.mc_poll_options
  add column if not exists hub_key text check (hub_key is null or hub_key ~ '^[A-Z]$');

-- Registro das sincronizações (o painel mostra a última).
create table public.mc_hub_syncs (
  id         bigint generated always as identity primary key,
  received   int not null default 0,
  created    int not null default 0,
  polls      int not null default 0,
  errors     jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

-- =====================================================================
-- Permissões: vídeos visíveis para todos; escrita só pelo servidor
-- (service_role, depois de conferir o segredo do Hub ou o admin).
-- =====================================================================
alter table public.mc_hub_videos enable row level security;
alter table public.mc_hub_syncs  enable row level security;
revoke all on public.mc_hub_videos, public.mc_hub_syncs from anon, authenticated;

grant select (id, network, permalink, title, caption, thumbnail_url, published_at, story_id, part,
              views, likes, comments, shares, saves, metrics_at)
  on public.mc_hub_videos to anon, authenticated;
create policy "vídeos publicados" on public.mc_hub_videos for select to anon, authenticated
  using (not hidden);
