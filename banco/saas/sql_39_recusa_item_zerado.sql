-- SQL 39 (14/12/2026): o servidor recusa item de R$ 0,00 em pedido do site ou do app de loja de COMISSAO.
-- Caso real: refrigerante cadastrado sem preco proprio (o preco vem dos sabores em Adicionais). A tela ja exige escolher
-- um sabor, mas quem chamasse o servidor direto conseguia uma linha de R$ 0. Vale para todo pedido que nasce em
-- orders com origem WEB ou APP (inclusive o PIX online). Balcao, mesa, garcom e lojas PDV nao mudam.
-- Pode rodar mais de uma vez.

create or replace function public.orders_recusa_item_zerado()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_item jsonb; v_add jsonb; v_soma numeric;
begin
  if new.origin is null or new.origin not in ('WEB', 'APP') or jsonb_typeof(new.items) <> 'array' then return new; end if;
  if not exists (select 1 from public.stores where id = new.store_id and modelo = 'comissao') then return new; end if;
  for v_item in select * from jsonb_array_elements(new.items) loop
    if coalesce(v_item->>'id', '') = '888888' then continue; end if;
    v_soma := coalesce(nullif(v_item->>'price', '')::numeric, 0);
    if jsonb_typeof(v_item->'selectedAddons') = 'array' then
      for v_add in select * from jsonb_array_elements(v_item->'selectedAddons') loop
        v_soma := v_soma + coalesce(nullif(v_add->>'price', '')::numeric, 0);
      end loop;
    end if;
    if v_soma <= 0 then
      raise exception 'O item % precisa de uma opcao escolhida', coalesce(v_item->>'name', v_item->>'id', '');
    end if;
  end loop;
  return new;
end $$;

drop trigger if exists orders_recusa_item_zerado on public.orders;
create trigger orders_recusa_item_zerado before insert on public.orders
  for each row execute function public.orders_recusa_item_zerado();

select (select count(*) from pg_trigger where tgname = 'orders_recusa_item_zerado' and not tgisinternal) as gatilho_criado;
