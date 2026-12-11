-- SQL 38 (11/12/2026): tabela de bairros do Pede Aki para as lojas com motoboy do app (stores.entrega_modo = 'app').
-- A tabela do Pede Aki e copiada para delivery_zones dessas lojas, entao a tela do cliente e a conferencia do pedido
-- continuam iguais. Os bairros proprios da loja ficam guardados (inativos) e voltam se ela passar a entregar por conta.
-- Enquanto nao houver bairro ativo no Pede Aki, nada muda. Depende dos SQL 17 e 18. Pode rodar mais de uma vez.

create table if not exists public.pedeaki_bairros (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (btrim(nome) <> ''),
  fee numeric(10,2) not null check (fee >= 0),
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);
create unique index if not exists pedeaki_bairros_nome_uk on public.pedeaki_bairros (lower(btrim(nome)));
alter table public.pedeaki_bairros enable row level security;
drop policy if exists pedeaki_bairros_admin on public.pedeaki_bairros;
create policy pedeaki_bairros_admin on public.pedeaki_bairros for all to authenticated
  using (public.is_platform_admin()) with check (public.is_platform_admin());
grant select, insert, update, delete on public.pedeaki_bairros to authenticated;

alter table public.delivery_zones add column if not exists pedeaki_bairro_id uuid references public.pedeaki_bairros(id) on delete cascade;
alter table public.delivery_zones add column if not exists parada_pelo_pedeaki boolean not null default false;
create unique index if not exists delivery_zones_pedeaki_uk on public.delivery_zones (store_id, pedeaki_bairro_id) where pedeaki_bairro_id is not null;

-- deixa os bairros de uma loja de acordo com o tipo de entrega dela
create or replace function public._sincroniza_bairros(p_store uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_usa boolean;
begin
  v_usa := exists (select 1 from public.stores where id = p_store and entrega_modo = 'app')
       and exists (select 1 from public.pedeaki_bairros where ativo);
  perform set_config('pedeaki.bairros', '1', true);
  if v_usa then
    update public.delivery_zones set is_active = false, parada_pelo_pedeaki = true
     where store_id = p_store and pedeaki_bairro_id is null and coalesce(is_active, true);
    insert into public.delivery_zones (store_id, neighborhood_name, fee, is_active, pedeaki_bairro_id)
      select p_store, b.nome, b.fee, b.ativo, b.id from public.pedeaki_bairros b
    on conflict (store_id, pedeaki_bairro_id) where pedeaki_bairro_id is not null
      do update set neighborhood_name = excluded.neighborhood_name, fee = excluded.fee, is_active = excluded.is_active;
  else
    delete from public.delivery_zones where store_id = p_store and pedeaki_bairro_id is not null;
    update public.delivery_zones set is_active = true, parada_pelo_pedeaki = false where store_id = p_store and parada_pelo_pedeaki;
  end if;
  perform set_config('pedeaki.bairros', '', true);
end $$;
revoke all on function public._sincroniza_bairros(uuid) from public, anon, authenticated;

-- o lojista nao altera os bairros enquanto a loja usa o motoboy do Pede Aki
create or replace function public.delivery_zones_do_pedeaki()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_store uuid;
begin
  if tg_op = 'DELETE' then v_store := old.store_id; else v_store := new.store_id; end if;
  if coalesce(current_setting('pedeaki.bairros', true), '') <> '1'
     and auth.uid() is not null and not coalesce(public.is_platform_admin(), false)
     and exists (select 1 from public.stores where id = v_store and entrega_modo = 'app')
     and exists (select 1 from public.pedeaki_bairros where ativo) then
    raise exception 'Os bairros desta loja sao definidos pelo Pede Aki';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
drop trigger if exists delivery_zones_do_pedeaki on public.delivery_zones;
create trigger delivery_zones_do_pedeaki before insert or update or delete on public.delivery_zones
  for each row execute function public.delivery_zones_do_pedeaki();

create or replace function public.pedeaki_bairros_espalhar()
returns trigger language plpgsql security definer set search_path = public as $$
declare r record;
begin
  for r in select id from public.stores where entrega_modo = 'app'
           union select store_id from public.delivery_zones where pedeaki_bairro_id is not null or parada_pelo_pedeaki
  loop perform public._sincroniza_bairros(r.id); end loop;
  return null;
end $$;
drop trigger if exists pedeaki_bairros_espalhar on public.pedeaki_bairros;
create trigger pedeaki_bairros_espalhar after insert or update or delete on public.pedeaki_bairros
  for each statement execute function public.pedeaki_bairros_espalhar();

create or replace function public.stores_bairros_pedeaki()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public._sincroniza_bairros(new.id);
  return null;
end $$;
drop trigger if exists stores_bairros_pedeaki on public.stores;
create trigger stores_bairros_pedeaki after insert or update of entrega_modo on public.stores
  for each row execute function public.stores_bairros_pedeaki();

-- "Eu mesmo entrego": o frete ficou com o Pede Aki na divisao do PIX e precisa voltar para a loja
alter table public.entregas_app add column if not exists frete_devolvido_em timestamptz;

select public._sincroniza_bairros(id) from public.stores where entrega_modo = 'app';

select (select count(*) from public.pedeaki_bairros) as bairros_do_pedeaki,
       (select count(*) from public.stores where entrega_modo = 'app') as lojas_com_motoboy_do_app,
       (select relrowsecurity from pg_class where oid = 'public.pedeaki_bairros'::regclass) as tabela_protegida;
