-- SQL 36: o aviso de coleta se repete a cada minuto ate alguem aceitar, e o botao "Testar aviso" do motoboy.
-- Pode rodar mais de uma vez. Precisa do SQL 18.

-- 1. Lembrete: antes comecava depois de 3 minutos e parava no 5o. Agora e um por minuto enquanto ninguem aceitar
--    (so toca para quem esta online). Depois de 60 minutos para, para nao tocar a noite toda por um pedido esquecido.
create or replace function public.push_lembretes_entrega()
returns void language plpgsql security definer set search_path = public as $$
declare r record; v_seg text;
begin
  select valor into v_seg from public.plataforma_segredos where nome = 'push';
  if v_seg is null then return; end if;
  for r in
    select id from public.entregas_app
     where status = 'disponivel' and motoboy_id is null
       and disponivel_em < now() - interval '50 seconds' and disponivel_em > now() - interval '60 minutes'
  loop
    update public.entregas_app set push_avisos = push_avisos + 1 where id = r.id;
    perform net.http_post(
      url := 'https://pedeaki.tecx.pro/api/push-motoboy',
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-segredo', v_seg),
      body := jsonb_build_object('entrega_id', r.id, 'lembrete', true),
      timeout_milliseconds := 5000);
  end loop;
exception when others then
  null;
end $$;
revoke all on function public.push_lembretes_entrega() from public, anon, authenticated;

-- 2. Testar aviso: devolve so os aparelhos do proprio motoboy, e so para o servidor (segredo) com o token dele
create or replace function public.push_teste_motoboy(p_token text, p_segredo text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_seg text; v_m uuid;
begin
  select valor into v_seg from public.plataforma_segredos where nome = 'push';
  if v_seg is null or p_segredo is distinct from v_seg then raise exception 'negado'; end if;
  v_m := public._motoboy_valido(p_token);
  if v_m is null then return jsonb_build_object('enviar', false); end if;
  return jsonb_build_object('enviar', true, 'subs', (
    select coalesce(jsonb_agg(jsonb_build_object('endpoint', p.endpoint, 'p256dh', p.p256dh, 'auth', p.auth)), '[]'::jsonb)
      from public.motoboy_push p where p.motoboy_id = v_m));
end $$;
revoke all on function public.push_teste_motoboy(text, text) from public;
grant execute on function public.push_teste_motoboy(text, text) to anon, authenticated;

-- conferencia: tem que dar 2
select count(*) as funcoes from pg_proc where proname in ('push_lembretes_entrega', 'push_teste_motoboy');
