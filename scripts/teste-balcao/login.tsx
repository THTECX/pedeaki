// Login do cliente (telefone, PIN e WhatsApp) e a função que recebe as mensagens.
// node scripts/teste-balcao/login.build.cjs && node scripts/teste-balcao/login.cjs
import { JSDOM } from 'jsdom';
const dom = new JSDOM('<div id="a"></div>', { url: 'https://pedeaki.tecx.pro/perfil' });
const g = globalThis as any;
g.window = dom.window; g.document = dom.window.document; g.localStorage = dom.window.localStorage; g.Event = dom.window.Event;
Object.defineProperty(g, 'navigator', { value: dom.window.navigator, configurable: true });
let ok = 0, falhas = 0;
const conferir = (n: string, c: any, e?: any) => { if (c) ok++; else { falhas++; console.log('FALHOU:', n, e ?? ''); } };
const dormir = (ms: number) => new Promise(r => setTimeout(r, ms));
(async () => {
    const React = (await import('react')).default;
    const { createRoot } = await import('react-dom/client');
    const { LoginDoCliente } = await import('../../src/components/LoginDoCliente');
    const { fetchComSessao, guardarSessaoCliente } = await import('../../src/utils/sessaoCliente');

    g.banco = { chamadas: [], respostas: { confirmacao_pedir: { ok: true, codigo: 'PA-123456', numero: '5532999998888' }, confirmacao_situacao: { estado: 'aguardando' } } };
    const a = document.getElementById('a')!;
    let entrou = false;
    createRoot(a).render(React.createElement(LoginDoCliente, { telefone: '3291110000', temConta: false, suporte: '5532999998888', onEntrou: () => { entrou = true; }, onVoltar: () => {} }));
    await dormir(100);
    const digitar = async (rotulo: string, v: string) => {
        const el = a.querySelector(`[aria-label="${rotulo}"]`) as HTMLInputElement;
        Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value')!.set!.call(el, v);
        el.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
        await dormir(30);
    };
    const enviar = async () => { (a.querySelector('button[type="submit"]') as HTMLButtonElement).click(); await dormir(100); };
    conferir('quem nao tem conta cria o PIN', a.textContent!.includes('Crie seu PIN'), a.textContent);
    await digitar('PIN', '5826'); await digitar('Repita o PIN', '5826');
    await enviar();
    const link = Array.from(a.querySelectorAll('a')).find(x => x.textContent === 'Confirmar no WhatsApp')!;
    conferir('abre o WhatsApp com o codigo', link && link.getAttribute('href')!.startsWith('https://wa.me/5532999998888?text=') && decodeURIComponent(link.getAttribute('href')!).includes('PA-123456'), a.textContent);
    g.banco.respostas.confirmacao_situacao = { estado: 'confirmado', token: 'f'.repeat(64) };
    await dormir(3300);
    conferir('entra sozinho quando a mensagem chega', entrou && localStorage.getItem('pedeaki_cliente_sessao') === 'f'.repeat(64));

    const vistos: any[] = [];
    g.fetch = async (u: any, o: any) => { vistos.push(new Headers(o?.headers).get('x-pedeaki-sessao')); return new Response('{}'); };
    await fetchComSessao('https://x.supabase.co/rest/v1/rpc/pontos_saldo', { headers: { apikey: 'k' } });
    await fetchComSessao('https://x.supabase.co/rest/v1/rpc/criar_pedido_publico', {});
    await fetchComSessao('https://x.supabase.co/rest/v1/rpc/pontos_saldo_outra', {});
    conferir('sessao so nas consultas travadas', vistos[0] === 'f'.repeat(64) && vistos[1] === null && vistos[2] === null, vistos);
    guardarSessaoCliente('');

    const { tratar } = await import('../../api/whatsapp.js' as any);
    const chamadas: any[] = [];
    const buscar = async (u: string, o: any) => { chamadas.push(JSON.parse(o.body)); return { ok: true, status: 200, json: async () => ({ ok: true, confirmado: true }) }; };
    const env = { SUPABASE_URL: 'https://x', SUPABASE_ANON_KEY: 'k' };
    const manda = (corpo: any, segredo = 's') => tratar({ segredo, corpo, env, buscar });
    await manda({ message: { chatid: '999@lid', sender_pn: '553291110000@s.whatsapp.net', text: 'Código PA-123456' } });
    conferir('le o formato do BTZap', chamadas[0]?.p_remetente === '553291110000' && chamadas[0].p_texto.includes('PA-123456') && chamadas[0].p_segredo === 's', JSON.stringify(chamadas));
    await manda({ data: { key: { remoteJid: '553291110000@s.whatsapp.net' }, message: { conversation: 'oi' } } });
    conferir('le o formato antigo', chamadas[1]?.p_texto === 'oi', JSON.stringify(chamadas[1]));
    await manda({ message: { chatid: '553291110000@s.whatsapp.net', text: 'x', fromMe: true } });
    await manda({ message: { chatid: '1203@g.us', text: 'PA-123456', isGroup: true } });
    await manda({ message: { chatid: '999@lid', text: 'PA-123456' } });
    conferir('ignora minhas, de grupo e sem telefone', chamadas.length === 2, chamadas.length);
    conferir('sem segredo nao passa', (await manda({}, '')).status === 401);
    console.log(`login: ${ok} OK, ${falhas} falha(s)`);
    process.exit(falhas ? 1 : 0);
})();
