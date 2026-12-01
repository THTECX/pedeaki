-- SQL 27: formato da vitrine da página inicial (01/12/2026), escolhido no Super Admin > Shopping > Página inicial.
--   'faixa' = um quadro largo (como saiu primeiro)
--   'dois'  = dois quadros quadrados lado a lado, trocando um de cada vez
-- Precisa do SQL 26. Pode rodar duas vezes.

alter table public.plataforma_marca add column if not exists inicio_formato text not null default 'faixa';
alter table public.plataforma_marca drop constraint if exists plataforma_marca_inicio_formato_check;
alter table public.plataforma_marca add constraint plataforma_marca_inicio_formato_check check (inicio_formato in ('faixa', 'dois'));

-- conferência: 1 linha, formato faixa (troque no Super Admin)
select inicio_versao, inicio_formato from public.plataforma_marca where id = 1;
