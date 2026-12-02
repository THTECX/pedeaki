// Cadastro do motoboy pelo app e aviso de modo computador (02/12/2026).
// Rodar: node scripts/teste-balcao/motoboy-cadastro.build.cjs && node scripts/teste-balcao/motoboy-cadastro.cjs
import './prelude';
import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { chamadas, respostas } from './stub-motoboy';

let ok = 0, falha = 0;
const conf = (c: boolean, m: string) => { if (c) ok++; else { falha++; console.log('FALHOU', m); } };
const dormir = (ms: number) => new Promise(r => setTimeout(r, ms));
const g: any = globalThis;

// preenche um campo do jeito que o React enxerga (setter nativo + evento input)
const digitar = async (id: string, valor: string) => {
    const el = document.getElementById(id) as HTMLInputElement;
    const set = Object.getOwnPropertyDescriptor(g.window.HTMLInputElement.prototype, 'value')!.set!;
    await act(async () => { set.call(el, valor); el.dispatchEvent(new g.window.Event('input', { bubbles: true })); });
};
const enviar = async () => { await act(async () => { (document.querySelector('form') as HTMLFormElement).dispatchEvent(new g.window.Event('submit', { bubbles: true, cancelable: true })); }); await act(async () => { await dormir(30); }); };

(async () => {
    const { default: Cadastro } = await import('@novo/pages/MotoboyCadastroPage');
    const raiz = document.getElementById('root')!;
    const txt = () => raiz.textContent || '';

    // 1) com o código vindo do link
    let r = createRoot(raiz);
    await act(async () => { r.render(<MemoryRouter initialEntries={['/motoboy/cadastro?ref=marcos47']}><Cadastro /></MemoryRouter>); });
    conf((document.getElementById('mb-codigo') as HTMLInputElement).value === 'MARCOS47', 'código do link preenche o campo');
    // validações do próprio formulário (nada chega ao banco)
    await enviar(); conf(txt().includes('Escreva o seu nome.') && chamadas.length === 0, 'nome vazio');
    await digitar('mb-nome', 'Ana Lima'); await enviar(); conf(txt().includes('telefone com DDD') && chamadas.length === 0, 'telefone vazio');
    await digitar('mb-telefone', '(32) 99999-0000'); await digitar('mb-senha', '12345'); await enviar();
    conf(txt().includes('pelo menos 6 caracteres') && chamadas.length === 0, 'senha curta');
    await digitar('mb-senha', 'segredo1'); await digitar('mb-senha2', 'segredo2'); await enviar();
    conf(txt().includes('senhas são diferentes') && chamadas.length === 0, 'senhas diferentes');

    // 2) o banco recusa (telefone repetido): mostra a mensagem e deixa corrigir
    respostas.motoboy_cadastrar = { data: { ok: false, erro: 'Este telefone já tem cadastro. Entre pelo Perfil, em Sou motoboy.' }, error: null };
    await digitar('mb-senha2', 'segredo1'); await enviar();
    conf(chamadas.length === 1 && txt().includes('Este telefone já tem cadastro'), 'mensagem do banco aparece');
    conf(chamadas[0].fn === 'motoboy_cadastrar' && chamadas[0].args.p_codigo === 'MARCOS47' && chamadas[0].args.p_nome === 'Ana Lima' && chamadas[0].args.p_senha === 'segredo1', 'argumentos enviados ' + JSON.stringify(chamadas[0].args));
    // 3) sem o SQL no banco
    respostas.motoboy_cadastrar = { data: null, error: { code: 'PGRST202', message: 'x' } };
    await enviar(); conf(txt().includes('ainda não está liberado'), 'SQL 30 ainda não rodou');
    // 4) deu certo
    respostas.motoboy_cadastrar = { data: { ok: true }, error: null };
    await enviar();
    conf(txt().includes('Cadastro enviado') && txt().includes('grupo dos motoboys') && !document.querySelector('form'), 'tela de enviado');
    r.unmount();

    // 5) sem código no link: campo vazio e envia null
    chamadas.length = 0;
    r = createRoot(raiz);
    await act(async () => { r.render(<MemoryRouter initialEntries={['/motoboy/cadastro']}><Cadastro /></MemoryRouter>); });
    conf((document.getElementById('mb-codigo') as HTMLInputElement).value === '', 'sem código no link');
    await digitar('mb-nome', 'Beto Souza'); await digitar('mb-telefone', '32988887777'); await digitar('mb-senha', 'abcdef'); await digitar('mb-senha2', 'abcdef');
    await enviar(); conf(chamadas[0]?.args.p_codigo === null, 'código vazio vira null');
    r.unmount();

    // 6) aviso do modo computador
    const { AvisoModoComputador, detectarModoComputador } = await import('@novo/components/AvisoModoComputador');
    conf(detectarModoComputador({ innerWidth: 980, screenWidth: 412, toques: 5 }) === true, 'modo computador no celular');
    conf(detectarModoComputador({ innerWidth: 390, screenWidth: 390, toques: 5 }) === false, 'celular normal');
    conf(detectarModoComputador({ innerWidth: 915, screenWidth: 915, toques: 5 }) === false, 'celular deitado não é modo computador');
    conf(detectarModoComputador({ innerWidth: 1280, screenWidth: 1920, toques: 0 }) === false, 'computador de verdade');
    conf(detectarModoComputador({ innerWidth: 1024, screenWidth: 800, toques: 5 }) === false, 'tablet não avisa');
    const w = g.window;
    const medida = (inner: number, tela: number, toques: number) => {
        Object.defineProperty(w, 'innerWidth', { value: inner, configurable: true });
        Object.defineProperty(w.screen, 'width', { value: tela, configurable: true });
        Object.defineProperty(w.navigator, 'maxTouchPoints', { value: toques, configurable: true });
    };
    const montar = async () => { const rr = createRoot(raiz); await act(async () => { rr.render(<AvisoModoComputador />); }); return rr; };
    medida(390, 390, 5); try { w.sessionStorage.clear(); } catch { /* */ }
    let a = await montar(); conf(raiz.innerHTML === '', 'celular normal: nenhum aviso'); a.unmount();
    medida(980, 412, 5);
    a = await montar();
    const barra = raiz.querySelector('[role=status]') as HTMLElement;
    conf(!!barra && barra.textContent!.includes('modo computador'), 'aviso aparece no modo computador');
    conf(parseFloat(barra.style.fontSize) > 24, 'aviso é ampliado para ficar legível: ' + barra.style.fontSize);
    const btn = [...raiz.querySelectorAll('button')].find(b => b.textContent === 'Voltar ao normal')!;
    await act(async () => { btn.dispatchEvent(new w.MouseEvent('click', { bubbles: true })); });
    conf(raiz.textContent!.includes('Site para computador') && raiz.textContent!.includes('Ver site para dispositivos móveis'), 'passo a passo');
    const x = raiz.querySelector('button[aria-label="Fechar aviso"]')!;
    await act(async () => { x.dispatchEvent(new w.MouseEvent('click', { bubbles: true })); });
    conf(raiz.innerHTML === '', 'fechar some o aviso');
    a.unmount();
    a = await montar(); conf(raiz.innerHTML === '', 'continua fechado na mesma sessão'); a.unmount();

    console.log(`ok ${ok} falha ${falha}`);
    process.exit(falha ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
