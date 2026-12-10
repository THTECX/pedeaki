-- SQL 37: login do cliente (telefone e PIN) com confirmacao por WhatsApp, e a configuracao do numero do Pede Aki.
-- Substitui o SQL 35 (rodando ou nao o 35, este basta). Pode rodar mais de uma vez.
-- Nada muda para o cliente enquanto o numero nao estiver salvo, ligado e tiver recebido uma primeira mensagem.

create extension if not exists pgcrypto with schema extensions;

-- 0. limpa o que o SQL 35 criou e ficou sem uso
drop function if exists public.guardar_chave_do_pedido(text, text);
drop function if exists public.pin_situacao(text, text);
drop function if exists public.criar_pin(text, text, text);
drop function if exists public.trocar_pin(text, text, text);
drop function if exists public._pin_tem_prova(text, text);
drop table if exists public.pedidos_chave;

-- 1. Tabelas (todas fechadas: so as funcoes mexem)
create table if not exists public.plataforma_whatsapp (
  id int primary key default 1 check (id = 1),
  numero text,
  token text,
  segredo text not null,
  ativo boolean not null default false,
  recebida_em timestamptz,
  pedido_webhook bigint
);
insert into public.plataforma_whatsapp (id, segredo) values (1, encode(extensions.gen_random_bytes(24), 'hex')) on conflict (id) do nothing;

create table if not exists public.clientes_pin (
  telefone text primary key,
  pin_hash text not null,
  tentativas int not null default 0,
  bloqueios int not null default 0,
  bloqueado_ate timestamptz,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create table if not exists public.clientes_confirmacao (
  id bigserial primary key,
  codigo text not null,
  telefone text not null,
  pin_hash text not null,
  chave_hash text not null,
  criado_em timestamptz not null default now(),
  expira_em timestamptz not null default now() + interval '10 minutes',
  confirmado_em timestamptz,
  usado_em timestamptz
);
create table if not exists public.clientes_sessao (
  token_hash text primary key,
  telefone text not null,
  criado_em timestamptz not null default now(),
  expira_em timestamptz not null default now() + interval '180 days'
);
alter table public.plataforma_whatsapp enable row level security;
alter table public.clientes_pin enable row level security;
alter table public.clientes_confirmacao enable row level security;
alter table public.clientes_sessao enable row level security;
revoke all on public.plataforma_whatsapp, public.clientes_pin, public.clientes_confirmacao, public.clientes_sessao from anon, authenticated;

-- 2. Internas
create or replace function public._hash(p text) returns text language sql immutable as $$
  select encode(sha256(convert_to(coalesce(p, ''), 'UTF8')), 'hex') $$;

create or replace function public._whatsapp_pronto() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select ativo and coalesce(numero, '') <> '' and recebida_em is not null from public.plataforma_whatsapp where id = 1), false) $$;

create or replace function public._pin_aceitavel(p_pin text) returns boolean language sql immutable as $$
  select coalesce(p_pin, '') ~ '^[0-9]{4}$' and p_pin !~ '^(\d)\1{3}$' and p_pin not in ('1234', '4321', '0123') $$;

-- 5 erros travam 15 minutos; da terceira trava em diante, 24 horas. Sem raise: um erro desfaria a contagem.
create or replace function public._conferir_pin(p_fone text, p_pin text)
returns text language plpgsql security definer set search_path = public as $$
declare v public.clientes_pin%rowtype;
begin
  select * into v from public.clientes_pin where telefone = p_fone for update;
  if not found then return 'sem_pin'; end if;
  if v.bloqueado_ate is not null and v.bloqueado_ate > now() then return 'bloqueado'; end if;
  if extensions.crypt(coalesce(p_pin, ''), v.pin_hash) = v.pin_hash then
    update public.clientes_pin set tentativas = 0, bloqueios = 0, bloqueado_ate = null where telefone = p_fone;
    return 'ok';
  end if;
  if v.tentativas + 1 >= 5 then
    update public.clientes_pin set tentativas = 0, bloqueios = v.bloqueios + 1,
      bloqueado_ate = now() + case when v.bloqueios >= 2 then interval '24 hours' else interval '15 minutes' end
     where telefone = p_fone;
    return 'bloqueado';
  end if;
  update public.clientes_pin set tentativas = v.tentativas + 1 where telefone = p_fone;
  return 'errado';
end $$;

create or replace function public._nova_sessao(p_fone text)
returns text language plpgsql security definer set search_path = public as $$
declare v_token text := encode(extensions.gen_random_bytes(32), 'hex');
begin
  delete from public.clientes_sessao where expira_em < now();
  insert into public.clientes_sessao (token_hash, telefone) values (public._hash(v_token), p_fone);
  return v_token;
end $$;

-- o telefone da sessao que veio no cabecalho x-pedeaki-sessao
create or replace function public._sessao_fone()
returns text language plpgsql stable security definer set search_path = public as $$
declare v_token text;
begin
  v_token := nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-pedeaki-sessao';
  if v_token is null then return null; end if;
  return (select telefone from public.clientes_sessao where token_hash = public._hash(v_token) and expira_em > now());
end $$;

-- Quem pode ler os dados de um telefone: com o login desligado, como antes; ligado, so o proprio cliente logado,
-- o dono da loja ou o administrador. Loja de mensalidade (PDV) nao muda.
create or replace function public._cliente_liberado(p_store uuid, p_fone text)
returns boolean language plpgsql stable security definer set search_path = public as $$
begin
  if not public._whatsapp_pronto() then return true; end if;
  if coalesce(public.is_platform_admin(), false) then return true; end if;
  if p_store is not null then
    if coalesce((select modelo from public.stores where id = p_store), '') <> 'comissao' then return true; end if;
    if coalesce(public.owns_store(p_store), false) then return true; end if;
  end if;
  return coalesce(public._sessao_fone() = p_fone, false);
end $$;

revoke all on function public._hash(text), public._whatsapp_pronto(), public._pin_aceitavel(text), public._conferir_pin(text, text),
  public._nova_sessao(text), public._sessao_fone(), public._cliente_liberado(uuid, text) from public, anon, authenticated;

-- 3. Telas do cliente
create or replace function public.pede_aki_contato()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('suporte', (select numero from public.plataforma_whatsapp where id = 1), 'cadastro_ligado', public._whatsapp_pronto()) $$;

create or replace function public.login_situacao(p_phone text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_fone text := public.fone_canonico(p_phone);
begin
  return jsonb_build_object('pronto', public._whatsapp_pronto(),
    'tem_conta', exists (select 1 from public.clientes_pin where telefone = v_fone),
    'logado', coalesce(public._sessao_fone() = v_fone, false));
end $$;

create or replace function public.login_entrar(p_phone text, p_pin text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_fone text := public.fone_canonico(p_phone); v_res text;
begin
  v_res := public._conferir_pin(v_fone, p_pin);
  if v_res <> 'ok' then return jsonb_build_object('ok', false, 'motivo', v_res); end if;
  return jsonb_build_object('ok', true, 'token', public._nova_sessao(v_fone));
end $$;

create or replace function public.login_sair(p_token text)
returns void language sql security definer set search_path = public as $$
  delete from public.clientes_sessao where token_hash = public._hash(p_token) $$;

-- primeiro cadastro e "esqueci o PIN": escolhe o PIN e recebe o codigo que o cliente vai MANDAR pelo WhatsApp
create or replace function public.confirmacao_pedir(p_phone text, p_pin text, p_chave text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_fone text := public.fone_canonico(p_phone); v_cod text;
begin
  if not public._whatsapp_pronto() then return jsonb_build_object('ok', false, 'motivo', 'desligado'); end if;
  if length(coalesce(v_fone, '')) <> 10 then return jsonb_build_object('ok', false, 'motivo', 'telefone'); end if;
  if not public._pin_aceitavel(p_pin) or coalesce(length(p_chave), 0) < 32 then return jsonb_build_object('ok', false, 'motivo', 'fraco'); end if;
  delete from public.clientes_confirmacao where criado_em < now() - interval '1 day';
  if (select count(*) from public.clientes_confirmacao where telefone = v_fone and criado_em > now() - interval '1 hour') >= 5
     or (select count(*) from public.clientes_confirmacao where criado_em > now() - interval '1 hour') >= 300 then
    return jsonb_build_object('ok', false, 'motivo', 'muitas');
  end if;
  loop
    v_cod := 'PA-' || lpad(floor(random() * 1000000)::int::text, 6, '0');
    exit when not exists (select 1 from public.clientes_confirmacao where codigo = v_cod and expira_em > now());
  end loop;
  insert into public.clientes_confirmacao (codigo, telefone, pin_hash, chave_hash)
  values (v_cod, v_fone, extensions.crypt(p_pin, extensions.gen_salt('bf', 8)), public._hash(p_chave));
  return jsonb_build_object('ok', true, 'codigo', v_cod, 'numero', (select numero from public.plataforma_whatsapp where id = 1));
end $$;

-- a tela pergunta se a mensagem chegou; so o aparelho que pediu (chave) recebe a sessao, e uma vez so
create or replace function public.confirmacao_situacao(p_codigo text, p_chave text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare c public.clientes_confirmacao%rowtype;
begin
  select * into c from public.clientes_confirmacao where codigo = p_codigo and chave_hash = public._hash(p_chave)
   order by criado_em desc limit 1 for update;
  if not found then return jsonb_build_object('estado', 'expirado'); end if;
  if c.confirmado_em is null then
    return jsonb_build_object('estado', case when c.expira_em > now() then 'aguardando' else 'expirado' end);
  end if;
  if c.usado_em is not null or c.confirmado_em < now() - interval '15 minutes' then return jsonb_build_object('estado', 'expirado'); end if;
  update public.clientes_confirmacao set usado_em = now() where id = c.id;
  return jsonb_build_object('estado', 'confirmado', 'token', public._nova_sessao(c.telefone));
end $$;

-- 4. Mensagem que chega no numero do Pede Aki (chamada pelo servidor, com o segredo do endereco de retorno)
create or replace function public.whatsapp_receber(p_segredo text, p_remetente text, p_texto text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_num text; v_fone text := public.fone_canonico(p_remetente); c public.clientes_confirmacao%rowtype;
begin
  if p_segredo is null or p_segredo is distinct from (select segredo from public.plataforma_whatsapp where id = 1) then raise exception 'negado'; end if;
  update public.plataforma_whatsapp set recebida_em = now() where id = 1;
  v_num := substring(upper(coalesce(p_texto, '')) from 'PA[- ]?([0-9]{6})');
  if v_num is null then return jsonb_build_object('ok', true, 'confirmado', false); end if;
  -- o codigo so vale se veio DO telefone que esta sendo cadastrado
  select * into c from public.clientes_confirmacao
   where codigo = 'PA-' || v_num and telefone = v_fone and expira_em > now() and confirmado_em is null
   order by criado_em desc limit 1 for update;
  if not found then return jsonb_build_object('ok', true, 'confirmado', false); end if;
  insert into public.clientes_pin (telefone, pin_hash) values (c.telefone, c.pin_hash)
  on conflict (telefone) do update set pin_hash = excluded.pin_hash, tentativas = 0, bloqueios = 0, bloqueado_ate = null, atualizado_em = now();
  delete from public.clientes_sessao where telefone = c.telefone;
  update public.clientes_confirmacao set confirmado_em = now() where id = c.id;
  return jsonb_build_object('ok', true, 'confirmado', true);
end $$;

revoke all on function public.pede_aki_contato(), public.login_situacao(text), public.login_entrar(text, text), public.login_sair(text),
  public.confirmacao_pedir(text, text, text), public.confirmacao_situacao(text, text), public.whatsapp_receber(text, text, text) from public;
grant execute on function public.pede_aki_contato(), public.login_situacao(text), public.login_entrar(text, text), public.login_sair(text),
  public.confirmacao_pedir(text, text, text), public.confirmacao_situacao(text, text), public.whatsapp_receber(text, text, text) to anon, authenticated;

-- 5. Super Admin: numero e instancia
create or replace function public.whatsapp_config_ler()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v public.plataforma_whatsapp%rowtype; v_status int;
begin
  if not coalesce(public.is_platform_admin(), false) then raise exception 'somente o administrador'; end if;
  select * into v from public.plataforma_whatsapp where id = 1;
  begin
    select status_code into v_status from net._http_response where id = v.pedido_webhook;
  exception when others then v_status := null;
  end;
  return jsonb_build_object('numero', v.numero, 'tem_token', coalesce(v.token, '') <> '', 'ativo', v.ativo,
    'recebida_em', v.recebida_em, 'pronto', public._whatsapp_pronto(), 'resposta_btzap', v_status);
end $$;

-- p_url e o endereco deste proprio sistema (vem da tela: nada de dominio escrito no banco). Token vazio mantem o atual.
create or replace function public.whatsapp_config_salvar(p_numero text, p_token text, p_ativo boolean, p_url text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v public.plataforma_whatsapp%rowtype; v_num text := regexp_replace(coalesce(p_numero, ''), '\D', '', 'g');
  v_tok text := btrim(coalesce(p_token, '')); v_ped bigint;
begin
  if not coalesce(public.is_platform_admin(), false) then raise exception 'somente o administrador'; end if;
  if length(v_num) in (10, 11) then v_num := '55' || v_num; end if;
  if v_num <> '' and length(v_num) not in (12, 13) then raise exception 'Numero invalido: use DDD e numero.'; end if;
  if p_url is null or p_url !~ '^https://[^ ?#]+/api/whatsapp$' then raise exception 'Abra o painel pelo endereco oficial (https) para salvar.'; end if;
  select * into v from public.plataforma_whatsapp where id = 1 for update;
  -- numero ou instancia novos: so volta a valer depois que chegar uma mensagem
  if v_num is distinct from coalesce(v.numero, '') or (v_tok <> '' and v_tok is distinct from v.token) then v.recebida_em := null; end if;
  update public.plataforma_whatsapp set numero = nullif(v_num, ''), token = case when v_tok <> '' then v_tok else v.token end,
    ativo = coalesce(p_ativo, false), recebida_em = v.recebida_em where id = 1;
  select * into v from public.plataforma_whatsapp where id = 1;
  if v.ativo and coalesce(v.token, '') <> '' then
    begin
      select net.http_post(
        url := 'https://server.btzap.com.br/webhook',
        headers := jsonb_build_object('Content-Type', 'application/json', 'token', v.token),
        body := jsonb_build_object('enabled', true, 'url', p_url || '?s=' || v.segredo, 'events', jsonb_build_array('messages'),
          'excludeMessages', jsonb_build_array('wasSentByApi')),
        timeout_milliseconds := 8000) into v_ped;
      update public.plataforma_whatsapp set pedido_webhook = v_ped where id = 1;
    exception when others then raise exception 'Nao foi possivel avisar o BTZap: %', sqlerrm;
    end;
  end if;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.apagar_pin_cliente(p_phone text)
returns boolean language plpgsql security definer set search_path = public as $$
declare v_fone text := public.fone_canonico(p_phone); v_achou boolean;
begin
  if not coalesce(public.is_platform_admin(), false) then raise exception 'somente o administrador'; end if;
  delete from public.clientes_pin where telefone = v_fone;
  v_achou := found;
  delete from public.clientes_sessao where telefone = v_fone;
  return v_achou;
end $$;
revoke all on function public.whatsapp_config_ler(), public.whatsapp_config_salvar(text, text, boolean, text), public.apagar_pin_cliente(text) from public, anon;
grant execute on function public.whatsapp_config_ler(), public.whatsapp_config_salvar(text, text, boolean, text), public.apagar_pin_cliente(text) to authenticated;

-- 6. A trava nas consultas por telefone
create or replace function public.cliente_por_telefone(p_store uuid, p_phones text[])
returns jsonb language plpgsql security definer set search_path = public as $$
declare v jsonb;
begin
  if p_store is null or p_phones is null or array_length(p_phones, 1) is null or array_length(p_phones, 1) > 4 then return null; end if;
  if exists (select 1 from unnest(p_phones) x where not public._cliente_liberado(p_store, public.fone_canonico(x))) then return null; end if;
  select to_jsonb(c) into v from public.customers c
   where c.store_id = p_store and c.phone = any(p_phones)
   order by c.created_at desc limit 1;
  return v;
end $$;

create or replace function public.ultimo_pedido_por_telefone(p_store uuid, p_sufixo text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_suf text := regexp_replace(coalesce(p_sufixo, ''), '\D', '', 'g'); v jsonb;
begin
  if p_store is null or length(v_suf) < 8 then return null; end if;
  if not public._cliente_liberado(p_store, public.fone_canonico(v_suf)) then return null; end if;
  select to_jsonb(o) into v from public.orders o
   where o.store_id = p_store and public.fone_canonico(o.phone) = public.fone_canonico(v_suf)
   order by o.timestamp desc limit 1;
  return v;
end $$;

create or replace function public.selos_do_cliente(p_store uuid, p_sufixo text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_suf text := regexp_replace(coalesce(p_sufixo, ''), '\D', '', 'g'); v jsonb;
begin
  if p_store is null or length(v_suf) < 8 then return '[]'::jsonb; end if;
  if not public._cliente_liberado(p_store, public.fone_canonico(v_suf)) then return '[]'::jsonb; end if;
  select coalesce(jsonb_agg(to_jsonb(o) order by o.timestamp asc), '[]'::jsonb) into v
    from public.orders o
   where o.store_id = p_store and public.fone_canonico(o.phone) = public.fone_canonico(v_suf)
     and o.is_loyalty_eligible = true and o.origin in ('WEB', 'APP')
     and o.status <> 'Cancelado' and o.loyalty_redeemed_at is null;
  return v;
end $$;

create or replace function public.pontos_saldo(p_store uuid, p_phone text)
returns numeric language plpgsql security definer set search_path = public as $$
declare v_c text := public.fone_canonico(p_phone); v_n text;
begin
  if not public._cliente_liberado(p_store, v_c) then return 0; end if;
  v_n := left(v_c, 2) || '9' || substr(v_c, 3);
  return coalesce((select sum(points) from public.loyalty_points_ledger where store_id = p_store and phone in (v_c, v_n)), 0);
end $$;

-- codigo de indicacao: a funcao do SQL 34 vira interna e ganha a trava por cima
do $$ begin
  if to_regprocedure('public._meu_codigo_sem_trava(text)') is null then
    alter function public.meu_codigo_indicacao(text) rename to _meu_codigo_sem_trava;
  end if;
end $$;
revoke all on function public._meu_codigo_sem_trava(text) from public, anon, authenticated;
create or replace function public.meu_codigo_indicacao(p_phone text)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not public._cliente_liberado(null, public.fone_canonico(p_phone)) then return jsonb_build_object('ok', false); end if;
  return public._meu_codigo_sem_trava(p_phone);
end $$;
revoke all on function public.meu_codigo_indicacao(text) from public;
grant execute on function public.meu_codigo_indicacao(text) to anon, authenticated;

-- conferencia: tem que dar 4 tabelas com RLS e 12 funcoes
select (select count(*) from pg_tables where schemaname = 'public' and tablename in ('plataforma_whatsapp', 'clientes_pin', 'clientes_confirmacao', 'clientes_sessao') and rowsecurity) as tabelas_com_rls,
       (select count(*) from pg_proc where proname in ('pede_aki_contato', 'login_situacao', 'login_entrar', 'login_sair', 'confirmacao_pedir',
          'confirmacao_situacao', 'whatsapp_receber', 'whatsapp_config_ler', 'whatsapp_config_salvar', 'apagar_pin_cliente', 'meu_codigo_indicacao', '_cliente_liberado')) as funcoes;
