-- SQL 29: metas da semana e código pessoal do motoboy (02/12/2026). Etapa 1 da área do motoboy.
--  1. motoboys_app.codigo: código pessoal de indicação (ex.: MARCOS47), único, gerado sozinho.
--  2. indicacoes: cliente novo que chegou pelo código de um motoboy. Um telefone só pode ser indicado uma vez.
--     Por enquanto só CONTA (nenhum pagamento sai daqui). As regras de bônus vêm depois.
--  3. registrar_indicacao(codigo, telefone, pedido): chamada pelo app depois que o cliente faz o pedido.
--     Recusa: código inexistente, motoboy inativo, telefone do próprio motoboy, cliente que já tinha outro pedido.
--  4. motoboy_perfil: devolve também entregas da semana (para as metas), o código e quantos clientes ele indicou.
-- Precisa dos SQL 6, 18 e 24. Pode rodar duas vezes.

-- 1. Código pessoal
alter table public.motoboys_app add column if not exists codigo text;

create or replace function public._codigo_motoboy(p_nome text)
returns text language plpgsql as $$
declare v_base text; v_cod text; v_i int := 0;
begin
  -- primeiro nome, sem acento nem símbolo, em maiúsculas, até 6 letras (sem nome: PEDE)
  v_base := upper(regexp_replace(translate(split_part(btrim(coalesce(p_nome, '')), ' ', 1),
    'ÁÀÂÃÄáàâãäÉÈÊËéèêëÍÌÎÏíìîïÓÒÔÕÖóòôõöÚÙÛÜúùûüÇçÑñ', 'AAAAAaaaaaEEEEeeeeIIIIiiiiOOOOOoooooUUUUuuuuCcNn'), '[^A-Za-z]', '', 'g'));
  v_base := left(coalesce(nullif(v_base, ''), 'PEDE'), 6);
  loop
    v_cod := v_base || lpad((10 + floor(random() * 90))::int::text, 2, '0');
    exit when not exists (select 1 from public.motoboys_app where codigo = v_cod);
    v_i := v_i + 1;
    if v_i > 50 then v_cod := v_base || lpad(floor(random() * 10000)::int::text, 4, '0'); exit when not exists (select 1 from public.motoboys_app where codigo = v_cod); end if;
  end loop;
  return v_cod;
end $$;

update public.motoboys_app set codigo = public._codigo_motoboy(nome) where codigo is null;
create unique index if not exists motoboys_app_codigo_unico on public.motoboys_app (codigo);

-- novo motoboy já nasce com código (o gatilho existente cuida de telefone e senha; este só do código)
create or replace function public.motoboys_app_codigo()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.codigo is null or btrim(new.codigo) = '' then new.codigo := public._codigo_motoboy(new.nome); end if;
  new.codigo := upper(btrim(new.codigo));
  return new;
end $$;
drop trigger if exists motoboys_app_codigo on public.motoboys_app;
create trigger motoboys_app_codigo before insert or update of codigo on public.motoboys_app
  for each row execute function public.motoboys_app_codigo();

-- 2. Indicações
create table if not exists public.indicacoes (
  id uuid primary key default gen_random_uuid(),
  motoboy_id uuid not null references public.motoboys_app(id),
  codigo text not null,
  telefone text not null unique,
  pedido_id text,
  criada_em timestamptz not null default now()
);
create index if not exists indicacoes_motoboy_idx on public.indicacoes (motoboy_id);
alter table public.indicacoes enable row level security;
drop policy if exists indicacoes_admin on public.indicacoes;
create policy indicacoes_admin on public.indicacoes for all to authenticated
  using (public.is_platform_admin()) with check (public.is_platform_admin());

-- 3. Registro da indicação (o app chama depois do primeiro pedido do cliente novo)
create or replace function public.registrar_indicacao(p_codigo text, p_telefone text, p_pedido text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_m public.motoboys_app; v_fone text := public.fone_canonico(p_telefone);
begin
  if coalesce(btrim(p_codigo), '') = '' or coalesce(btrim(p_telefone), '') = '' then return jsonb_build_object('ok', false, 'motivo', 'dados'); end if;
  select * into v_m from public.motoboys_app where codigo = upper(btrim(p_codigo)) and ativo;
  if v_m.id is null then return jsonb_build_object('ok', false, 'motivo', 'codigo'); end if;
  if v_fone = v_m.telefone then return jsonb_build_object('ok', false, 'motivo', 'proprio'); end if;
  -- cliente novo: nenhum pedido anterior com este telefone (o pedido que acabou de ser feito não conta)
  if exists (select 1 from public.orders o where public.fone_canonico(o.phone) = v_fone and (p_pedido is null or o.id::text <> p_pedido)) then
    return jsonb_build_object('ok', false, 'motivo', 'ja_cliente');
  end if;
  insert into public.indicacoes (motoboy_id, codigo, telefone, pedido_id) values (v_m.id, v_m.codigo, v_fone, p_pedido)
    on conflict (telefone) do nothing;
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.registrar_indicacao(text, text, text) from public;
grant execute on function public.registrar_indicacao(text, text, text) to anon, authenticated;

-- 4. Perfil do motoboy com metas e código (mesma função do SQL 24, com 3 campos a mais)
create or replace function public.motoboy_perfil(p_token text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_m uuid := public._motoboy_valido(p_token); m public.motoboys_app;
  v_hoje timestamptz := date_trunc('day', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo';
  v_semana timestamptz := date_trunc('week', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo';
  v_mes timestamptz := date_trunc('month', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo';
begin
  if v_m is null then return jsonb_build_object('ok', false, 'erro', 'Sessao expirada. Entre de novo.'); end if;
  select * into m from public.motoboys_app where id = v_m;
  return jsonb_build_object(
    'ok', true, 'nome', m.nome, 'telefone', m.telefone, 'online', m.online, 'tem_carteira', m.wallet_id is not null,
    'codigo', m.codigo,
    'indicados', (select count(*) from public.indicacoes where motoboy_id = v_m),
    'entregas_semana', (select count(*) from public.entregas_app where motoboy_id = v_m and status = 'entregue' and entregue_em >= v_semana),
    'hoje', coalesce((select sum(valor) from public.repasses_motoboy where motoboy_id = v_m and criado_em >= v_hoje), 0),
    'semana', coalesce((select sum(valor) from public.repasses_motoboy where motoboy_id = v_m and criado_em >= v_semana), 0),
    'mes', coalesce((select sum(valor) from public.repasses_motoboy where motoboy_id = v_m and criado_em >= v_mes), 0),
    'entregas_mes', (select count(*) from public.repasses_motoboy where motoboy_id = v_m and criado_em >= v_mes),
    'a_enviar', coalesce((select sum(valor) from public.repasses_motoboy where motoboy_id = v_m and status in ('pendente', 'enviando')), 0),
    'historico', coalesce((
      select jsonb_agg(h order by (h->>'quando') desc) from (
        select jsonb_build_object(
          'id', r.id, 'valor', r.valor, 'status', r.status, 'quando', coalesce(e.entregue_em, r.criado_em),
          'loja', s.name, 'bairro', nullif(btrim(substring(o.address from 'Bairro: (.*)$')), ''),
          'frustrada', e.status = 'frustrada') as h
        from public.repasses_motoboy r
        join public.entregas_app e on e.id = r.entrega_id
        join public.stores s on s.id = e.store_id
        left join public.orders o on o.id::text = e.order_id
        where r.motoboy_id = v_m
        order by r.criado_em desc limit 60) x), '[]'::jsonb));
end $$;
revoke all on function public.motoboy_perfil(text) from public;
grant execute on function public.motoboy_perfil(text) to anon, authenticated;

-- conferência: todo motoboy com código (sem_codigo = 0)
select count(*) as motoboys, count(*) filter (where codigo is null) as sem_codigo from public.motoboys_app;
