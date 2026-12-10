// Tela "Impressoras das lojas" do Super Admin com banco simulado.  node scripts/teste-balcao/admin-impressoras.build.cjs
import { JSDOM } from 'jsdom';
const dom = new JSDOM('<div id="raiz"></div>', { url: 'https://pedeaki.tecx.pro/super-admin/saude' });
const g = globalThis as any;
g.window = dom.window; g.document = dom.window.document;
Object.defineProperty(g, 'navigator', { value: dom.window.navigator, configurable: true });
g.fetch = async () => new Response('{"versao":"1.0.1"}');
let ok = 0, falhas = 0;
const conferir = (n: string, c: any, e?: any) => { if (c) ok++; else { falhas++; console.log('FALHOU:', n, e ?? ''); } };
const dormir = (ms: number) => new Promise(r => setTimeout(r, ms));
(async () => {
    const React = (await import('react')).default;
    const { createRoot } = await import('react-dom/client');
    const banco = g.banco = {
        inseridos: [] as any[],
        vigia_lojas: [
            { store_id: 'a', pc: 'CAIXA', situacao: 'ligado', versao: '1.0.0', variante: 'win7', painel_versao: '1.1.2', impressos: 4, impressoras: [{ Name: 'Termica', IsDefault: true }], erros: ['sem papel'], atualizado_em: new Date().toISOString() },
            { store_id: 'b', pc: 'COZINHA', situacao: 'ligado', versao: '1.0.1', variante: 'win10', painel_versao: '1.1.2', impressos: 0, impressoras: [{ Name: 'X' }], erros: [], atualizado_em: new Date(Date.now() - 3600e3).toISOString() },
        ],
        vigia_comandos: [{ id: '1', store_id: 'a', pc: 'CAIXA', tipo: 'teste', impressora: 'Termica', estado: 'feito', resultado: 'Teste enviado para Termica', criado_em: new Date().toISOString() }],
    };
    const { ImpressorasDasLojas } = await import('../../src/pages/superadmin/ImpressorasDasLojas');
    createRoot(document.getElementById('raiz')!).render(React.createElement(ImpressorasDasLojas));
    await dormir(600);
    const t = () => document.body.textContent || '';
    conferir('mostra as lojas, falha e resultado', t().includes('Loja a') && t().includes('sem papel') && t().includes('Teste enviado para Termica'), t());
    conferir('ligada e painel fechado', t().includes('Ligada') && t().includes('Painel fechado ou sem internet'));
    conferir('avisa versao antiga e Windows 7', t().includes('publicado 1.0.1') && t().includes('Windows 7'));
    const botoes = [...document.querySelectorAll('button')];
    conferir('painel fechado nao deixa mandar', botoes.filter(b => b.textContent === 'Testar')[1]?.disabled === true);
    botoes.find(b => b.textContent === 'Testar')!.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
    await dormir(300);
    conferir('botao cria o comando', banco.inseridos[0]?.tipo === 'teste' && banco.inseridos[0]?.pc === 'CAIXA' && banco.inseridos[0]?.impressora === 'Termica', banco.inseridos);
    console.log(`admin-impressoras: ${ok} OK, ${falhas} falha(s)`);
    process.exit(falhas ? 1 : 0);
})();
