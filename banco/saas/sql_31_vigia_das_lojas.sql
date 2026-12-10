-- SQL 31: Super Admin ve a Impressora Pede Aki de cada loja e manda teste ou limpar fila (10/12/2026).
-- O painel da loja avisa o banco a cada 30 s (funcao vigia_sinal) e recebe de volta os comandos pendentes.
-- O lojista nao le nem escreve nas tabelas: so passa pelas funcoes, que conferem se a loja e dele.
-- Precisa das funcoes owns_store e is_platform_admin (ja existem). Pode rodar duas vezes.

create table if not exists public.vigia_lojas (
  store_id uuid not null,
  pc text not null,
  situacao text not null default 'ligado',
  versao text,
  variante text,
  painel_versao text,
  impressos integer not null default 0,
  impressoras jsonb not null default '[]'::jsonb,
  erros jsonb not null default '[]'::jsonb,
  atualizado_em timestamptz not null default now(),
  primary key (store_id, pc)
);

create table if not exists public.vigia_comandos (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null,
  pc text not null,
  tipo text not null check (tipo in ('teste', 'limpar_fila')),
  impressora text not null default '',
  estado text not null default 'pendente' check (estado in ('pendente', 'enviado', 'feito', 'erro')),
  resultado text,
  criado_em timestamptz not null default now(),
  feito_em timestamptz
);
create index if not exists vigia_comandos_pendentes on public.vigia_comandos (store_id, pc) where estado = 'pendente';

alter table public.vigia_lojas enable row level security;
alter table public.vigia_comandos enable row level security;
revoke all on public.vigia_lojas from anon;
revoke all on public.vigia_comandos from anon;

drop policy if exists vigia_lojas_admin on public.vigia_lojas;
create policy vigia_lojas_admin on public.vigia_lojas for all to authenticated
  using (public.is_platform_admin()) with check (public.is_platform_admin());
drop policy if exists vigia_comandos_admin on public.vigia_comandos;
create policy vigia_comandos_admin on public.vigia_comandos for all to authenticated
  using (public.is_platform_admin()) with check (public.is_platform_admin());

create or replace function public.vigia_sinal(p_store uuid, p_pc text, p_dados jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_pc text := left(btrim(coalesce(p_pc, '')), 60);
  v_comandos jsonb;
begin
  if not (coalesce(public.owns_store(p_store), false) or coalesce(public.is_platform_admin(), false)) then
    raise exception 'sem permissao para esta loja';
  end if;
  if v_pc = '' or length(coalesce(p_dados::text, '')) > 20000 then
    raise exception 'sinal invalido';
  end if;

  insert into vigia_lojas (store_id, pc, situacao, versao, variante, painel_versao, impressos, impressoras, erros, atualizado_em)
  values (
    p_store, v_pc,
    left(coalesce(p_dados->>'situacao', 'ligado'), 20),
    left(p_dados->>'versao', 20),
    left(p_dados->>'variante', 10),
    left(p_dados->>'painel_versao', 20),
    case when p_dados->>'impressos' ~ '^[0-9]{1,8}$' then (p_dados->>'impressos')::integer else 0 end,
    case when jsonb_typeof(p_dados->'impressoras') = 'array' then p_dados->'impressoras' else '[]'::jsonb end,
    case when jsonb_typeof(p_dados->'erros') = 'array' then p_dados->'erros' else '[]'::jsonb end,
    now())
  on conflict (store_id, pc) do update set
    situacao = excluded.situacao,
    versao = coalesce(excluded.versao, vigia_lojas.versao),
    variante = coalesce(excluded.variante, vigia_lojas.variante),
    painel_versao = excluded.painel_versao,
    impressos = excluded.impressos,
    impressoras = case when excluded.situacao = 'ligado' then excluded.impressoras else vigia_lojas.impressoras end,
    erros = case when excluded.situacao = 'ligado' then excluded.erros else vigia_lojas.erros end,
    atualizado_em = now();

  delete from vigia_lojas where store_id = p_store and atualizado_em < now() - interval '30 days';
  delete from vigia_comandos where store_id = p_store and criado_em < now() - interval '7 days';
  update vigia_comandos set estado = 'erro', resultado = 'O painel da loja nao respondeu em 10 minutos', feito_em = now()
   where store_id = p_store and estado = 'pendente' and criado_em <= now() - interval '10 minutes';

  with pegos as (
    update vigia_comandos set estado = 'enviado'
     where store_id = p_store and pc = v_pc and estado = 'pendente' and coalesce(p_dados->>'situacao', 'ligado') = 'ligado'
    returning id, tipo, impressora)
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'tipo', tipo, 'impressora', impressora)), '[]'::jsonb)
    into v_comandos from pegos;
  return v_comandos;
end $$;

create or replace function public.vigia_comando_feito(p_id uuid, p_ok boolean, p_resultado text)
returns void language plpgsql security definer set search_path = public as $$
begin
  update vigia_comandos c set
    estado = case when p_ok then 'feito' else 'erro' end,
    resultado = left(p_resultado, 300),
    feito_em = now()
  where c.id = p_id and c.estado = 'enviado'
    and (coalesce(public.owns_store(c.store_id), false) or coalesce(public.is_platform_admin(), false));
end $$;

revoke all on function public.vigia_sinal(uuid, text, jsonb) from public, anon;
revoke all on function public.vigia_comando_feito(uuid, boolean, text) from public, anon;
grant execute on function public.vigia_sinal(uuid, text, jsonb) to authenticated;
grant execute on function public.vigia_comando_feito(uuid, boolean, text) to authenticated;

-- conferencia: tem que dar 2 tabelas com RLS e 2 funcoes
select (select count(*) from pg_tables where schemaname = 'public' and tablename in ('vigia_lojas', 'vigia_comandos') and rowsecurity) as tabelas_com_rls,
       (select count(*) from pg_proc where proname in ('vigia_sinal', 'vigia_comando_feito')) as funcoes;
