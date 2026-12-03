-- =====================================================================
-- Apocalipse Z: progresso salvo na conta (joga no celular, continua no PC)
-- e ranking semanal com recordes da semana.
--
-- * zz_saves guarda o save inteiro do jogo (jsonb). O membro só lê o dele;
--   quem grava é o servidor (/api/zumbi/save), que confere tamanho, formato
--   e a versão (para dois aparelhos não apagarem o progresso um do outro).
-- * O ranking semanal soma só raids conferidas pelo servidor (zz_raids),
--   sem as marcadas como suspeitas, e zera toda segunda às 00:00 de Brasília.
-- =====================================================================

create table public.zz_saves (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  dados      jsonb not null check (jsonb_typeof(dados) = 'object'),
  versao     int  not null default 1 check (versao > 0),
  tamanho    int  not null default 0 check (tamanho between 0 and 200000),
  updated_at timestamptz not null default now()
);

-- Grava o save só se a versão que o aparelho conhece ainda é a atual.
-- Devolve a nova versão, ou -versão_atual quando outro aparelho gravou antes.
create or replace function public.zz_gravar_save(p_user uuid, p_dados jsonb, p_base int, p_tamanho int)
returns int language plpgsql security definer set search_path = '' as $$
declare v_atual int;
begin
  select versao into v_atual from public.zz_saves where user_id = p_user for update;
  if not found then
    if coalesce(p_base, 0) <> 0 then return 0; end if;
    insert into public.zz_saves (user_id, dados, versao, tamanho) values (p_user, p_dados, 1, p_tamanho);
    return 1;
  end if;
  if p_base is distinct from v_atual then
    return -v_atual;
  end if;
  update public.zz_saves set dados = p_dados, versao = v_atual + 1, tamanho = p_tamanho, updated_at = now()
  where user_id = p_user;
  return v_atual + 1;
end;
$$;

-- Ranking da semana. p_ordem: pontos | abates | chefes | onda (maior onda na Sobrevivência).
create or replace function public.zz_ranking_semana(p_ordem text default 'pontos', p_limit int default 50)
returns table (pos bigint, username text, pontos int, abates int, extracoes int, chefes int, melhor_onda int, raids int)
language sql stable security definer set search_path = '' as $$
  with ini as (
    select (date_trunc('week', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo') as t
  ),
  r as (
    select z.user_id,
           count(*)::int as raids,
           coalesce(sum((z.resultado ->> 'abates')::int), 0)::int as abates,
           count(*) filter (where (z.resultado ->> 'extraido')::boolean)::int as extracoes,
           coalesce(sum(jsonb_array_length(coalesce(z.resultado -> 'chefes', '[]'::jsonb))), 0)::int as chefes,
           coalesce(max((z.resultado ->> 'onda')::int) filter (where z.modo = 'sobrevivencia'), 0)::int as melhor_onda
    from public.zz_raids z, ini
    where z.finished_at >= ini.t
      and z.resultado is not null
      and coalesce((z.resultado ->> 'suspeito')::boolean, false) = false
    group by z.user_id
  ),
  s as (
    select r.*, round(r.abates * 0.3 + r.extracoes * 25 + r.chefes * 80 + r.melhor_onda * 10)::int as pontos from r
  )
  select row_number() over (
           order by case p_ordem
                      when 'abates' then s.abates
                      when 'chefes' then s.chefes
                      when 'onda'   then s.melhor_onda
                      else s.pontos end desc,
                    s.pontos desc, s.raids
         ) as pos,
         pr.username, s.pontos, s.abates, s.extracoes, s.chefes, s.melhor_onda, s.raids
  from s
  join public.mc_profiles pr on pr.id = s.user_id
  where not pr.banned and pr.onboarded
  order by pos
  limit least(greatest(coalesce(p_limit, 50), 1), 200);
$$;

alter table public.zz_saves enable row level security;
revoke all on public.zz_saves from anon, authenticated;
grant select on public.zz_saves to authenticated;
create policy "meu save" on public.zz_saves for select to authenticated using (user_id = (select auth.uid()));

revoke execute on function public.zz_gravar_save(uuid, jsonb, int, int) from public, anon, authenticated;
revoke execute on function public.zz_ranking_semana(text, int)         from public;
grant execute on function public.zz_gravar_save(uuid, jsonb, int, int) to service_role;
grant execute on function public.zz_ranking_semana(text, int)         to anon, authenticated, service_role;
