// Página inicial versão B (01/12/2026): monta a VitrinePage real com dados falsos e confere o que aparece.
// Rodar: node scripts/teste-balcao/vitrine-b.build.cjs && node scripts/teste-balcao/vitrine-b.cjs
import './prelude';
import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { dadosVitrine } from './stub-vitrine';

let ok = 0, falha = 0;
const conf = (c: boolean, m: string) => { if (c) ok++; else { falha++; console.log('FALHOU', m); } };
const dormir = (ms: number) => new Promise(r => setTimeout(r, ms));
// espera em pedaços: dentro de um act() só, o React segura os estados até o fim e os relógios da tela atrasam
const esperar = async (ms: number) => { for (let t = 0; t < ms; t += 100) await act(async () => { await dormir(100); }); };
const amanha = new Date(Date.now() + 86400000).toISOString();

dadosVitrine.lojas = [
    { id: 'jobs', name: 'Jobs Food', slug: 'jobs', categoria: 'Pizzaria', cidade: 'Tocantins', impulso: 'nenhum' },
    { id: 'mada', name: 'Madagascar Lanches', slug: 'mada', categoria: 'Lanchonete', cidade: 'Tocantins', impulso: 'destaque', impulso_ate: amanha },
    { id: 'luiz', name: 'Casa do Luiz', slug: 'luiz', categoria: 'Agro', cidade: 'Tocantins' },
    { id: 'zeca', name: 'Lanche Fechado', slug: 'zeca', categoria: 'Lanchonete', cidade: 'Tocantins' },
];
dadosVitrine.infos = [
    { store_id: 'jobs', manual_status: 'open' }, { store_id: 'mada', manual_status: 'open' },
    { store_id: 'luiz', manual_status: 'open' }, { store_id: 'zeca', manual_status: 'closed' },
];
dadosVitrine.produtos = [
    { id: 1, name: 'Pizza Frita Calabresa', price: 30, image: 'https://img/1.jpg', store_id: 'jobs', variacoes: null },
    { id: 2, name: '4 Queijos', price: 27, image: 'https://img/2.jpg', store_id: 'jobs', variacoes: [{ id: 'g', nome: 'Tamanho', modo: 'define', opcoes: [{ id: 'a', nome: '4 fatias', preco: 27 }, { id: 'b', nome: '8 fatias', preco: 35 }] }] },
    { id: 3, name: 'X-Tudo', price: 24, image: 'https://img/3.jpg', store_id: 'mada', variacoes: null },
    { id: 4, name: 'Só no balcão', price: 5, image: 'https://img/4.jpg', store_id: 'mada', somente_balcao: true },
    { id: 5, name: 'Sem foto boa', price: 5, image: 'data:image/png;base64,xx', store_id: 'luiz' },
];

(async () => {
    const { default: VitrinePage } = await import('@novo/pages/VitrinePage');
    const raiz = document.getElementById('root')!;
    const r = createRoot(raiz);
    await act(async () => { r.render(<MemoryRouter><VitrinePage /></MemoryRouter>); });
    await act(async () => { await dormir(300); });
    const txt = () => raiz.textContent || '';

    conf(txt().includes('Peça das lojas da sua cidade'), 'faixa do topo');
    conf(txt().includes('Comida, farmácia, agro e outros no app.'), 'frase nova');
    conf(!txt().includes('O QUE VOCÊ QUER HOJE?'), 'sem o título antigo');
    conf(!txt().includes('Falta uma categoria'), 'sem o link de categoria');
    conf(!txt().includes('FECHADAS NO MOMENTO') && !txt().includes('Lanche Fechado'), 'sem lojas fechadas');
    conf(txt().includes('Abertos agora') && !txt().includes('Comer · abertos agora'), 'mistura sem categoria marcada');
    const nomes = [...raiz.querySelectorAll('h3')].map(h => h.textContent || '');
    conf(nomes[0]?.startsWith('Madagascar Lanches') && nomes[0].includes('DESTAQUE'), 'impulso no topo: ' + nomes.join(' | '));
    conf(nomes.some(n => n.startsWith('Casa do Luiz')), 'agro aparece na mistura');
    // vitrine
    const imgs = [...raiz.querySelectorAll('img')].map(i => i.getAttribute('src'));
    conf(imgs.includes('https://img/1.jpg') && imgs.includes('https://img/3.jpg'), 'vitrine com produtos de 2 lojas');
    conf(!imgs.includes('https://img/4.jpg'), 'produto só de balcão fora da vitrine');
    conf(!imgs.some(s => s?.startsWith('data:')), 'foto em base64 fora da vitrine');
    conf(txt().includes('Agora nas lojas da cidade'), 'título da vitrine');
    // ordem: categorias antes da busca, busca antes da vitrine
    const html = raiz.innerHTML;
    conf(html.indexOf('Hortifruti') < html.indexOf('Buscar loja') && html.indexOf('Buscar loja') < html.indexOf('Agora nas lojas'), 'ordem categorias > busca > vitrine');
    // filtro por categoria
    const agro = [...raiz.querySelectorAll('button')].find(b => b.textContent?.includes('Agro'))!;
    await act(async () => { agro.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
    conf(txt().includes('Agro · abertos agora'), 'filtro Agro');
    const nomesAgro = [...raiz.querySelectorAll('h3')].map(h => h.textContent || '');
    conf(nomesAgro.length === 1 && nomesAgro[0].startsWith('Casa do Luiz'), 'só a agro: ' + nomesAgro.join(' | '));
    const verTodas = [...raiz.querySelectorAll('button')].find(b => b.textContent === 'ver todas')!;
    await act(async () => { verTodas.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
    conf([...raiz.querySelectorAll('h3')].length === 3, 'ver todas volta a mistura');
    // a vitrine passa sozinha
    const pedir1 = raiz.querySelector('a[href="/jobs"], a[href="/mada"]')?.closest('section')?.querySelector('h4')?.textContent;
    await act(async () => { await dormir(4200); });
    const pedir2 = [...raiz.querySelectorAll('h4')].map(h => h.textContent)[0];
    conf(!!pedir1 && !!pedir2 && pedir1 !== pedir2, `vitrine trocou de produto: ${pedir1} -> ${pedir2}`);

    // formato 2 quadros: dois lados com lojas diferentes, o direito troca 2 s depois do esquerdo
    dadosVitrine.config = { ...dadosVitrine.config, inicio_formato: 'dois' };
    localStorage.clear();
    r.unmount();
    const rd = createRoot(raiz);
    await act(async () => { rd.render(<MemoryRouter><VitrinePage /></MemoryRouter>); });
    await act(async () => { await dormir(300); });
    const lados = () => [...raiz.querySelectorAll('a.aspect-square')] as HTMLAnchorElement[];
    conf(lados().length === 2, '2 quadros: ' + lados().length);
    const lojasDosLados = lados().map(a => a.getAttribute('href'));
    conf(lojasDosLados[0] !== lojasDosLados[1], 'lojas diferentes nos 2 lados: ' + lojasDosLados.join(' '));
    const nome = (a: HTMLAnchorElement) => a.getAttribute('aria-label');
    const antes = lados().map(nome);
    await esperar(4200);
    const meio = lados().map(nome);
    conf(meio[0] !== antes[0] && meio[1] === antes[1], `esquerdo trocou primeiro: ${antes} -> ${meio}`);
    await esperar(2200);
    const depois = lados().map(nome);
    conf(depois[1] !== antes[1], `direito trocou depois: ${meio} -> ${depois}`);
    conf(!raiz.querySelector('button[aria-label="Próximo produto"]'), 'sem a faixa larga no formato 2 quadros');
    rd.unmount();

    // curadoria: só a foto aprovada roda; produto com foto trocada depois da aprovação fica de fora
    dadosVitrine.config = { ...dadosVitrine.config, inicio_formato: 'faixa', inicio_curadoria: true };
    dadosVitrine.vistas = [
        { menu_item_id: 3, image: 'https://img/3.jpg', escolhida: true },
        { menu_item_id: 1, image: 'https://img/ANTIGA.jpg', escolhida: true },
        { menu_item_id: 2, image: 'https://img/2.jpg', escolhida: false },
    ];
    localStorage.clear();
    const rc = createRoot(raiz);
    await act(async () => { rc.render(<MemoryRouter><VitrinePage /></MemoryRouter>); });
    await act(async () => { await dormir(300); });
    const fotosCur = [...raiz.querySelectorAll('img')].map(i => i.getAttribute('src'));
    conf(fotosCur.includes('https://img/3.jpg'), 'foto aprovada roda');
    conf(!fotosCur.includes('https://img/1.jpg'), 'foto trocada pelo lojista fica de fora');
    conf(!fotosCur.includes('https://img/2.jpg'), 'foto deixada de fora não roda');
    rc.unmount();
    // lista do Super Admin: situação de cada foto
    const { fetchFotosParaEscolher, contarFotosEsperando } = await import('@novo/services/paginaInicial');
    const { fotos } = await fetchFotosParaEscolher();
    const sit = Object.fromEntries(fotos.map(f => [String(f.id), f.situacao]));
    conf(sit['1'] === 'trocada' && sit['2'] === 'fora' && sit['3'] === 'escolhida', 'situações: ' + JSON.stringify(sit));
    conf(!('4' in sit) && !('5' in sit), 'balcão e base64 fora da lista');
    dadosVitrine.vistas = dadosVitrine.vistas.filter((v: any) => v.menu_item_id !== 2);
    conf(await contarFotosEsperando() === 2, 'esperando = nova + trocada');
    dadosVitrine.config = { ...dadosVitrine.config, inicio_curadoria: false };

    // versão A continua igual
    dadosVitrine.config = { ...dadosVitrine.config, inicio_versao: 'A' };
    localStorage.clear();
    const r2 = createRoot(raiz);
    await act(async () => { r2.render(<MemoryRouter><VitrinePage /></MemoryRouter>); });
    await act(async () => { await dormir(300); });
    conf(txt().includes('O QUE VOCÊ QUER HOJE?') && txt().includes('FECHADAS NO MOMENTO'), 'versão A como era');
    conf(!txt().includes('Agora nas lojas da cidade'), 'versão A sem vitrine');
    console.log(`ok ${ok} falha ${falha}`);
    process.exit(falha ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
