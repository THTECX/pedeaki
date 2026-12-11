// Vitrine da página inicial: troca das fotos e mistura das lojas.
// node scripts/teste-balcao/vitrine-fotos.build.cjs && node scripts/teste-balcao/vitrine-fotos.cjs
import { JSDOM } from 'jsdom';
const dom = new JSDOM('<div id="a"></div><div id="b"></div>', { url: 'https://pedeaki.tecx.pro/' });
const g = globalThis as any;
g.window = dom.window; g.document = dom.window.document; g.localStorage = dom.window.localStorage; g.Event = dom.window.Event; g.performance = performance;
Object.defineProperty(g, 'navigator', { value: dom.window.navigator, configurable: true });
let ok = 0, falhas = 0;
const conferir = (n: string, c: any, e?: any) => { if (c) ok++; else { falhas++; console.log('FALHOU:', n, e ?? ''); } };
const dormir = (ms: number) => new Promise(r => setTimeout(r, ms));
(async () => {
    const React = (await import('react')).default;
    const { createRoot } = await import('react-dom/client');
    const { MemoryRouter } = await import('react-router-dom');
    const { VitrineProdutos } = await import('../../src/components/VitrineProdutos');
    const { sequenciaDaVitrine } = await import('../../src/services/paginaInicial');
    const item = (id: number, loja: string) => ({ id, name: `P${id}`, preco: 10, image: `https://x/${id}.jpg`, store_id: loja, aPartirDe: false });
    const lojas = { a: { id: 'a', name: 'Loja A', slug: 'a' }, b: { id: 'b', name: 'Loja B', slug: 'b' } } as any;
    const montar = (onde: string, itens: any[]) => createRoot(document.getElementById(onde)!).render(
        React.createElement(MemoryRouter, null, React.createElement(VitrineProdutos, { itens, lojas, movimento: true, formato: 'dois' })));

    const mistura = sequenciaDaVitrine([...Array.from({ length: 14 }, (_, i) => item(i, 'a')), item(90, 'b'), item(91, 'b')], 24);
    conferir('todas entram na roda', mistura.length === 16, mistura.length);
    conferir('comeca alternando as lojas', mistura.slice(0, 4).map(p => p.store_id).join('').match(/^(abab|baba)$/), mistura.slice(0, 4).map(p => p.store_id));

    montar('a', [item(1, 'a'), item(2, 'a')]);
    montar('b', [item(1, 'a'), item(2, 'b'), item(3, 'a'), item(4, 'b')]);
    await dormir(200);
    const a = document.getElementById('a')!, b = document.getElementById('b')!;
    const atual = (r: Element) => Array.from(r.querySelectorAll('[data-camada="atual"] img')).map(i => i.getAttribute('alt') || i.getAttribute('src'));
    conferir('com 2 fotos usa um quadro so', atual(a).length === 1 && atual(a)[0] === 'P1', atual(a));
    conferir('com 4 usa dois quadros', atual(b).length === 2, atual(b));
    conferir('primeira foto entra sem efeito', !(a.querySelector('[data-camada="atual"]') as HTMLElement).style.animation);
    await dormir(4300);
    conferir('com 2 fotos continua trocando', atual(a)[0] === 'P2' && a.querySelector('[data-camada="anterior"] img')?.getAttribute('alt') === 'P1', atual(a));
    conferir('troca com efeito', (a.querySelector('[data-camada="atual"]') as HTMLElement).style.animation.includes('vitrine-circulo'), (a.querySelector('[data-camada="atual"]') as HTMLElement).style.animation);
    await dormir(2200);
    conferir('os dois quadros trocaram', atual(b).join() === 'https://x/3.jpg,https://x/4.jpg', atual(b));
    console.log(`vitrine-fotos: ${ok} OK, ${falhas} falha(s)`);
    process.exit(falhas ? 1 : 0);
})();
