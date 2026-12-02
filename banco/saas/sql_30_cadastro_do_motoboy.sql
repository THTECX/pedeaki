-- SQL 30: cadastro do motoboy pelo app, com aprovação do Ikarus no Super Admin (02/12/2026).
--  1. motoboys_app.aprovacao: 'pendente' (cadastrou sozinho, esperando), 'aprovado' (o de sempre), 'recusado'.
--     Quem já existe fica 'aprovado'. Cadastro feito pelo Super Admin continua entrando 'aprovado'.
--     indicado_por: o motoboy que trouxe este (pelo código), para o bônus de indicação mais adiante. origem: 'admin' ou 'app'.
--  2. motoboy_cadastrar(nome, telefone, senha, codigo_de_quem_indicou): a tela de cadastro chama. Entra com ativo = false
--     e 'pendente': não pega pedido nem fica online até o Ikarus aprovar (depois de conferir que está no grupo).
--     Limite de 30 cadastros pendentes por hora no app inteiro, contra robô.
--  3. motoboy_login: quem acerta a senha mas ainda não foi aprovado recebe a mensagem certa (em análise, recusado ou desativado).
-- Precisa dos SQL 18 e 29. Pode rodar duas vezes.

alter table public.motoboys_app add column if not exists aprovacao text not null default 'aprovado';
alter table public.motoboys_app drop constraint if exists motoboys_app_aprovacao_check;
alter table public.motoboys_app add constraint motoboys_app_aprovacao_check check (aprovacao in ('pendente', 'aprovado', 'recusado'));
alter table public.motoboys_app add column if not exists indicado_por uuid references public.motoboys_app(id);
alter table public.motoboys_app add column if not exists origem text not null default 'admin';
alter table public.motoboys_app drop constraint if exists motoboys_app_origem_check;
alter table public.motoboys_app add constraint motoboys_app_origem_check check (origem in ('admin', 'app'));

create or replace function public.motoboy_cadastrar(p_nome text, p_telefone text, p_senha text, p_codigo text default null)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare v_nome text := btrim(coalesce(p_nome, '')); v_fone text := public.fone_canonico(p_telefone); v_ind uuid;
begin
  if char_length(v_nome) < 2 or char_length(v_nome) > 60 then return jsonb_build_object('ok', false, 'erro', 'Escreva o seu nome.'); end if;
  if length(regexp_replace(coalesce(p_telefone, ''), '\D', '', 'g')) < 10 then return jsonb_build_object('ok', false, 'erro', 'Escreva o telefone com DDD.'); end if;
  if char_length(coalesce(p_senha, '')) < 6 or char_length(p_senha) > 72 then return jsonb_build_object('ok', false, 'erro', 'A senha precisa ter pelo menos 6 caracteres.'); end if;
  if (select count(*) from public.motoboys_app where aprovacao = 'pendente' and origem = 'app' and criado_em > now() - interval '1 hour') >= 30 then
    return jsonb_build_object('ok', false, 'erro', 'Muitos cadastros agora. Tente de novo mais tarde.');
  end if;
  if coalesce(btrim(p_codigo), '') <> '' then
    select id into v_ind from public.motoboys_app where codigo = upper(btrim(p_codigo)) and ativo;
    if v_ind is null then return jsonb_build_object('ok', false, 'erro', 'Não achei esse código de indicação. Confira com quem te indicou, ou deixe em branco.'); end if;
  end if;
  begin
    insert into public.motoboys_app (nome, telefone, senha, ativo, aprovacao, origem, indicado_por)
    values (v_nome, v_fone, p_senha, false, 'pendente', 'app', v_ind);
  exception when unique_violation then
    return jsonb_build_object('ok', false, 'erro', 'Este telefone já tem cadastro. Entre pelo Perfil, em Sou motoboy.');
  end;
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.motoboy_cadastrar(text, text, text, text) from public;
grant execute on function public.motoboy_cadastrar(text, text, text, text) to anon, authenticated;

create or replace function public.motoboy_login(p_telefone text, p_senha text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare m public.motoboys_app; v_tok text;
begin
  select * into m from public.motoboys_app where telefone = public.fone_canonico(p_telefone);
  if not found then return jsonb_build_object('ok', false, 'erro', 'Telefone ou senha incorretos.'); end if;
  if m.bloqueado_ate is not null and m.bloqueado_ate > now() then
    return jsonb_build_object('ok', false, 'erro', 'Muitas tentativas. Tente de novo em alguns minutos.');
  end if;
  if m.senha = crypt(coalesce(p_senha, ''), m.senha) then
    -- senha certa, mas ainda sem permissão: diz o motivo (só quem sabe a senha vê)
    if m.aprovacao = 'pendente' then return jsonb_build_object('ok', false, 'erro', 'Seu cadastro está em análise. Assim que o Pede Aki aprovar você consegue entrar.'); end if;
    if m.aprovacao = 'recusado' then return jsonb_build_object('ok', false, 'erro', 'Seu cadastro não foi aprovado. Fale com o Pede Aki.'); end if;
    if not m.ativo then return jsonb_build_object('ok', false, 'erro', 'Sua conta está desativada. Fale com o Pede Aki.'); end if;
    v_tok := encode(gen_random_bytes(24), 'hex');
    update public.motoboys_app set session_token = v_tok, falhas = 0, bloqueado_ate = null where id = m.id;
    return jsonb_build_object('ok', true, 'token', v_tok, 'nome', m.nome);
  end if;
  update public.motoboys_app
     set falhas = case when falhas + 1 >= 5 then 0 else falhas + 1 end,
         bloqueado_ate = case when falhas + 1 >= 5 then now() + interval '15 minutes' else bloqueado_ate end
   where id = m.id;
  return jsonb_build_object('ok', false, 'erro', 'Telefone ou senha incorretos.');
end $$;
revoke all on function public.motoboy_login(text, text) from public;
grant execute on function public.motoboy_login(text, text) to anon, authenticated;

-- conferência: motoboys por situação (todos os de antes devem estar 'aprovado')
select aprovacao, count(*) as motoboys from public.motoboys_app group by aprovacao order by aprovacao;
