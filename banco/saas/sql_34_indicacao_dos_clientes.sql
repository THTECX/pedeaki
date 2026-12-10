-- SQL 34: indicacao dos clientes (10/12/2026). Por enquanto so CONTA: nenhuma recompensa sai daqui.
-- Cliente que ja pediu ganha um codigo; o link ?ref=CODIGO registra o amigo novo; "confirmado" = o amigo teve
-- pedido pago e entregue. Reaproveita a tabela do SQL 29. Precisa dos SQL 6 e 29. Pode rodar duas vezes.

alter table public.indicacoes add column if not exists indicador_fone text;
alter table public.indicacoes alter column motoboy_id drop not null;
create index if not exists indicacoes_indicador_idx on public.indicacoes (indicador_fone);

create table if not exists public.clientes_codigo (
  telefone text primary key,
  codigo text not null unique,
  nome text,
  criado_em timestamptz not null default now()
);
alter table public.clientes_codigo enable row level security;
revoke all on public.clientes_codigo from anon;
drop policy if exists clientes_codigo_admin on public.clientes_codigo;
create policy clientes_codigo_admin on public.clientes_codigo for all to authenticated
  using (public.is_platform_admin()) with check (public.is_platform_admin());

-- amigos que ja tiveram pedido pago e entregue
create or replace function public._indicados_confirmados(p_fone text)
returns int language sql stable security definer set search_path = public as $$
  select count(*)::int from public.indicacoes i where i.indicador_fone = p_fone and exists (
    select 1 from public.orders o where public.fone_canonico(o.phone) = i.telefone and o.status = 'Entregue' and o.payment_status = 'pago');
$$;
revoke all on function public._indicados_confirmados(text) from public, anon, authenticated;

-- 1. Codigo do cliente (so para quem ja fez um pedido de verdade, para nao virar fabrica de codigos)
create or replace function public.meu_codigo_indicacao(p_phone text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_fone text := public.fone_canonico(p_phone); v_cod text; v_nome text; v_base text;
begin
  if coalesce(v_fone, '') = '' then return jsonb_build_object('ok', false); end if;
  select codigo into v_cod from public.clientes_codigo where telefone = v_fone;
  if v_cod is null then
    select customer_name into v_nome from public.orders
     where public.fone_canonico(phone) = v_fone and status not in ('Aguardando pagamento', 'Expirado', 'Cancelado')
     order by timestamp desc limit 1;
    if not found then return jsonb_build_object('ok', false, 'motivo', 'sem_pedido'); end if;
    v_base := upper(regexp_replace(translate(split_part(btrim(coalesce(v_nome, '')), ' ', 1),
      'ÁÀÂÃÄáàâãäÉÈÊËéèêëÍÌÎÏíìîïÓÒÔÕÖóòôõöÚÙÛÜúùûüÇçÑñ', 'AAAAAaaaaaEEEEeeeeIIIIiiiiOOOOOoooooUUUUuuuuCcNn'), '[^A-Za-z]', '', 'g'));
    v_base := left(coalesce(nullif(v_base, ''), 'AMIGO'), 6);
    loop
      v_cod := v_base || lpad(floor(random() * 10000)::int::text, 4, '0');
      exit when not exists (select 1 from public.clientes_codigo where codigo = v_cod)
        and not exists (select 1 from public.motoboys_app where codigo = v_cod);
    end loop;
    insert into public.clientes_codigo (telefone, codigo, nome) values (v_fone, v_cod, left(v_nome, 60))
      on conflict (telefone) do nothing;
    select codigo into v_cod from public.clientes_codigo where telefone = v_fone;
  end if;
  return jsonb_build_object('ok', true, 'codigo', v_cod,
    'indicados', (select count(*) from public.indicacoes where indicador_fone = v_fone),
    'confirmados', public._indicados_confirmados(v_fone));
end $$;
revoke all on function public.meu_codigo_indicacao(text) from public;
grant execute on function public.meu_codigo_indicacao(text) to anon, authenticated;

-- 2. Registro da indicacao (mesma funcao do SQL 29, agora aceitando tambem codigo de cliente)
create or replace function public.registrar_indicacao(p_codigo text, p_telefone text, p_pedido text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_m public.motoboys_app; v_c public.clientes_codigo; v_fone text := public.fone_canonico(p_telefone); v_cod text := upper(btrim(coalesce(p_codigo, '')));
begin
  if v_cod = '' or coalesce(btrim(p_telefone), '') = '' then return jsonb_build_object('ok', false, 'motivo', 'dados'); end if;
  select * into v_m from public.motoboys_app where codigo = v_cod and ativo;
  if v_m.id is null then
    select * into v_c from public.clientes_codigo where codigo = v_cod;
    if v_c.telefone is null then return jsonb_build_object('ok', false, 'motivo', 'codigo'); end if;
  end if;
  if v_fone = coalesce(v_m.telefone, v_c.telefone) then return jsonb_build_object('ok', false, 'motivo', 'proprio'); end if;
  -- cliente novo: nenhum pedido anterior com este telefone (o pedido que acabou de ser feito nao conta)
  if exists (select 1 from public.orders o where public.fone_canonico(o.phone) = v_fone and (p_pedido is null or o.id::text <> p_pedido)) then
    return jsonb_build_object('ok', false, 'motivo', 'ja_cliente');
  end if;
  insert into public.indicacoes (motoboy_id, indicador_fone, codigo, telefone, pedido_id) values (v_m.id, v_c.telefone, v_cod, v_fone, p_pedido)
    on conflict (telefone) do nothing;
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.registrar_indicacao(text, text, text) from public;
grant execute on function public.registrar_indicacao(text, text, text) to anon, authenticated;

-- 3. Super Admin: quem mais indica
create or replace function public.indicacoes_clientes()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not coalesce(public.is_platform_admin(), false) then raise exception 'somente o administrador'; end if;
  return coalesce((
    select jsonb_agg(x order by (x->>'confirmados')::int desc, (x->>'indicados')::int desc) from (
      select jsonb_build_object('nome', c.nome, 'telefone', c.telefone, 'codigo', c.codigo,
        'indicados', count(i.id), 'confirmados', public._indicados_confirmados(c.telefone)) as x
      from public.clientes_codigo c join public.indicacoes i on i.indicador_fone = c.telefone
      group by c.telefone, c.nome, c.codigo limit 100) t), '[]'::jsonb);
end $$;
revoke all on function public.indicacoes_clientes() from public, anon;
grant execute on function public.indicacoes_clientes() to authenticated;

-- conferencia: tem que dar 1 tabela com RLS e 4 funcoes
select (select count(*) from pg_tables where schemaname = 'public' and tablename = 'clientes_codigo' and rowsecurity) as tabela_com_rls,
       (select count(*) from pg_proc where proname in ('meu_codigo_indicacao', 'registrar_indicacao', 'indicacoes_clientes', '_indicados_confirmados')) as funcoes;
