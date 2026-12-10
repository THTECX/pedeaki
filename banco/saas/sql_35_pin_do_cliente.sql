-- SQL 35: PIN de 4 digitos do cliente (protege os pontos). Ainda NAO libera o resgate.
-- Pode rodar mais de uma vez.
--
-- Por que existe uma "chave do pedido": quem digita o telefone de outra pessoa consegue ver o ultimo pedido dela, entao
-- o numero do pedido nao prova nada. Cada celular guarda uma chave secreta e a registra nos pedidos que faz. So cria o
-- PIN quem tem a chave de um pedido daquele telefone que foi entregue ou pago.

create extension if not exists pgcrypto with schema extensions;

create table if not exists public.clientes_pin (
  telefone text primary key,
  pin_hash text not null,
  tentativas int not null default 0,
  bloqueios int not null default 0,
  bloqueado_ate timestamptz,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
alter table public.clientes_pin enable row level security;
revoke all on public.clientes_pin from anon, authenticated;

create table if not exists public.pedidos_chave (
  order_id text primary key,
  chave_hash text not null,
  criado_em timestamptz not null default now()
);
alter table public.pedidos_chave enable row level security;
revoke all on public.pedidos_chave from anon, authenticated;

-- 1. O celular registra a sua chave no pedido que acabou de fazer (o primeiro registro vale; so nos 10 primeiros minutos)
create or replace function public.guardar_chave_do_pedido(p_order text, p_chave text)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if p_order is null or coalesce(length(p_chave), 0) < 32 then return false; end if;
  if not exists (select 1 from public.orders o where o.id::text = p_order and o.timestamp > now() - interval '10 minutes') then return false; end if;
  insert into public.pedidos_chave (order_id, chave_hash)
  values (p_order, encode(sha256(convert_to(p_chave, 'UTF8')), 'hex'))
  on conflict (order_id) do nothing;
  return found;
end $$;
revoke all on function public.guardar_chave_do_pedido(text, text) from public;
grant execute on function public.guardar_chave_do_pedido(text, text) to anon, authenticated;

-- interna: este celular tem um pedido valido (entregue ou pago, ate 90 dias) deste telefone?
create or replace function public._pin_tem_prova(p_fone text, p_chave text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.pedidos_chave k join public.orders o on o.id::text = k.order_id
     where k.chave_hash = encode(sha256(convert_to(coalesce(p_chave, ''), 'UTF8')), 'hex')
       and public.fone_canonico(o.phone) = p_fone
       and o.status not in ('Cancelado', 'Expirado', 'Aguardando pagamento')
       and (o.status = 'Entregue' or o.payment_status = 'pago')
       and o.timestamp > now() - interval '90 days')
$$;
revoke all on function public._pin_tem_prova(text, text) from public, anon, authenticated;

-- interna: confere o PIN contando os erros. 5 erros travam 15 minutos; da terceira trava em diante, 24 horas.
-- Nao usa raise: um erro desfaria a contagem das tentativas.
create or replace function public._conferir_pin(p_fone text, p_pin text)
returns text language plpgsql security definer set search_path = public as $$
declare v public.clientes_pin%rowtype;
begin
  select * into v from public.clientes_pin where telefone = p_fone for update;
  if not found then return 'sem_pin'; end if;
  if v.bloqueado_ate is not null and v.bloqueado_ate > now() then return 'bloqueado'; end if;
  if extensions.crypt(coalesce(p_pin, ''), v.pin_hash) = v.pin_hash then
    update public.clientes_pin set tentativas = 0, bloqueios = 0, bloqueado_ate = null where telefone = p_fone;
    return 'ok';
  end if;
  if v.tentativas + 1 >= 5 then
    update public.clientes_pin set tentativas = 0, bloqueios = v.bloqueios + 1,
      bloqueado_ate = now() + case when v.bloqueios >= 2 then interval '24 hours' else interval '15 minutes' end
     where telefone = p_fone;
    return 'bloqueado';
  end if;
  update public.clientes_pin set tentativas = v.tentativas + 1 where telefone = p_fone;
  return 'errado';
end $$;
revoke all on function public._conferir_pin(text, text) from public, anon, authenticated;

create or replace function public._pin_aceitavel(p_pin text)
returns boolean language sql immutable as $$
  select coalesce(p_pin, '') ~ '^[0-9]{4}$' and p_pin !~ '^(\d)\1{3}$' and p_pin not in ('1234', '4321', '0123')
$$;
revoke all on function public._pin_aceitavel(text) from public, anon, authenticated;

-- 2. Tela do Perfil: tem PIN? este celular pode criar?
create or replace function public.pin_situacao(p_phone text, p_chave text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_fone text := public.fone_canonico(p_phone); v_tem boolean;
begin
  if length(coalesce(v_fone, '')) <> 10 then return null; end if;
  v_tem := exists (select 1 from public.clientes_pin where telefone = v_fone);
  return jsonb_build_object('tem_pin', v_tem, 'pode_criar', not v_tem and public._pin_tem_prova(v_fone, p_chave));
end $$;
revoke all on function public.pin_situacao(text, text) from public;
grant execute on function public.pin_situacao(text, text) to anon, authenticated;

create or replace function public.criar_pin(p_phone text, p_pin text, p_chave text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_fone text := public.fone_canonico(p_phone);
begin
  if length(coalesce(v_fone, '')) <> 10 or not public._pin_aceitavel(p_pin) then return jsonb_build_object('ok', false, 'motivo', 'fraco'); end if;
  if not public._pin_tem_prova(v_fone, p_chave) then return jsonb_build_object('ok', false, 'motivo', 'sem_prova'); end if;
  insert into public.clientes_pin (telefone, pin_hash)
  values (v_fone, extensions.crypt(p_pin, extensions.gen_salt('bf', 8)))
  on conflict (telefone) do nothing;
  if not found then return jsonb_build_object('ok', false, 'motivo', 'ja_existe'); end if;
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.criar_pin(text, text, text) from public;
grant execute on function public.criar_pin(text, text, text) to anon, authenticated;

create or replace function public.trocar_pin(p_phone text, p_atual text, p_novo text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_fone text := public.fone_canonico(p_phone); v_res text;
begin
  if not public._pin_aceitavel(p_novo) then return jsonb_build_object('ok', false, 'motivo', 'fraco'); end if;
  v_res := public._conferir_pin(v_fone, p_atual);
  if v_res <> 'ok' then return jsonb_build_object('ok', false, 'motivo', v_res); end if;
  update public.clientes_pin set pin_hash = extensions.crypt(p_novo, extensions.gen_salt('bf', 8)), atualizado_em = now() where telefone = v_fone;
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.trocar_pin(text, text, text) from public;
grant execute on function public.trocar_pin(text, text, text) to anon, authenticated;

-- 3. Super Admin: cliente esqueceu o PIN
create or replace function public.apagar_pin_cliente(p_phone text)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if not coalesce(public.is_platform_admin(), false) then raise exception 'somente o administrador'; end if;
  delete from public.clientes_pin where telefone = public.fone_canonico(p_phone);
  return found;
end $$;
revoke all on function public.apagar_pin_cliente(text) from public, anon;
grant execute on function public.apagar_pin_cliente(text) to authenticated;

-- conferencia: tem que dar 2 tabelas com RLS e 5 funcoes
select (select count(*) from pg_tables where schemaname = 'public' and tablename in ('clientes_pin', 'pedidos_chave') and rowsecurity) as tabelas_com_rls,
       (select count(*) from pg_proc where proname in ('guardar_chave_do_pedido', 'pin_situacao', 'criar_pin', 'trocar_pin', 'apagar_pin_cliente')) as funcoes;
