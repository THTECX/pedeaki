-- SQL 25: VARIACOES DE PRODUTO (fatias, tamanho, numeracao, cor...), PIZZA MEIO A MEIO e ADICIONAL COM PRECO POR TAMANHO.
-- Desenho em DESIGN-VARIACOES.md. So ACRESCENTA colunas e funcoes e troca a criar_pedido_publico por uma versao que
-- confere tambem as variacoes. Produto SEM variacao continua conferido exatamente como antes. Pode rodar de novo.

-- 1. Colunas novas
alter table public.menu_items add column if not exists variacoes jsonb;          -- grupos: [{id, nome, modo: define|soma, opcoes: [{id, nome, preco, pausada, maxSabores}]}]
alter table public.addons add column if not exists precos_por_tamanho jsonb;     -- {"30 cm": 8, "35 cm": 10} (chave em minusculas)

-- 2. O produto tem variacao de verdade? (algum grupo com opcao)
create or replace function public._tem_variacao(p jsonb)
returns boolean language sql immutable as $$
  select case when jsonb_typeof(p) = 'array' then exists (
    select 1 from jsonb_array_elements(p) g where jsonb_typeof(g->'opcoes') = 'array' and jsonb_array_length(g->'opcoes') > 0) else false end;
$$;

-- 3. Confere a escolha do cliente e devolve o preco minimo aceito (por unidade, sem adicionais) e o tamanho escolhido.
--    Regras (iguais a src/utils/variacoes.ts): todo grupo obrigatorio, uma opcao por grupo, opcao pausada recusada;
--    grupo "define" da o preco; grupo "soma" soma; pizza dividida cobra o sabor mais caro no tamanho escolhido,
--    sabores da mesma categoria, disponiveis, com aquele tamanho, no maximo maxSabores.
create or replace function public._conferir_variacao(p_store uuid, p_item jsonb, p_var jsonb, p_categoria bigint, p_preco_produto numeric, p_nome text)
returns table (esperado numeric, tamanho text)
language plpgsql stable security definer set search_path = public as $$
declare
  g jsonb; o jsonb; v_esc text; v_base numeric := null; v_soma numeric := 0; v_tam text := null; v_max int := 1;
  v_sab jsonb; v_n int; v_s record; v_p numeric;
begin
  for g in select * from jsonb_array_elements(p_var) loop
    if jsonb_typeof(g->'opcoes') is distinct from 'array' or jsonb_array_length(g->'opcoes') = 0 then continue; end if;
    v_esc := null; o := null;
    if jsonb_typeof(p_item->'escolhas') = 'array' then
      select e->>'o' into v_esc from jsonb_array_elements(p_item->'escolhas') e where e->>'g' = g->>'id' limit 1;
    end if;
    if v_esc is null then raise exception 'Escolha % de %', lower(coalesce(nullif(g->>'nome', ''), 'a opcao')), p_nome; end if;
    select x into o from jsonb_array_elements(g->'opcoes') x where x->>'id' = v_esc limit 1;
    if o is null then raise exception 'A opcao escolhida de % nao existe mais. Escolha de novo.', p_nome; end if;
    if coalesce((o->>'pausada')::boolean, false) then raise exception '% de % acabou', o->>'nome', p_nome; end if;
    if coalesce((o->>'preco')::numeric, 0) < 0 then raise exception 'Preco invalido em %', p_nome; end if;
    if g->>'modo' = 'define' then
      v_base := coalesce((o->>'preco')::numeric, 0);
      v_tam := o->>'nome';
      v_max := greatest(1, coalesce((o->>'maxSabores')::int, 1));
    else
      v_soma := v_soma + coalesce((o->>'preco')::numeric, 0);
    end if;
  end loop;

  v_sab := coalesce(p_item->'sabores', '[]'::jsonb);
  if jsonb_typeof(v_sab) <> 'array' then raise exception 'Sabores invalidos em %', p_nome; end if;
  v_n := jsonb_array_length(v_sab);
  if v_n > 0 then
    if v_tam is null then raise exception '% nao pode ser dividido', p_nome; end if;
    if v_n + 1 > v_max then raise exception 'O tamanho % aceita ate % sabor(es)', v_tam, v_max; end if;
    for v_s in
      select t.id as pedido, m.id, m.name, m.variacoes, coalesce(m.is_available, true) as dispo, m.category_id
        from jsonb_array_elements_text(v_sab) t(id)
        left join public.menu_items m on m.id::text = t.id and m.store_id = p_store
    loop
      if v_s.id is null then raise exception 'Um dos sabores de % nao existe mais', p_nome; end if;
      if not v_s.dispo then raise exception 'O sabor % esta indisponivel', v_s.name; end if;
      if v_s.category_id is distinct from p_categoria then raise exception 'O sabor % nao pode entrar em %', v_s.name, p_nome; end if;
      v_p := null;
      if jsonb_typeof(v_s.variacoes) = 'array' then
        select (x->>'preco')::numeric into v_p
          from jsonb_array_elements(v_s.variacoes) gg,
               jsonb_array_elements(case when jsonb_typeof(gg->'opcoes') = 'array' then gg->'opcoes' else '[]'::jsonb end) x
         where gg->>'modo' = 'define' and lower(btrim(x->>'nome')) = lower(btrim(v_tam)) and not coalesce((x->>'pausada')::boolean, false)
         limit 1;
      end if;
      if v_p is null then raise exception 'O sabor % nao tem o tamanho %', v_s.name, v_tam; end if;
      v_base := greatest(v_base, v_p);
    end loop;
  end if;

  esperado := coalesce(v_base, p_preco_produto) + v_soma;
  tamanho := v_tam;
  return next;
end $$;
revoke all on function public._conferir_variacao(uuid, jsonb, jsonb, bigint, numeric, text) from public, anon, authenticated;

-- 4. Pedido do site e do app: mesma funcao do SQL 11, agora conferindo variacao, sabores e preco por tamanho.
create or replace function public.criar_pedido_publico(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_store   uuid := nullif(p->>'store_id', '')::uuid;
  v_loja    record;
  v_cfg     record;
  v_item    jsonb;
  v_add     jsonb;
  v_id_txt  text;
  v_db      numeric;
  v_preco   numeric;
  v_qtd     numeric;
  v_adds    numeric;
  v_soma    numeric := 0;
  v_fid     numeric := 0;
  v_gratis  int := 0;
  v_total   numeric := coalesce((p->>'total')::numeric, -1);
  v_frete   numeric := coalesce((p->>'delivery_fee')::numeric, 0);
  v_pagto   text := p->>'payment_method';
  v_tipo    text := p->>'order_type';
  v_origem  text := p->>'origin';
  v_pct     numeric := 0;
  v_combo   numeric := 0;
  v_cfg_frete numeric := 0;
  v_troco   numeric;
  v_min     numeric := 15;
  v_dispo   boolean;
  v_recentes int;
  v_estrito boolean;
  v_add_db  numeric;
  v_end     text;
  v_zfee    numeric;
  v_zona    numeric;
  v_frete_min numeric;
  v_minimo  numeric;
  v_linha   public.orders;
  v_desc    numeric;
  v_var     jsonb;
  v_cat     bigint;
  v_nome_db text;
  v_tam     text;
begin
  if v_store is null then raise exception 'Pedido sem loja'; end if;

  select id, is_active, aceita_dinheiro, modelo into v_loja from public.stores where id = v_store;
  if not found or coalesce(v_loja.is_active, false) = false then
    raise exception 'Loja indisponivel';
  end if;

  -- so o site e o app do cliente entram por aqui; balcao, mesa e garcom seguem outro caminho
  -- lojas de comissao (novas) seguem a regra completa; as antigas (PDV) ficam mais tolerantes para nao quebrar o que ja funciona
  v_estrito := coalesce(v_loja.modelo, 'pdv') = 'comissao';

  if v_origem is null or v_origem not in ('WEB', 'APP') then
    raise exception 'Origem do pedido nao permitida';
  end if;
  if v_tipo not in ('Entrega', 'Retirada') then
    raise exception 'Tipo de pedido nao permitido';
  end if;
  if v_pagto not in ('Dinheiro', 'Cartão', 'PIX') then
    raise exception 'Forma de pagamento invalida';
  end if;
  if v_pagto = 'Dinheiro' and coalesce(v_loja.aceita_dinheiro, true) = false then
    raise exception 'Esta loja nao aceita pagamento em dinheiro';
  end if;

  if length(p::text) > 200000 then raise exception 'Pedido grande demais'; end if;
  if length(regexp_replace(coalesce(p->>'phone', ''), '\D', '', 'g')) < 10 then raise exception 'Informe um telefone valido'; end if;

  if jsonb_typeof(p->'items') <> 'array' or jsonb_array_length(p->'items') = 0 or jsonb_array_length(p->'items') > 60 then
    raise exception 'Pedido sem itens';
  end if;

  select coalesce(combo_price, 0) as combo, coalesce(app_discount_percentage, 0) as pct,
         coalesce(is_app_discount_enabled, false) as ligado, coalesce(delivery_fee, 0) as frete,
         coalesce(min_order_value, 15) as minimo
    into v_cfg from public.settings where store_id = v_store limit 1;
  if found then
    v_combo := v_cfg.combo;
    v_cfg_frete := v_cfg.frete;
    v_min := v_cfg.minimo;
    if v_cfg.ligado then v_pct := v_cfg.pct; end if;
  end if;

  for v_item in select * from jsonb_array_elements(p->'items') loop
    v_id_txt := v_item->>'id';
    v_preco  := coalesce((v_item->>'price')::numeric, 0);
    v_qtd    := coalesce((v_item->>'quantity')::numeric, 1);
    if v_qtd <= 0 or v_qtd > 99 or (v_qtd <> trunc(v_qtd) and coalesce((v_item->>'weightKg')::numeric, 0) <= 0) then raise exception 'Quantidade invalida'; end if;

    -- linha de desconto de fidelidade (o app limita a R$ 20)
    if v_id_txt = '888888' then
      if v_estrito then raise exception 'Desconto de fidelidade nao disponivel nesta loja'; end if;
      if v_preco > 0 then raise exception 'Desconto invalido'; end if;
      v_fid := v_fid + (-v_preco) * v_qtd;
      if v_fid > 20.01 then raise exception 'Desconto acima do permitido'; end if;
      v_soma := v_soma + v_preco * v_qtd;
      continue;
    end if;

    -- preco de referencia: produto da loja ou promocao ativa da loja
    v_db := null;
    v_dispo := true;
    v_var := null; v_cat := null; v_nome_db := null; v_tam := null;
    select price, coalesce(is_available, true), variacoes, category_id, name into v_db, v_dispo, v_var, v_cat, v_nome_db
      from public.menu_items where id::text = v_id_txt and store_id = v_store limit 1;
    if v_db is not null and not v_dispo then raise exception 'O item % esta indisponivel no momento', coalesce(v_item->>'name', v_id_txt); end if;
    if v_db is null then
      select price into v_db from public.promotions where id::text = v_id_txt and store_id = v_store and coalesce(is_active, true) limit 1;
    end if;
    if v_db is null then raise exception 'Item % nao existe no cardapio desta loja', coalesce(v_item->>'name', v_id_txt); end if;

    -- produto com variacao (SQL 25): o preco de referencia vem da opcao escolhida (tamanho, fatias...) e dos sabores
    if public._tem_variacao(v_var) then
      select c.esperado, c.tamanho into v_db, v_tam
        from public._conferir_variacao(v_store, v_item, v_var, v_cat, v_db, coalesce(v_nome_db, v_item->>'name', v_id_txt)) c;
    end if;

    -- item de resgate de fidelidade entra a zero, no maximo um por pedido
    if v_preco = 0 and (coalesce(v_item->>'isLoyaltyRedemption', 'false') = 'true' or coalesce(v_item->>'notes', '') ilike '%fidelidade%') then
      if v_estrito then raise exception 'Item gratis nao disponivel nesta loja'; end if;
      v_gratis := v_gratis + 1;
      if v_gratis > 1 then raise exception 'Mais de um item gratis no pedido'; end if;
    elsif coalesce((v_item->>'weightKg')::numeric, 0) > 0 then
      if v_estrito then raise exception 'Item por peso nao e vendido pelo site'; end if;
      if v_preco < 0 then raise exception 'Preco invalido'; end if;
    elsif v_preco < v_db - 0.01 then
      raise exception 'Preco do item % diferente do cardapio', coalesce(v_item->>'name', v_id_txt);
    end if;

    -- complementos: nunca negativos
    v_adds := 0;
    if jsonb_typeof(v_item->'selectedAddons') = 'array' then
      for v_add in select * from jsonb_array_elements(v_item->'selectedAddons') loop
        if coalesce((v_add->>'price')::numeric, 0) < 0 then raise exception 'Complemento com preco invalido'; end if;
        -- complemento tem que existir na loja e nao pode custar menos que o cadastrado
        v_add_db := null;
        -- preco por tamanho (SQL 25): borda de 30 cm custa diferente da de 20 cm
        select coalesce(case when v_tam is not null then nullif(precos_por_tamanho->>lower(btrim(v_tam)), '')::numeric end, price) into v_add_db
          from public.addons where id::text = (v_add->>'id') and store_id = v_store limit 1;
        if v_add_db is null then
          if v_estrito then raise exception 'Complemento % nao existe nesta loja', coalesce(v_add->>'name', v_add->>'id'); end if;
        elsif coalesce((v_add->>'price')::numeric, 0) < v_add_db - 0.01 then
          raise exception 'Preco do complemento % diferente do cadastrado', coalesce(v_add->>'name', v_add->>'id');
        end if;
        v_adds := v_adds + coalesce((v_add->>'price')::numeric, 0);
      end loop;
    end if;

    v_soma := v_soma + (v_preco + v_adds + case when coalesce(v_item->>'isCombo', 'false') = 'true' then v_combo else 0 end) * v_qtd;
  end loop;

  -- campo discount e so informativo: nunca negativo e nunca maior que a soma dos itens
  v_desc := least(greatest(coalesce(nullif(p->>'discount', '')::numeric, 0), 0), greatest(v_soma, 0));

  -- frete: nao pode ser menor que a menor taxa da loja
  if v_tipo = 'Entrega' then
    -- taxa do bairro que aparece no endereco ("... - Bairro: PINDAIBA"); o nome mais longo vence
    v_end := upper(translate(coalesce(p->>'address', ''), 'ÁÀÂÃÉÊÍÓÔÕÚÇáàâãéêíóôõúç', 'AAAAEEIOOOUCaaaaeeiooouc'));
    select fee into v_zfee from public.delivery_zones
     where store_id = v_store and coalesce(is_active, true)
       and position(upper(translate(neighborhood_name, 'ÁÀÂÃÉÊÍÓÔÕÚÇáàâãéêíóôõúç', 'AAAAEEIOOOUCaaaaeeiooouc')) in v_end) > 0
     order by length(neighborhood_name) desc limit 1;
    select min(fee) into v_zona from public.delivery_zones where store_id = v_store and coalesce(is_active, true);
    v_frete_min := coalesce(v_zfee, v_zona, v_cfg_frete);
    if v_frete < v_frete_min - 0.01 then raise exception 'Taxa de entrega menor que a da loja (minimo %)', round(v_frete_min, 2); end if;
  else
    v_frete := 0;
  end if;

  -- total: soma dos itens, menos o desconto de retirada, mais o frete (com 10 centavos de folga)
  v_minimo := v_soma - case when v_tipo = 'Retirada' then v_soma * v_pct / 100 else 0 end + v_frete;
  if v_total < 0 or v_total + 0.10 < v_minimo then
    raise exception 'Total do pedido diferente do calculado (esperado %)', round(v_minimo, 2);
  end if;
  if v_total > v_minimo + 500 then raise exception 'Total do pedido invalido'; end if;
  if v_tipo = 'Entrega' and v_minimo < v_min - 0.01 then raise exception 'Pedido minimo para entrega: R$ %', round(v_min, 2); end if;

  -- freio de volume: poucos pedidos por telefone e por loja em 10 minutos
  if nullif(p->>'phone', '') is not null then
    select count(*) into v_recentes from public.orders where store_id = v_store and phone = p->>'phone' and origin in ('WEB', 'APP') and timestamp > now() - interval '10 minutes';
    if v_recentes >= 4 then raise exception 'Muitos pedidos em pouco tempo. Aguarde alguns minutos.'; end if;
  end if;
  select count(*) into v_recentes from public.orders where store_id = v_store and origin in ('WEB', 'APP') and timestamp > now() - interval '10 minutes';
  if v_recentes >= 60 then raise exception 'A loja esta com muitos pedidos agora. Tente em instantes.'; end if;

  -- troco: a coluna e numerica; aceita "50", "R$ 50,00" e ignora o que nao for numero
  begin
    v_troco := nullif(replace(regexp_replace(coalesce(p->>'change_for', ''), '[^0-9,.]', '', 'g'), ',', '.'), '')::numeric;
  exception when others then
    v_troco := null;
  end;

  insert into public.orders (
    customer_name, phone, address, reference_point, order_type, payment_method, status, change_for,
    items, total, store_id, printed, observation, discount, delivery_fee, combo_price, origin,
    is_loyalty_eligible, status_history, timestamp
  ) values (
    left(coalesce(p->>'customer_name', ''), 120),
    nullif(p->>'phone', ''),
    left(coalesce(p->>'address', ''), 300),
    left(coalesce(p->>'reference_point', ''), 200),
    v_tipo, v_pagto, 'Novo', v_troco,
    p->'items', round(v_total, 2), v_store, false, left(coalesce(p->>'observation', ''), 500),
    v_desc, v_frete, nullif(p->>'combo_price', '')::numeric, v_origem,
    (v_total + v_desc) >= 35,
    jsonb_build_array(jsonb_build_object('status', 'Novo', 'timestamp', now())),
    now()
  ) returning * into v_linha;

  return to_jsonb(v_linha);
end;
$$;

revoke all on function public.criar_pedido_publico(jsonb) from public;
grant execute on function public.criar_pedido_publico(jsonb) to anon, authenticated;

-- Conferencia: deve devolver as quatro linhas com true
select 'coluna variacoes' as item, exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'menu_items' and column_name = 'variacoes') as ok
union all select 'coluna precos_por_tamanho', exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'addons' and column_name = 'precos_por_tamanho')
union all select 'conferencia da variacao', exists (select 1 from pg_proc where proname = '_conferir_variacao')
union all select 'pedido atualizado', position('_conferir_variacao' in pg_get_functiondef('public.criar_pedido_publico(jsonb)'::regprocedure)) > 0;
