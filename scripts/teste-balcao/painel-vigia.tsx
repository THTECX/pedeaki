// Monta o AdminPage de verdade (banco simulado) num "Chrome" sem o exe, com um vigia simulado: pedido que chega
// pelo navegador imprime sozinho, falha aparece na tela, Configurações mostra o cartão da impressora.
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><head><link rel="manifest" href="/manifest.webmanifest"></head><body><div id="raiz"></div></body></html>', { url: 'https://pedeaki.tecx.pro/loja/admin', pretendToBeVisual: true });
const g = globalThis as any;
const w = dom.window as any;
for (const k of ['window', 'document', 'localStorage', 'sessionStorage', 'HTMLElement', 'HTMLInputElement', 'HTMLSelectElement', 'HTMLTextAreaElement', 'Node', 'Element', 'Event', 'KeyboardEvent', 'MouseEvent', 'CustomEvent', 'MutationObserver', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame'])
    g[k] = k === 'window' ? w : (typeof w[k] === 'function' && /^(get|request|cancel)/.test(k) ? w[k].bind(w) : w[k]);
Object.defineProperty(g, 'navigator', { value: { userAgent: 'Mozilla/5.0 (Windows NT 10.0) Chrome/140' }, configurable: true });
Object.defineProperty(w.navigator, 'userAgent', { value: 'Mozilla/5.0 (Windows NT 10.0) Chrome/140', configurable: true });
w.matchMedia = () => ({ matches: false, addEventListener() { }, removeEventListener() { }, addListener() { }, removeListener() { } });
g.matchMedia = w.matchMedia;
w.ResizeObserver = g.ResizeObserver = class { observe() { } unobserve() { } disconnect() { } };
w.HTMLElement.prototype.scrollIntoView = () => { };
w.HTMLMediaElement.prototype.play = () => Promise.resolve();
g.Audio = w.Audio; g.alert = w.alert = () => { }; g.confirm = w.confirm = () => true;
g.URL.createObjectURL = () => 'blob:x'; g.URL.revokeObjectURL = () => { };
g.__APP_VERSION__ = '9.9.9';
g.IS_REACT_ACT_ENVIRONMENT = false;

let impressoes: any[] = [];
let quebrada = false;
const comandos: any[] = [];
const resposta = (corpo: any, status = 200) => new Response(JSON.stringify(corpo), { status });
g.fetch = w.fetch = async (url: any, o?: any) => {
    const u = String(url);
    if (u.startsWith('http://127.0.0.1:5055')) {
        const rota = u.slice('http://127.0.0.1:5055'.length);
        if (rota === '/health') return resposta({ status: 'online', agent: 'impressora-pedeaki', version: '1.0.0', variante: 'win10' });
        if (rota === '/printers') return resposta([{ Name: 'Balcao', IsDefault: true }]);
        if (rota === '/status') return resposta({ version: '1.0.0', variante: 'win10', pc: 'PC-LOJA', loja_id: '', loja_nome: '', confirmar: true, espera: 20, impressos: 0, erros: [], impressoras: [{ Name: 'Balcao', IsDefault: true }] });
        if (rota === '/vincular') return resposta({ status: 'success' });
        if (rota === '/comando') { comandos.push(JSON.parse(o.body)); return resposta({ status: 'success', impressora: 'Balcao' }); }
        if (rota === '/print') {
            if (quebrada) return resposta({ message: 'impressora sem papel' }, 500);
            impressoes.push(JSON.parse(o.body));
            return resposta({ status: 'success' });
        }
    }
    if (u.startsWith('/agente-impressora/versao.json')) return resposta({ versao: '1.0.0', win10: {} });
    throw new Error('sem rede: ' + u);
};

let ok = 0, falhas = 0;
const conferir = (nome: string, cond: any, extra?: any) => { if (cond) ok++; else { falhas++; log('FALHOU:', nome, extra ?? ''); } };
const dormir = (ms: number) => new Promise(r => setTimeout(r, ms));
const log = console.log;
const errosReact: string[] = [];
console.log = () => { }; console.warn = () => { }; console.error = (...a: any[]) => { errosReact.push(a.map(x => x?.stack || String(x)).join(' ').slice(0, 400)); };
const texto = () => document.body.textContent || '';
const esperar = async (cond: () => any, ms = 8000) => { const fim = Date.now() + ms; while (Date.now() < fim) { if (cond()) return true; await dormir(100); } return false; };

(async () => {
    const React = (await import('react')).default;
    const { createRoot } = await import('react-dom/client');
    const { MemoryRouter } = await import('react-router-dom');
    const banco = await import('./stub-painel') as any;
    const AdminPage = (await import('../../src/pages/AdminPage')).default;
    const { aplicarManifestoPeloEndereco } = await import('../../src/utils/adminManifest');
    aplicarManifestoPeloEndereco();

    createRoot(document.getElementById('raiz')!).render(React.createElement(MemoryRouter, null, React.createElement(AdminPage)));

    conferir('painel abre', await esperar(() => texto().includes('ADMIN')), errosReact[0]);
    conferir('titulo com loja e versao', document.title === 'Pede Aki · Loja Teste · v9.9.9', document.title);
    conferir('pedido pendente imprime sozinho no navegador', await esperar(() => impressoes.length >= 1), errosReact.slice(0, 3));
    await dormir(600);
    conferir('imprime uma vez so', impressoes.length === 1, impressoes.length);
    conferir('marca o pedido como impresso', banco.marcados.includes('ped-1'), banco.marcados);
    conferir('cupom com o nome do cliente', (impressoes[0]?.content || '').includes('MARIA TESTE'));
    conferir('pedido de 2 dias atras nao e despejado na impressora', !impressoes.some(i => i.content.includes('VELHO')));

    quebrada = true; impressoes = [];
    banco.pedidos.push(banco.novoPedido('ped-2', 'JOAO FALHA'));
    window.dispatchEvent(new CustomEvent('pedeaki-conferir-vigia'));
    banco.chegou('ped-2');
    conferir('falha da impressao automatica aparece na tela', await esperar(() => texto().includes('NÃO IMPRIMIU') && texto().includes('sem papel'), 12000), texto().slice(0, 200));
    conferir('pedido com falha nao e marcado como impresso', !banco.marcados.includes('ped-2'), banco.marcados);

    const botao = [...document.querySelectorAll('button')].find(b => b.textContent === 'Ver impressora');
    botao?.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
    conferir('Configuracoes mostra o cartao da impressora ligada', await esperar(() => texto().includes('Ligada neste computador (versão 1.0.0)')), errosReact.slice(0, 3));
    conferir('lista a impressora com botao de testar', await esperar(() => texto().includes('PC-LOJA') && texto().includes('Testar')));

    const baixar = [...document.querySelectorAll('a')].find(a => a.textContent === 'BAIXAR IMPRESSORA');
    conferir('cartao com os dois passos e o botao de baixar', texto().includes('1. Instale o painel') && baixar?.getAttribute('href') === '/agente-impressora/ImpressoraPedeaki.exe', baixar?.getAttribute('href'));
    conferir('sem o aviso do exe no navegador', !texto().includes('Electron Inicializando'));

    // Super Admin: o painel avisa o banco e executa o comando que estiver esperando
    const sinal = banco.chamadas.find((c: any) => c.nome === 'vigia_sinal');
    conferir('painel avisa o banco', sinal?.args.p_pc === 'PC-LOJA' && sinal.args.p_dados.situacao === 'ligado' && sinal.args.p_dados.painel_versao === '9.9.9', sinal?.args);
    banco.comandosPendentes.push({ id: 'cmd-1', tipo: 'teste', impressora: 'Balcao' });
    window.dispatchEvent(new CustomEvent('pedeaki-conferir-vigia'));
    conferir('painel executa o comando e devolve o resultado', await esperar(() => banco.chamadas.some((c: any) => c.nome === 'vigia_comando_feito' && c.args.p_id === 'cmd-1' && c.args.p_ok)), banco.chamadas.map((c: any) => c.nome));
    conferir('o comando chegou ao vigia', comandos[0]?.tipo === 'teste' && comandos[0]?.impressora === 'Balcao', comandos);

    const quebras = errosReact.filter(e => /TypeError|ReferenceError|Rendered (more|fewer) hooks|above error/.test(e));
    conferir('sem erro de React', quebras.length === 0, quebras.slice(0, 3));
    log(`painel-vigia: ${ok} OK, ${falhas} falha(s)`);
    process.exit(falhas ? 1 : 0);
})().catch(e => { log(e); process.exit(1); });
