-- SQL 32: avaliacao do motoboy pelo cliente (10/12/2026).
-- Depois da entrega o cliente da de 1 a 5 estrelas, uma unica vez, em ate 7 dias. O comentario so o Pede Aki le.
-- O motoboy ve a media dele a partir de 5 avaliacoes. Precisa dos SQL 18 e 29. Pode rodar duas vezes.

alter table public.entregas_app add column if not exists nota smallint check (nota between 1 and 5);
alter table public.entregas_app add column if not exists nota_comentario text;
alter table public.entregas_app add column if not exists avaliada_em timestamptz;

create or replace function public.motoboy_avaliar(p_order text, p_phone text, p_nota int, p_comentario text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if p_nota is null or p_nota < 1 or p_nota > 5 then return jsonb_build_object('ok', false, 'erro', 'Escolha de 1 a 5 estrelas.'); end if;
  if not exists (select 1 from public.orders where id::text = p_order and public.fone_canonico(phone) = public.fone_canonico(p_phone)) then
    return jsonb_build_object('ok', false, 'erro', 'Pedido nao encontrado.');
  end if;
  update public.entregas_app
     set nota = p_nota, nota_comentario = nullif(left(btrim(coalesce(p_comentario, '')), 300), ''), avaliada_em = now()
   where order_id = p_order and status = 'entregue' and motoboy_id is not null and nota is null
     and entregue_em > now() - interval '7 days';
  if not found then return jsonb_build_object('ok', false, 'erro', 'Esta entrega nao pode mais ser avaliada.'); end if;
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.motoboy_avaliar(text, text, int, text) from public;
grant execute on function public.motoboy_avaliar(text, text, int, text) to anon, authenticated;

-- andamento do cliente (mesma funcao do SQL 18, com o campo 'avaliada')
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
    -- nao pede nota de novo, nem de entrega sem motoboy ou antiga
    'avaliada', e.nota is not null or e.motoboy_id is null or e.entregue_em is null or e.entregue_em < now() - interval '7 days');
end $$;
revoke all on function public.pedido_entrega(text, text) from public;
grant execute on function public.pedido_entrega(text, text) to anon, authenticated;

-- perfil do motoboy (mesma funcao do SQL 29, com a nota)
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
    -- nota: a media so aparece com 5 avaliacoes ou mais, para o motoboy nao saber quem deu qual nota
    'avaliacoes', (select count(nota) from public.entregas_app where motoboy_id = v_m),
    'nota_media', (select case when count(nota) >= 5 then round(avg(nota), 1) end from public.entregas_app where motoboy_id = v_m),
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

-- conferencia: tem que dar 3 colunas e 1 funcao
select (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'entregas_app' and column_name in ('nota', 'nota_comentario', 'avaliada_em')) as colunas,
       (select count(*) from pg_proc where proname = 'motoboy_avaliar') as funcoes;
