-- SQL 28: fotos da vitrine escolhidas pelo Ikarus (01/12/2026). Super Admin > Shopping > Fotos da vitrine.
-- Guarda a FOTO aprovada de cada produto (o link da imagem), não só o produto: se o lojista trocar a foto, o
-- produto sai da vitrine e volta para a lista como "foto trocada", esperando aprovação.
-- escolhida false = o Ikarus viu a foto e deixou de fora (não aparece mais como "nova").
-- inicio_curadoria: true = só as fotos escolhidas rodam; false = todas com foto (automático).
-- Precisa do SQL 26. Pode rodar duas vezes.

create table if not exists public.vitrine_fotos (
  menu_item_id bigint primary key,
  store_id uuid not null,
  image text not null,
  escolhida boolean not null default true,
  aprovado_em timestamptz not null default now()
);
alter table public.vitrine_fotos add column if not exists escolhida boolean not null default true;
create index if not exists vitrine_fotos_loja on public.vitrine_fotos (store_id);

alter table public.vitrine_fotos enable row level security;
drop policy if exists vitrine_fotos_leitura on public.vitrine_fotos;
create policy vitrine_fotos_leitura on public.vitrine_fotos for select to anon, authenticated using (true);
drop policy if exists vitrine_fotos_admin on public.vitrine_fotos;
create policy vitrine_fotos_admin on public.vitrine_fotos for all to authenticated
  using (public.is_platform_admin()) with check (public.is_platform_admin());

alter table public.plataforma_marca add column if not exists inicio_curadoria boolean not null default true;

-- conferência: curadoria ligada (true) e nenhuma foto escolhida ainda (0)
select (select inicio_curadoria from public.plataforma_marca where id = 1) as so_as_escolhidas,
       (select count(*) from public.vitrine_fotos where escolhida) as fotos_escolhidas;
