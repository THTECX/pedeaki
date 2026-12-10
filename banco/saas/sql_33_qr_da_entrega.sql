-- SQL 33: QR na retirada e na entrega, e quem recebe nao e quem pediu (10/12/2026).
-- Retirada: o cupom (ou a tela da loja) leva um QR; so o motoboy que aceitou consegue usar, depois do Pronto.
-- Entrega: o cliente mostra um QR que vale 1 minuto, ou fala o codigo de sempre.
-- Outra pessoa recebe: o comprador manda um link; quem recebe ve o codigo e o QR (sem endereco, telefone ou preco).
-- Precisa dos SQL 18 e 32. Pode rodar duas vezes.

alter table public.entregas_app add column if not exists qr_retirada text;
alter table public.entregas_app add column if not exists qr_entrega text;
alter table public.entregas_app add column if not exists qr_entrega_ate timestamptz;
alter table public.entregas_app add column if not exists link_recebedor text;
alter table public.entregas_app add column if not exists recebedor_nome text;
alter table public.entregas_app add column if not exists retirada_metodo text;
alter table public.entregas_app add column if not exists entrega_metodo text;
alter table public.entregas_app add column if not exists retirada_gps text;
alter table public.entregas_app add column if not exists entrega_gps text;
create unique index if not exists entregas_app_qr_retirada on public.entregas_app (qr_retirada);
create unique index if not exists entregas_app_qr_entrega on public.entregas_app (qr_entrega);
create unique index if not exists entregas_app_link_recebedor on public.entregas_app (link_recebedor);

create or replace function public._token_qr()
returns text language sql volatile set search_path = public, extensions as $$ select encode(gen_random_bytes(12), 'hex') $$;
revoke all on function public._token_qr() from public, anon, authenticated;

-- 1. Loja: o codigo que vai no QR da retirada (cupom ou tela). So serve ate o motoboy coletar.
create or replace function public.lojista_qr_retirada(p_order text)
returns text language plpgsql security definer set search_path = public as $$
declare v_store uuid; v text;
begin
  select store_id into v_store from public.orders where id::text = p_order;
  if v_store is null or not (coalesce(public.owns_store(v_store), false) or coalesce(public.is_platform_admin(), false)) then
    raise exception 'sem permissao nesta loja';
  end if;
  update public.entregas_app set qr_retirada = coalesce(qr_retirada, public._token_qr())
   where order_id = p_order and status in ('prevista', 'efetivada', 'disponivel', 'aceita') returning qr_retirada into v;
  return v;
end $$;
revoke all on function public.lojista_qr_retirada(text) from public, anon;
grant execute on function public.lojista_qr_retirada(text) to authenticated;

-- 2. Motoboy leu o QR da sacola: vale o mesmo que "Peguei o pedido", so para quem aceitou
create or replace function public.motoboy_ler_retirada(p_token text, p_qr text, p_gps text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_m uuid := public._motoboy_valido(p_token); e public.entregas_app; r jsonb;
begin
  if v_m is null then return jsonb_build_object('ok', false, 'erro', 'Sessao expirada. Entre de novo.'); end if;
  select * into e from public.entregas_app where qr_retirada = p_qr for update;
  if not found then return jsonb_build_object('ok', false, 'erro', 'QR nao reconhecido.'); end if;
  if e.motoboy_id is distinct from v_m then
    return jsonb_build_object('ok', false, 'erro', case when e.motoboy_id is null then 'Aceite esta entrega na central antes de ler o QR.' else 'Este pedido foi aceito por outro motoboy.' end);
  end if;
  if e.status = 'retirada' then return jsonb_build_object('ok', true, 'ja', true); end if;
  r := public.motoboy_retirei(p_token, e.id);
  if (r->>'ok')::boolean then
    update public.entregas_app set retirada_metodo = 'qr', retirada_gps = left(p_gps, 60) where id = e.id;
  end if;
  return r;
end $$;
revoke all on function public.motoboy_ler_retirada(text, text, text) from public;
grant execute on function public.motoboy_ler_retirada(text, text, text) to anon, authenticated;

-- 3. QR da entrega: dura 1 minuto (troca quando faltam menos de 30 s)
create or replace function public._qr_entrega(p_entrega uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare e public.entregas_app;
begin
  update public.entregas_app set qr_entrega = public._token_qr(), qr_entrega_ate = now() + interval '60 seconds'
   where id = p_entrega and status = 'retirada' and (qr_entrega is null or qr_entrega_ate < now() + interval '30 seconds');
  select * into e from public.entregas_app where id = p_entrega and status = 'retirada';
  if not found then return jsonb_build_object('ok', false, 'erro', 'O QR aparece depois que o motoboy coletar o pedido.'); end if;
  return jsonb_build_object('ok', true, 'token', e.qr_entrega);
end $$;
revoke all on function public._qr_entrega(uuid) from public, anon, authenticated;

-- entrega do pedido, conferindo o telefone de quem comprou
create or replace function public._entrega_do_cliente(p_order text, p_phone text)
returns uuid language sql stable security definer set search_path = public as $$
  select e.id from public.entregas_app e join public.orders o on o.id::text = e.order_id
   where e.order_id = p_order and o.payment_status = 'pago' and public.fone_canonico(o.phone) = public.fone_canonico(p_phone) limit 1;
$$;
revoke all on function public._entrega_do_cliente(text, text) from public, anon, authenticated;

create or replace function public.cliente_qr_entrega(p_order text, p_phone text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v uuid := public._entrega_do_cliente(p_order, p_phone);
begin
  if v is null then return jsonb_build_object('ok', false, 'erro', 'Pedido nao encontrado.'); end if;
  return public._qr_entrega(v);
end $$;
revoke all on function public.cliente_qr_entrega(text, text) from public;
grant execute on function public.cliente_qr_entrega(text, text) to anon, authenticated;

create or replace function public.motoboy_ler_entrega(p_token text, p_qr text, p_gps text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_m uuid := public._motoboy_valido(p_token); e public.entregas_app; r jsonb;
begin
  if v_m is null then return jsonb_build_object('ok', false, 'erro', 'Sessao expirada. Entre de novo.'); end if;
  select * into e from public.entregas_app where qr_entrega = p_qr and qr_entrega_ate > now() for update;
  if not found then return jsonb_build_object('ok', false, 'erro', 'QR vencido ou nao reconhecido. Peca para abrir o QR de novo.'); end if;
  if e.motoboy_id is distinct from v_m then return jsonb_build_object('ok', false, 'erro', 'Esta entrega e de outro motoboy.'); end if;
  r := public.motoboy_entregar(p_token, e.id, e.codigo);
  if (r->>'ok')::boolean then
    update public.entregas_app set entrega_metodo = 'qr', entrega_gps = left(p_gps, 60), qr_entrega = null where id = e.id;
  end if;
  return r;
end $$;
revoke all on function public.motoboy_ler_entrega(text, text, text) from public;
grant execute on function public.motoboy_ler_entrega(text, text, text) to anon, authenticated;

-- 4. Outra pessoa recebe: o comprador cria o link e manda para ela
create or replace function public.cliente_link_recebedor(p_order text, p_phone text, p_nome text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v uuid := public._entrega_do_cliente(p_order, p_phone); v_link text;
begin
  if v is null then return jsonb_build_object('ok', false, 'erro', 'Pedido nao encontrado.'); end if;
  update public.entregas_app
     set link_recebedor = coalesce(link_recebedor, public._token_qr()),
         recebedor_nome = coalesce(nullif(left(btrim(coalesce(p_nome, '')), 60), ''), recebedor_nome)
   where id = v and status not in ('entregue', 'cancelada', 'frustrada') returning link_recebedor into v_link;
  if v_link is null then return jsonb_build_object('ok', false, 'erro', 'Esta entrega ja terminou.'); end if;
  return jsonb_build_object('ok', true, 'link', v_link);
end $$;
revoke all on function public.cliente_link_recebedor(text, text, text) from public;
grant execute on function public.cliente_link_recebedor(text, text, text) to anon, authenticated;

create or replace function public.receber_ver(p_link text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare e public.entregas_app; v_loja text; v_moto text;
begin
  select * into e from public.entregas_app where link_recebedor = p_link;
  if not found then return jsonb_build_object('ok', false); end if;
  select name into v_loja from public.stores where id = e.store_id;
  select split_part(nome, ' ', 1) into v_moto from public.motoboys_app where id = e.motoboy_id;
  return jsonb_build_object('ok', true, 'status', e.status, 'loja', v_loja, 'motoboy', v_moto, 'nome', e.recebedor_nome,
    'pronta', e.pronta_em is not null, 'bloqueada', e.bloqueada,
    'codigo', case when e.status = 'retirada' then e.codigo else null end);
end $$;
revoke all on function public.receber_ver(text) from public;
grant execute on function public.receber_ver(text) to anon, authenticated;

create or replace function public.receber_qr(p_link text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  select id into v from public.entregas_app where link_recebedor = p_link;
  if v is null then return jsonb_build_object('ok', false, 'erro', 'Link nao reconhecido.'); end if;
  return public._qr_entrega(v);
end $$;
revoke all on function public.receber_qr(text) from public;
grant execute on function public.receber_qr(text) to anon, authenticated;

-- 5. Central do motoboy: nas entregas dele, quando outra pessoa vai receber
create or replace function public.motoboy_extras(p_token text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_m uuid := public._motoboy_valido(p_token);
begin
  if v_m is null then return jsonb_build_object('ok', false); end if;
  return jsonb_build_object('ok', true, 'recebedores', coalesce((
    select jsonb_object_agg(id, coalesce(recebedor_nome, '')) from public.entregas_app
     where motoboy_id = v_m and status in ('aceita', 'retirada') and link_recebedor is not null), '{}'::jsonb));
end $$;
revoke all on function public.motoboy_extras(text) from public;
grant execute on function public.motoboy_extras(text) to anon, authenticated;

-- 6. Andamento do cliente (mesma funcao do SQL 32, com 'qr' e 'recebedor')
create or replace function public.pedido_entrega(p_order text, p_phone text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare e public.entregas_app; o record; v_nome text;
begin
  select id, phone, payment_status into o from public.orders
   where id::text = p_order and public.fone_canonico(phone) = public.fone_canonico(p_phone) limit 1;
  if not found or o.payment_status is distinct from 'pago' then return null; end if;
  select * into e from public.entregas_app where order_id = p_order;
  if not found then return jsonb_build_object('tem_entrega', false); end if;
  select nome into v_nome from public.motoboys_app where id = e.motoboy_id;
  return jsonb_build_object(
    'tem_entrega', true, 'status', e.status, 'bloqueada', e.bloqueada, 'motoboy', v_nome, 'frete', e.frete,
    'prazo_entregar', e.prazo_entregar, 'pronta', e.pronta_em is not null,
    'codigo', case when e.status = 'retirada' then e.codigo else null end,
    'qr', true, 'recebedor', e.recebedor_nome,
    'avaliada', e.nota is not null or e.motoboy_id is null or e.entregue_em is null or e.entregue_em < now() - interval '7 days');
end $$;
revoke all on function public.pedido_entrega(text, text) from public;
grant execute on function public.pedido_entrega(text, text) to anon, authenticated;

-- conferencia: tem que dar 9 colunas e 9 funcoes
select (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'entregas_app'
          and column_name in ('qr_retirada','qr_entrega','qr_entrega_ate','link_recebedor','recebedor_nome','retirada_metodo','entrega_metodo','retirada_gps','entrega_gps')) as colunas,
       (select count(*) from pg_proc where proname in ('lojista_qr_retirada','motoboy_ler_retirada','cliente_qr_entrega','motoboy_ler_entrega','cliente_link_recebedor','receber_ver','receber_qr','motoboy_extras','_qr_entrega')) as funcoes;
