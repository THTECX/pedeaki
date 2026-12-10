// Telas do QR: cliente, quem recebe e central do motoboy.  node scripts/teste-balcao/qr-telas.build.cjs && node scripts/teste-balcao/qr-telas.cjs
import { JSDOM } from 'jsdom';
const dom = new JSDOM('<div id="a"></div><div id="b"></div><div id="c"></div>', { url: 'https://pedeaki.tecx.pro/loja' });
const g = globalThis as any;
g.window = dom.window; g.document = dom.window.document; g.localStorage = dom.window.localStorage; g.HTMLElement = dom.window.HTMLElement;
Object.defineProperty(g, 'navigator', { value: dom.window.navigator, configurable: true });
dom.window.HTMLCanvasElement.prototype.getContext = () => null;
let ok = 0, falhas = 0;
const conferir = (n: string, c: any, e?: any) => { if (c) ok++; else { falhas++; console.log('FALHOU:', n, e ?? ''); } };
const dormir = (ms: number) => new Promise(r => setTimeout(r, ms));
(async () => {
    const React = (await import('react')).default;
    const { createRoot } = await import('react-dom/client');
    const { MemoryRouter, Routes, Route } = await import('react-router-dom');
    const { CodigoEntregaPill } = await import('../../src/components/CodigoEntregaPill');
    const ReceberPage = (await import('../../src/pages/ReceberPage')).default;
    const MotoboyPage = (await import('../../src/pages/MotoboyPage')).default;
    const token = 'a'.repeat(24);
    g.banco = { chamadas: [], respostas: {
        pedido_entrega: { tem_entrega: true, status: 'retirada', codigo: '4821', qr: true, motoboy: 'Marcos' },
        cliente_qr_entrega: { ok: true, token }, cliente_link_recebedor: { ok: true, link: token },
        receber_ver: { ok: true, status: 'retirada', loja: 'Pizzaria', motoboy: 'Marcos', nome: 'Maria', codigo: '4821' },
        motoboy_painel: { ok: true, nome: 'Marcos', online: true, ganhos_hoje: 0, a_receber: 0, disponiveis: [], efetivadas: [], previas: [], minhas: [
            { id: '1', status: 'aceita', pronta: true, frete: 7, loja: 'Pizzaria' }, { id: '2', status: 'retirada', frete: 7, loja: 'Lanche', cliente: 'Ana', endereco: 'Rua A' }] },
        motoboy_extras: { ok: true, recebedores: { '2': 'Maria' } },
    } };
    const el = (id: string) => document.getElementById(id)!;
    const clicar = (raiz: string, texto: string) => [...el(raiz).querySelectorAll('button')].find(b => b.textContent === texto)!.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
    localStorage.setItem('pedeaki_pedido_ativo', JSON.stringify({ orderId: 'p1', phone: '32991112222', storeId: 'loja' }));
    createRoot(el('a')).render(React.createElement(CodigoEntregaPill, { storeId: 'loja' }));
    await dormir(300);
    clicar('a', 'Mostrar QR para o motoboy'); await dormir(500);
    conferir('cliente ve o QR', !!el('a').querySelector('img[alt="QR Code"]'), el('a').textContent);
    clicar('a', 'Outra pessoa vai receber?'); await dormir(100);
    clicar('a', 'Gerar o link'); await dormir(300);
    const zap = el('a').querySelector('a');
    conferir('link do WhatsApp leva a /receber', decodeURIComponent(zap?.getAttribute('href') || '').includes(`/receber/${token}`), zap?.outerHTML);
    createRoot(el('b')).render(React.createElement(MemoryRouter, { initialEntries: [`/receber/${token}`] },
        React.createElement(Routes, null, React.createElement(Route, { path: '/receber/:token', element: React.createElement(ReceberPage) }))));
    await dormir(300);
    conferir('quem recebe ve codigo e nome', el('b').textContent!.includes('4821') && el('b').textContent!.includes('Maria, tem um pedido'), el('b').textContent);
    localStorage.setItem('pedeaki_motoboy_token', 'tk1');
    const { lerTokenMotoboy, guardarTokenMotoboy } = await import('../../src/utils/motoboySessao');
    guardarTokenMotoboy('tk1');
    conferir('sessao do motoboy', lerTokenMotoboy() === 'tk1');
    createRoot(el('c')).render(React.createElement(MemoryRouter, null, React.createElement(MotoboyPage)));
    await dormir(500);
    const c = el('c').textContent!;
    conferir('motoboy: botoes de leitura', c.includes('Ler o QR do cupom') && c.includes('Ler o QR de quem recebe'), c);
    conferir('motoboy: ja pago e quem recebe', c.includes('Já pago pelo aplicativo') && c.includes('Outra pessoa vai receber: Maria'), c);
    console.log(`qr-telas: ${ok} OK, ${falhas} falha(s)`);
    process.exit(falhas ? 1 : 0);
})();
