// PIN do cliente no Perfil.  node scripts/teste-balcao/pin.build.cjs && node scripts/teste-balcao/pin.cjs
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
    const { PinDoCliente } = await import('../../src/components/PinDoCliente');
    const { chaveDoAparelho } = await import('../../src/utils/chaveDoAparelho');
    const chave = chaveDoAparelho();
    conferir('chave longa e sempre a mesma', chave.length === 64 && chaveDoAparelho() === chave, chave);

    g.banco = { chamadas: [], respostas: { pin_situacao: { tem_pin: false, pode_criar: true }, criar_pin: { ok: true } } };
    const a = document.getElementById('a')!;
    createRoot(a).render(React.createElement(PinDoCliente, { telefone: '3291110000' }));
    await dormir(200);
    const botao = (t: string) => Array.from(a.querySelectorAll('button')).find(b => b.textContent === t) as HTMLButtonElement;
    const digitar = async (rotulo: string, v: string) => {
        const el = a.querySelector(`[aria-label="${rotulo}"]`) as HTMLInputElement;
        Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value')!.set!.call(el, v);
        el.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
        await dormir(30);
    };
    const enviar = async () => { botao('Salvar').click(); await dormir(100); };

    conferir('convida a criar', a.textContent!.includes('Crie 4 números'), a.textContent);
    botao('Criar').click(); await dormir(100);
    await digitar('PIN novo', '58a26'); await digitar('Repita o PIN novo', '5827');
    await enviar();
    conferir('numeros diferentes nao enviam', a.textContent!.includes('não são iguais') && !g.banco.chamadas.some((c: any) => c[0] === 'criar_pin'), a.textContent);
    await digitar('Repita o PIN novo', '5826');
    await enviar();
    const criou = g.banco.chamadas.find((c: any) => c[0] === 'criar_pin');
    conferir('envia telefone, pin e chave', criou && criou[1].p_pin === '5826' && criou[1].p_chave === chave, JSON.stringify(criou));
    conferir('mostra criado', a.textContent!.includes('PIN criado') && !a.querySelector('form'), a.textContent);

    g.banco.respostas.trocar_pin = { ok: false, motivo: 'bloqueado' };
    botao('Trocar').click(); await dormir(100);
    await digitar('PIN atual', '0000'); await digitar('PIN novo', '9753'); await digitar('Repita o PIN novo', '9753');
    await enviar();
    conferir('avisa a trava', a.textContent!.includes('Muitas tentativas'), a.textContent);
    console.log(`pin: ${ok} OK, ${falhas} falha(s)`);
    process.exit(falhas ? 1 : 0);
})();
