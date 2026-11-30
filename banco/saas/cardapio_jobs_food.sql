-- Cardápio completo da Jobs Food (30/11/2026), tirado das fotos que o Ikarus mandou.
-- Pode rodar duas vezes: categoria, produto e borda que já existem (mesmo nome) não são criados de novo.
-- Pizzas com tamanho "4 fatias (20 cm)", "8 fatias (30 cm)", "10 fatias (35 cm)"; 8 e 10 fatias aceitam meio a meio
-- (até 2 sabores da mesma categoria). Bordas de Catupiry e Cheddar: adicionais com preço por tamanho (5 / 8 / 10),
-- ligadas a todas as pizzas tradicionais, especiais e gourmet.
do $$
declare
  v_loja uuid;
  v_qtd int;
  v_cat bigint;
  v_borda_cat uuid;
  v_borda_ched uuid;
  r record;
  v_var jsonb;
  t record;
  v_bordas jsonb;
begin
  select count(*) into v_qtd from public.stores where name ilike '%job%';
  if v_qtd <> 1 then raise exception 'Achei % loja(s) com "job" no nome. Precisa ser exatamente 1.', v_qtd; end if;
  select id into v_loja from public.stores where name ilike '%job%';

  create temp table _cardapio (ordem serial, cat text, nome text, descricao text, preco numeric, tabela text) on commit drop;
  -- tabela: TRAD / ESP / GOUR = pizza com os 3 tamanhos; SALG = salgados com 3 tamanhos; null = preço único
  insert into _cardapio (cat, nome, descricao, preco, tabela) values
  ('Pizzas Tradicionais', '4 Queijos', 'Molho de tomate, mussarela, catupiry, provolone ralado, parmesão e orégano', null, 'TRAD'),
  ('Pizzas Tradicionais', 'Atum', 'Molho de tomate, mussarela, atum, ovo cozido, tomate e cebola', null, 'TRAD'),
  ('Pizzas Tradicionais', 'Mussarela', 'Molho de tomate, mussarela, tomate e orégano', null, 'TRAD'),
  ('Pizzas Tradicionais', 'Napolitana', 'Molho de tomate, mussarela, presunto, cebola, tomate e orégano', null, 'TRAD'),
  ('Pizzas Tradicionais', 'Palmito', 'Molho de tomate, mussarela, palmito e azeitonas', null, 'TRAD'),
  ('Pizzas Tradicionais', 'Alho Poró', 'Molho de tomate, mussarela, alho poró, alho frito e orégano', null, 'TRAD'),
  ('Pizzas Tradicionais', 'Frango com Cheddar', 'Molho de tomate, mussarela, frango, cheddar, milho, tomate e orégano', null, 'TRAD'),
  ('Pizzas Tradicionais', 'Calabresa com Catupiry', 'Molho de tomate, mussarela, calabresa, catupiry e cebola', null, 'TRAD'),
  ('Pizzas Tradicionais', 'Frango com Calabresa', 'Molho de tomate, mussarela, frango, calabresa, tomate, cebola e orégano', null, 'TRAD'),
  ('Pizzas Tradicionais', 'Salame Italiano', 'Molho de tomate, mussarela, salame italiano e cebola', null, 'TRAD'),
  ('Pizzas Tradicionais', 'Pepperoni', 'Molho de tomate, mussarela, pepperoni e cebola', null, 'TRAD'),
  ('Pizzas Tradicionais', 'Frango com Palmito', 'Molho de tomate, mussarela, frango, palmito, cebola e tomate', null, 'TRAD'),
  ('Pizzas Tradicionais', 'Calabresa', 'Molho de tomate, mussarela, calabresa, cebola e azeitonas', null, 'TRAD'),
  ('Pizzas Tradicionais', 'Presunto e Mussarela', 'Molho de tomate, mussarela, presunto, tomate, azeitonas e orégano', null, 'TRAD'),
  ('Pizzas Tradicionais', 'Bacon', 'Molho de tomate, mussarela, bacon fatiado, tomate e orégano', null, 'TRAD'),
  ('Pizzas Tradicionais', 'Frango com Catupiry', 'Molho de tomate, mussarela, frango, catupiry, milho, tomate e orégano', null, 'TRAD'),
  ('Pizzas Tradicionais', 'Marguerita', 'Molho de tomate, mussarela, tomate e manjericão', null, 'TRAD'),
  ('Pizzas Tradicionais', 'Lombo Canadense', 'Molho de tomate, mussarela, lombo canadense, alho frito e orégano', null, 'TRAD'),
  ('Pizzas Tradicionais', 'Lombo com Catupiry', 'Molho de tomate, mussarela, lombo canadense, catupiry e orégano', null, 'TRAD'),
  ('Pizzas Tradicionais', 'Lombo com Cheddar', 'Molho de tomate, mussarela, lombo canadense, cheddar e orégano', null, 'TRAD'),

  ('Pizzas Especiais', 'Frango Especial da Casa', 'Molho de tomate, mussarela, frango, catupiry, milho, tomate, cebola, bacon e orégano', null, 'ESP'),
  ('Pizzas Especiais', 'Lombo Trançado', 'Molho de tomate, mussarela, lombo canadense, catupiry, cheddar, alho frito e orégano', null, 'ESP'),
  ('Pizzas Especiais', 'Job''s Creme de Leite', 'Molho de tomate, mussarela, calabresa, bacon em cubos, creme de leite e orégano', null, 'ESP'),
  ('Pizzas Especiais', 'Portuguesa', 'Molho de tomate, mussarela, presunto, milho, pimentão, tomate, ovo, bacon e cebola', null, 'ESP'),
  ('Pizzas Especiais', 'Catuperoni', 'Molho de tomate, mussarela, pepperoni, catupiry e cebola', null, 'ESP'),
  ('Pizzas Especiais', '5 Queijos', 'Molho de tomate, mussarela, catupiry, cheddar, parmesão, provolone ralado e orégano', null, 'ESP'),
  ('Pizzas Especiais', 'Job''s Palmito Especial', 'Molho de tomate, mussarela, palmito, tomate em brunoise, azeitonas, alho poró e alho frito', null, 'ESP'),

  ('Pizzas Gourmet', 'Costela', 'Molho de tomate, mussarela, costela bovina, pimenta biquinho, cebola caramelizada e cebolinha', null, 'GOUR'),
  ('Pizzas Gourmet', 'Strogonoff de Frango', 'Molho de tomate, mussarela, strogonoff de frango, milho, azeitonas e batata palha', null, 'GOUR'),
  ('Pizzas Gourmet', 'Atrevida', 'Molho de tomate, mussarela, cream cheese, goiabada e raspa de limão', null, 'GOUR'),

  ('Pizzas Doces', 'Pizza Doce Brigadeiro', 'Pizza doce de 25 cm. Chocolate ao leite e granulé', 44.99, null),
  ('Pizzas Doces', 'Pizza Doce KitKat', 'Pizza doce de 25 cm. Creme de KitKat e KitKat', 44.99, null),
  ('Pizzas Doces', 'Pizza Doce Confete', 'Pizza doce de 25 cm. Creme de avelã e confete', 44.99, null),
  ('Pizzas Doces', 'Pizza Doce Paçoca com Doce de Leite', 'Pizza doce de 25 cm. Doce de leite e paçoca', 44.99, null),
  ('Pizzas Doces', 'Pizza Doce Ninho com Avelã', 'Pizza doce de 25 cm. Brigadeiro de leite Ninho, avelã trançada e leite em pó', 44.99, null),

  ('Pizzas Fritas', 'Pizza Frita Calabresa', 'Molho de tomate, mussarela, calabresa, cebola e orégano', 30, null),
  ('Pizzas Fritas', 'Pizza Frita Frango com Catupiry', 'Molho de tomate, mussarela, frango, catupiry, tomate e orégano', 30, null),
  ('Pizzas Fritas', 'Pizza Frita Presunto e Queijo', 'Molho de tomate, mussarela, presunto, tomate, orégano e azeitonas', 30, null),

  ('Esfihas', 'Esfiha de Carne', 'Caixa com 6 unidades. Salgada', 50, null),
  ('Esfihas', 'Esfiha de Queijo', 'Caixa com 6 unidades. Salgada', 50, null),
  ('Esfihas', 'Esfiha de Queijo com Bacon', 'Caixa com 6 unidades. Salgada', 50, null),
  ('Esfihas', 'Esfiha de Frango com Catupiry', 'Caixa com 6 unidades. Salgada', 50, null),
  ('Esfihas', 'Esfiha de Brigadeiro', 'Caixa com 6 unidades. Doce', 50, null),
  ('Esfihas', 'Esfiha de Confete', 'Caixa com 6 unidades. Doce', 50, null),
  ('Esfihas', 'Esfiha de Doce de Leite', 'Caixa com 6 unidades. Doce', 50, null),
  ('Esfihas', 'Esfiha de Paçoca com Doce de Leite', 'Caixa com 6 unidades. Doce', 50, null),
  ('Esfihas', 'Esfiha de KitKat', 'Caixa com 6 unidades. Doce', 50, null),
  ('Esfihas', 'Esfiha de Ninho com Avelã', 'Caixa com 6 unidades. Doce', 50, null),

  ('Salgados', 'Salgados Sortidos', 'Coxinha de frango, enroladinho de presunto e queijo, medalhão de salsicha, bolinha de milho com catupiry, croquete de carne, bolinha de queijo, kibe recheado com catupiry e travesseirinho de carne', null, 'SALG'),
  ('Salgados', 'Combo 30 Salgados + Refri 1L', '30 salgados sortidos e 1 refrigerante de 1 litro', 32, null),
  ('Salgados', 'Combo 100 Salgados + Refri 2L', '100 salgados sortidos e 1 refrigerante de 2 litros', 95, null),

  ('Mini Churros', 'Mini Churros (20 unidades)', '20 mini churros', 25, null),

  ('Bebidas', 'Coca-Cola 2L', '', 15, null),
  ('Bebidas', 'Coca-Cola 2L Zero', '', 15, null),
  ('Bebidas', 'Coca-Cola 600ml', '', 8, null),
  ('Bebidas', 'Coca-Cola 600ml Zero', '', 8, null),
  ('Bebidas', 'Guaraná Antarctica 2L', '', 12, null),
  ('Bebidas', 'Guaraná Antarctica 1L', '', 8, null),
  ('Bebidas', 'Guaraná Kuat 2L', '', 10, null),
  ('Bebidas', 'Fanta Laranja', '', 12, null),
  ('Bebidas', 'Água Mineral 500ml', '', 3, null),
  ('Bebidas', 'Água com Gás 500ml', '', 4, null);

  create temp table _tamanhos (tabela text, ordem int, nome text, preco numeric, sabores int) on commit drop;
  insert into _tamanhos values
  ('TRAD', 1, '4 fatias (20 cm)', 27, 1), ('TRAD', 2, '8 fatias (30 cm)', 35, 2), ('TRAD', 3, '10 fatias (35 cm)', 60, 2),
  ('ESP', 1, '4 fatias (20 cm)', 29, 1), ('ESP', 2, '8 fatias (30 cm)', 40, 2), ('ESP', 3, '10 fatias (35 cm)', 65, 2),
  ('GOUR', 1, '4 fatias (20 cm)', 32, 1), ('GOUR', 2, '8 fatias (30 cm)', 50, 2), ('GOUR', 3, '10 fatias (35 cm)', 70, 2),
  ('SALG', 1, 'Pequena (30 unidades)', 27, 1), ('SALG', 2, 'Média (50 unidades)', 50, 1), ('SALG', 3, 'Grande (100 unidades)', 90, 1);

  -- categorias, na ordem do cardápio (a loja mostra pela ordem de criação)
  for r in select cat, min(ordem) o from _cardapio group by cat order by o loop
    if not exists (select 1 from public.categories where store_id = v_loja and lower(btrim(name)) = lower(r.cat)) then
      insert into public.categories (name, store_id) values (r.cat, v_loja);
    end if;
  end loop;

  -- bordas: adicionais com preço por tamanho (o preço base 5 vale se algum tamanho não estiver na tabela)
  select id into v_cat from public.categories where store_id = v_loja and lower(btrim(name)) = 'pizzas tradicionais' limit 1;
  select id into v_borda_cat from public.addons where store_id = v_loja and lower(btrim(name)) = 'borda de catupiry' limit 1;
  if v_borda_cat is null then
    insert into public.addons (store_id, name, price, category_id, is_available, precos_por_tamanho)
    values (v_loja, 'Borda de Catupiry', 5, v_cat, true, '{"4 fatias (20 cm)": 5, "8 fatias (30 cm)": 8, "10 fatias (35 cm)": 10}')
    returning id into v_borda_cat;
  end if;
  select id into v_borda_ched from public.addons where store_id = v_loja and lower(btrim(name)) = 'borda de cheddar' limit 1;
  if v_borda_ched is null then
    insert into public.addons (store_id, name, price, category_id, is_available, precos_por_tamanho)
    values (v_loja, 'Borda de Cheddar', 5, v_cat, true, '{"4 fatias (20 cm)": 5, "8 fatias (30 cm)": 8, "10 fatias (35 cm)": 10}')
    returning id into v_borda_ched;
  end if;
  v_bordas := jsonb_build_array(v_borda_cat::text, v_borda_ched::text);

  -- produtos
  for r in select * from _cardapio order by ordem loop
    select id into v_cat from public.categories where store_id = v_loja and lower(btrim(name)) = lower(r.cat) limit 1;
    if exists (select 1 from public.menu_items where store_id = v_loja and category_id = v_cat and lower(btrim(name)) = lower(r.nome)) then
      continue;
    end if;
    v_var := null;
    if r.tabela is not null then
      select jsonb_build_array(jsonb_build_object(
               'id', substr(md5(random()::text), 1, 8),
               'nome', 'Tamanho',
               'modo', 'define',
               'opcoes', jsonb_agg(jsonb_build_object('id', substr(md5(random()::text || t2.ordem), 1, 8), 'nome', t2.nome, 'preco', t2.preco, 'maxSabores', t2.sabores) order by t2.ordem)))
        into v_var
        from _tamanhos t2 where t2.tabela = r.tabela;
    end if;
    insert into public.menu_items (store_id, category_id, name, description, price, is_available, eligible_for_combo, is_combo, variacoes, allowed_addons)
    values (v_loja, v_cat, r.nome, r.descricao,
            coalesce(r.preco, (select min(preco) from _tamanhos t3 where t3.tabela = r.tabela)),
            true, false, false, v_var,
            case when r.tabela in ('TRAD', 'ESP', 'GOUR') then v_bordas else '[]'::jsonb end);
  end loop;
end $$;

-- conferência: quantos produtos ficaram em cada categoria da Jobs Food
select c.name as categoria, count(m.id) as produtos, min(m.price) as menor_preco, max(m.price) as maior_preco
  from public.categories c
  join public.stores s on s.id = c.store_id and s.name ilike '%job%'
  left join public.menu_items m on m.category_id = c.id
 group by c.id, c.name
 order by c.id;
