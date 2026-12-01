-- SQL 26: versão da página inicial do Pede Aki, escolhida no Super Admin (01/12/2026).
-- Fica na mesma linha da marca (plataforma_marca, id 1): leitura pública, escrita só do administrador (regras do SQL 13).
--   inicio_versao   'A' = como era; 'B' = faixa curta no topo + vitrine de produtos + lojas abertas compactas
--   inicio_vitrine  mostra a vitrine de produtos (só na B)
--   inicio_movimento foto da vitrine com movimento de zoom, enquanto o vídeo do lojista não existe
--   inicio_impulso  loja com impulso ativo sobe para o topo dos Abertos agora (até inicio_vagas lojas)
-- Pode rodar duas vezes.
-- O SQL 13 (marca da plataforma) não tinha sido rodado neste banco: a tabela é criada aqui, igual ao SQL 13.

create table if not exists public.plataforma_marca (
  id int primary key check (id = 1),
  nome text not null default 'Pede Aki',
  logo_url text,
  cor_primaria text not null default '#ea580c' check (cor_primaria ~* '^#[0-9a-f]{6}$'),
  cor_secundaria text not null default '#f59e0b' check (cor_secundaria ~* '^#[0-9a-f]{6}$'),
  atualizado_em timestamptz default now()
);
alter table public.plataforma_marca enable row level security;
drop policy if exists marca_leitura_publica on public.plataforma_marca;
create policy marca_leitura_publica on public.plataforma_marca for select to anon, authenticated using (true);
drop policy if exists marca_escrita_admin on public.plataforma_marca;
create policy marca_escrita_admin on public.plataforma_marca for all to authenticated
  using (public.is_platform_admin()) with check (public.is_platform_admin());

alter table public.plataforma_marca add column if not exists inicio_versao text not null default 'A';
alter table public.plataforma_marca drop constraint if exists plataforma_marca_inicio_versao_check;
alter table public.plataforma_marca add constraint plataforma_marca_inicio_versao_check check (inicio_versao in ('A', 'B'));
alter table public.plataforma_marca add column if not exists inicio_vitrine boolean not null default true;
alter table public.plataforma_marca add column if not exists inicio_movimento boolean not null default true;
alter table public.plataforma_marca add column if not exists inicio_impulso boolean not null default true;
alter table public.plataforma_marca add column if not exists inicio_vagas int not null default 3;
alter table public.plataforma_marca drop constraint if exists plataforma_marca_inicio_vagas_check;
alter table public.plataforma_marca add constraint plataforma_marca_inicio_vagas_check check (inicio_vagas between 0 and 10);

insert into public.plataforma_marca (id) values (1) on conflict (id) do nothing;

-- conferência: 1 linha com a versão A ligada (a B só entra quando o Ikarus escolher no Super Admin)
select inicio_versao, inicio_vitrine, inicio_movimento, inicio_impulso, inicio_vagas from public.plataforma_marca where id = 1;
