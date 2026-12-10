// Impressão do painel (PWA) contra o vigia: primeiro um vigia SIMULADO (para forçar falhas), depois o exe de
// verdade na porta 5055, em modo teste, imprimindo em arquivo.  Rodar: node scripts/teste-balcao/build-impressao-vigia.cjs
import * as http from 'node:http';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><head><link rel="manifest" href="/manifest.webmanifest"></head><body></body></html>', { url: 'https://pedeaki.tecx.pro/loja/admin' });
const g = globalThis as any;
g.window = dom.window; g.document = dom.window.document; g.localStorage = dom.window.localStorage;
g.CustomEvent = dom.window.CustomEvent;
Object.defineProperty(g, 'navigator', { value: { userAgent: 'Mozilla/5.0 (Windows NT 10.0)' }, configurable: true });

let ok = 0, falhas = 0;
const conferir = (nome: string, cond: any, extra?: any) => { if (cond) ok++; else { falhas++; console.log('FALHOU:', nome, extra === undefined ? '' : JSON.stringify(extra)); } };
const dormir = (ms: number) => new Promise(r => setTimeout(r, ms));
const log = console.log;
console.warn = () => { }; console.error = () => { };
console.log = (...a: any[]) => { if (!String(a[0]).startsWith('[')) log(...a); };

(async () => {
    const { printerService } = await import('../../src/services/printerService');
    const ag = await import('../../src/services/agenteImpressao');

    // ---------------- vigia simulado
    let enviados: any[] = [];
    let quebradas = new Set<string>();
    const falso = http.createServer((req, res) => {
        let corpo = '';
        req.on('data', c => corpo += c);
        req.on('end', () => {
            res.setHeader('Content-Type', 'application/json');
            if (req.url === '/health') return res.end('{"status":"online"}');
            if (req.url === '/printers') return res.end(JSON.stringify([{ Name: 'Padrao', IsDefault: true }, { Name: 'Cozinha', IsDefault: false }, { Name: 'Moto', IsDefault: false }]));
            const j = JSON.parse(corpo);
            if (quebradas.has(j.printer_name)) { res.statusCode = 500; return res.end('{"message":"sem papel"}'); }
            enviados.push(j);
            res.end('{"status":"success"}');
        });
    });
    await new Promise<void>((r, no) => { falso.once('error', no); falso.listen(5055, '127.0.0.1', r); });

    const pedido = (extra: any = {}) => ({
        id: 'p1', dailyOrderNumber: 7, customerName: 'Zé', orderType: 'Entrega', paymentMethod: 'PIX', status: 'Novo', total: 10,
        timestamp: '2026-12-10T10:00:00Z', origin: 'WEB', items: [{ name: 'Açaí', quantity: 1, price: 10, selectedAddons: [] }], ...extra,
    });
    const via = (j: any) => (j.content.match(/VIA [A-Z]+/) || [''])[0];
    const vias = () => enviados.map(j => `${via(j)}@${j.printer_name}`).sort();

    let r = await printerService.print(pedido({ settings: {} }) as any);
    conferir('impressora em branco sai na padrao do Windows', r.success && vias().join() === 'VIA PRINCIPAL@Padrao', [r, vias()]);

    enviados = []; quebradas = new Set(['Cozinha']);
    const cfg = { preferredPrinter: '', kitchenPrinter: 'Cozinha', courierPrinter: 'Moto' };
    r = await printerService.print(pedido({ id: 'p2', settings: cfg }) as any);
    conferir('cozinha quebrada = falha informada', !r.success && /sem papel/.test(r.message), r);
    conferir('cozinha quebrada nao segura cliente nem motoboy', vias().join() === 'VIA MOTOBOY@Moto,VIA PRINCIPAL@Padrao', vias());
    enviados = [];
    r = await printerService.print(pedido({ id: 'p2', settings: cfg }) as any);
    conferir('nova tentativa nao repete o que ja saiu', !r.success && enviados.length === 0, vias());
    quebradas = new Set(); enviados = [];
    r = await printerService.print(pedido({ id: 'p2', settings: cfg }) as any);
    conferir('impressora voltou: sai so a cozinha', r.success && vias().join() === 'VIA COZINHA@Cozinha', vias());
    conferir('manda job_id', !!enviados[0]?.job_id);
    const job1 = enviados[0].job_id;

    enviados = [];
    (printerService as any).constructor.processedOrderIds.clear();
    r = await printerService.print(pedido({ id: 'p2', settings: cfg }) as any);
    conferir('depois de tudo sair, item igual imprime de novo com outro id', enviados.length === 3 && !enviados.some(j => j.job_id === job1), vias());

    enviados = [];
    r = await printerService.print(pedido({ id: 'p3', settings: {} }) as any, true);
    await printerService.print(pedido({ id: 'p3', settings: {} }) as any, true);
    conferir('reimpressao manual sempre sai', enviados.length === 2 && enviados[0].job_id !== enviados[1].job_id);

    enviados = [];
    r = await printerService.print(pedido({ id: 'p4', origin: 'WAITER_KITCHEN', orderType: 'Balcão', settings: {} }) as any);
    conferir('so cozinha sem impressora de cozinha sai na principal', r.success && vias().join() === 'VIA COZINHA@Padrao', vias());

    enviados = [];
    r = await printerService.print(pedido({ id: 'p5', settings: { preferredPrinter: 'Sumiu' } }) as any);
    conferir('principal que sumiu cai na padrao', r.success && vias().join() === 'VIA PRINCIPAL@Padrao', vias());
    r = await printerService.print(pedido({ id: 'p6', settings: { preferredPrinter: 'Padrao', kitchenPrinter: 'Sumiu2' } }) as any);
    conferir('cozinha configurada que sumiu da erro', !r.success, r);

    await new Promise<void>(res => { falso.closeAllConnections(); falso.close(() => res()); });
    (printerService as any).constructor.printerCache.clear();
    r = await printerService.print(pedido({ id: 'p7', settings: {} }) as any);
    conferir('sem vigia = nao imprimiu', !r.success, r);
    conferir('consultar sem vigia = desligado', (await ag.consultarVigia()).situacao === 'desligado');

    // ---------------- vigia de verdade (versao antiga 0.9.0) + atualizacao pelo painel
    const raiz = process.cwd();
    const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'vigia-painel-'));
    const exe = path.join(pasta, 'ImpressoraPedeaki.exe');
    const fonte = fs.readFileSync(path.join(raiz, 'impressora', 'ImpressoraPedeaki.cs'), 'utf8').replace(/VERSAO = "[0-9.]+"/, 'VERSAO = "0.9.0"');
    fs.writeFileSync(path.join(pasta, 'v.cs'), fonte);
    execFileSync(path.join(process.env.WINDIR!, 'Microsoft.NET', 'Framework', 'v4.0.30319', 'csc.exe'),
        ['-nologo', '-target:winexe', '-define:NET4', '-out:' + exe, '-r:System.dll', '-r:System.Drawing.dll', '-r:System.Windows.Forms.dll', path.join(pasta, 'v.cs')], { stdio: 'pipe' });
    spawn(exe, ['--teste', '--porta=5055', '--pasta=' + pasta], { detached: true, stdio: 'ignore' }).unref();
    let estado = await ag.consultarVigia();
    for (let i = 0; i < 20 && estado.situacao !== 'ligado'; i++) { await dormir(500); estado = await ag.consultarVigia(); }
    conferir('painel acha o vigia de verdade', estado.ehVigia && estado.version === '0.9.0' && estado.variante === 'win10', estado);

    const arqC = path.join(pasta, 'cliente.bin'), arqZ = path.join(pasta, 'cozinha.bin');
    await ag.pedirAoVigia('/extras', { texto: `Balcao = arquivo:${arqC}\nCozinha = arquivo:${arqZ}\n` });
    (printerService as any).constructor.printerCache.clear();
    r = await printerService.print(pedido({ id: 'r1', settings: { preferredPrinter: 'Balcao', kitchenPrinter: 'Cozinha' } }) as any);
    const papel = fs.existsSync(arqC) ? fs.readFileSync(arqC, 'latin1') : '';
    conferir('pedido sai no vigia de verdade, nas duas impressoras', r.success && papel.includes('PEDIDO #7') && papel.startsWith('\x1b@') && fs.existsSync(arqZ), r);

    const publico = path.join(raiz, 'public');
    const fetchReal = g.fetch;
    g.fetch = async (u: any, o?: any) => String(u).startsWith('/')
        ? new Response(fs.readFileSync(path.join(publico, String(u).split('?')[0])))
        : fetchReal(u, o);
    const enviada = await ag.atualizarVigiaSeNecessario(estado);
    conferir('painel manda a versao publicada', enviada === '1.0.0', enviada);
    for (let i = 0; i < 40; i++) { await dormir(1000); estado = await ag.consultarVigia(); if (estado.version === '1.0.0') break; }
    conferir('vigia se atualizou sozinho pelo painel', estado.version === '1.0.0', estado);
    conferir('ja atualizado nao manda de novo', (await ag.atualizarVigiaSeNecessario(estado)) === null);
    g.fetch = fetchReal;
    await fetch('http://127.0.0.1:5055/encerrar', { method: 'POST' }).catch(() => { });

    // ---------------- manifesto do painel e "esta maquina" no navegador
    const man = await import('../../src/utils/adminManifest');
    const m = man.manifestoDoPainel('https://pedeaki.tecx.pro', { name: 'Casa do Luís', slug: 'casa' });
    conferir('manifesto do painel', m.start_url === 'https://pedeaki.tecx.pro/casa/admin' && m.id === m.start_url && m.scope === 'https://pedeaki.tecx.pro/casa' && m.display === 'standalone', m);
    g.URL.createObjectURL = () => 'blob:x'; g.URL.revokeObjectURL = () => { };
    const link = () => document.querySelector('link[rel="manifest"]')!.getAttribute('href');
    man.aplicarManifestoPeloEndereco();
    conferir('endereco /loja/admin ja entra com o manifesto do painel', link() === 'blob:x', link());
    man.restaurarManifesto();
    conferir('saindo do painel volta o manifesto do cliente', link() === '/manifest.webmanifest', link());

    const est = await import('../../src/services/estacaoService');
    const salvo = { ...est.getConfigEstacao(), ativo: true, nome: 'Cozinha' };
    await est.salvarConfigEstacao(salvo as any);
    await est.carregarConfigEstacao();
    conferir('Esta maquina fica salva no navegador', Object.values({ ...localStorage }).join().includes('Cozinha') && est.getConfigEstacao().nome === 'Cozinha');

    log(`impressao-vigia: ${ok} OK, ${falhas} falha(s)`);
    process.exit(falhas ? 1 : 0);
})().catch(e => { log(e); process.exit(1); });
