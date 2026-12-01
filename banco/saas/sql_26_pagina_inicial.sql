-- SQL 26: versão da página inicial do Pede Aki, escolhida no Super Admin (01/12/2026).
-- Fica na mesma linha da marca (plataforma_marca, id 1): leitura pública, escrita só do administrador (regras do SQL 13).
--   inicio_versao   'A' = como era; 'B' = faixa curta no topo + vitrine de produtos + lojas abertas compactas
--   inicio_vitrine  mostra a vitrine de produtos (só na B)
--   inicio_movimento foto da vitrine com movimento de zoom, enquanto o vídeo do lojista não existe
--   inicio_impulso  loja com impulso ativo sobe para o topo dos Abertos agora (até inicio_vagas lojas)
-- Pode rodar duas vezes.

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
