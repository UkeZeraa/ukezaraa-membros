-- =====================================================================
-- UkeZaraa · Centro de Membros — Login com Google
-- Rode DEPOIS das migrações anteriores.
--
-- Quem entra pelo Google não escolheu @ ainda: o perfil nasce com um @
-- provisório (membro_xxxxxxxx) e "onboarded = false". O site leva a pessoa
-- para /bem-vindo, onde ela escolhe o @, o nome e aceita os termos.
-- O nome real da conta Google NUNCA vira público sozinho.
-- =====================================================================

alter table public.mc_profiles add column if not exists onboarded boolean not null default true;

create or replace function public.mc_handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_meta      jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  -- cadastro por e-mail sempre manda "username"; Google/OAuth não manda
  v_oauth     boolean := not (v_meta ? 'username');
  v_username  text := lower(coalesce(v_meta ->> 'username', ''));
  v_instagram text := lower(nullif(trim(leading '@' from coalesce(v_meta ->> 'instagram', '')), ''));
  v_display   text;
begin
  if v_username !~ '^[a-z0-9_.]{3,24}$'
     or exists (select 1 from public.mc_profiles p where p.username = v_username) then
    v_username := 'membro_' || substr(md5(new.id::text || clock_timestamp()::text), 1, 8);
  end if;
  if v_instagram is not null and v_instagram !~ '^[a-z0-9_.]{1,30}$' then
    v_instagram := null;
  end if;

  -- no OAuth o nome público começa igual ao @ provisório (nada de nome real exposto)
  v_display := case
    when v_oauth then v_username
    else left(coalesce(nullif(btrim(v_meta ->> 'display_name'), ''), v_username), 40)
  end;

  insert into public.mc_profiles (id, username, display_name, instagram, onboarded)
  values (new.id, v_username, v_display, v_instagram, not v_oauth);
  return new;
end;
$$;

-- Primeira configuração do perfil (só uma vez, só para quem ainda não fez).
create or replace function public.mc_complete_onboarding(p_username text, p_display_name text, p_instagram text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid  uuid := auth.uid();
  v_user text := lower(btrim(coalesce(p_username, '')));
  v_name text := btrim(coalesce(p_display_name, ''));
  v_ig   text := lower(nullif(trim(leading '@' from btrim(coalesce(p_instagram, ''))), ''));
begin
  if v_uid is null then
    raise exception 'entre na sua conta';
  end if;
  if not exists (select 1 from public.mc_profiles where id = v_uid and not onboarded and not banned) then
    raise exception 'seu perfil já está configurado';
  end if;
  if not public.mc_rate_limit('onboarding:' || v_uid, 15, 3600) then
    raise exception 'muitas tentativas. Espere alguns minutos';
  end if;
  if v_user !~ '^[a-z0-9_.]{3,24}$' then
    raise exception 'o @ precisa ter de 3 a 24 caracteres: letras, números, ponto ou _';
  end if;
  if v_user ~ '^membro_' then
    raise exception 'escolha um @ seu (membro_ é reservado)';
  end if;
  if char_length(v_name) not between 1 and 40 then
    raise exception 'o nome precisa ter de 1 a 40 caracteres';
  end if;
  if v_ig is not null and v_ig !~ '^[a-z0-9_.]{1,30}$' then
    raise exception 'esse @ do Instagram não parece válido';
  end if;
  if exists (select 1 from public.mc_profiles where username = v_user and id <> v_uid) then
    raise exception 'esse @ já está em uso. Tente outro';
  end if;

  begin
    update public.mc_profiles
    set username = v_user, display_name = v_name, instagram = v_ig, onboarded = true
    where id = v_uid;
  exception when unique_violation then
    raise exception 'esse @ já está em uso. Tente outro';
  end;

  insert into public.mc_audit_log (actor, action, target) values (v_uid, 'member.onboarding', v_user);
end;
$$;

revoke execute on function public.mc_complete_onboarding(text, text, text) from public, anon, authenticated;
grant execute on function public.mc_complete_onboarding(text, text, text) to authenticated;
-- a função do gatilho continua fechada para todo mundo
revoke execute on function public.mc_handle_new_user() from public, anon, authenticated;

-- Chat, jogos e missões exigem o cadastro completo (o @ escolhido pela pessoa).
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
  if not v_p.onboarded then
    raise exception 'termine seu cadastro escolhendo seu @ (página Bem-vindo)';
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
revoke execute on function public.mc_require_member(interval) from public, anon, authenticated;
