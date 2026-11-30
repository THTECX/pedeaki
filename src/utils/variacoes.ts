/**
 * Variações de produto (DESIGN-VARIACOES.md, fase 1, 30/11/2026).
 *
 * Um produto pode ter grupos de variação com nome livre (Fatias, Tamanho, Numeração, Cor...). Regras:
 *  - todo grupo é obrigatório e o cliente escolhe UMA opção;
 *  - no máximo UM grupo "define" o preço (o preço da opção é o preço do produto); os outros "somam";
 *  - opção "pausada" não aparece para o cliente;
 *  - maxSabores na opção do grupo que define o preço = pizza meio a meio (até 2 ou 3 sabores naquele tamanho).
 *    Preço da pizza dividida = o do sabor mais caro naquele tamanho (regra do Ikarus).
 *  - adicional da biblioteca pode ter preço por tamanho (precosPorTamanho), pela CHAVE do nome da opção.
 *
 * O banco (criar_pedido_publico, SQL 25) confere as mesmas regras. Mudou aqui, muda lá.
 */
import type { Addon, CartItem, GrupoVariacao, MenuItem, OpcaoVariacao } from '../types';

/** Chave do nome de uma opção ("30 cm" = "30 CM " = "30 cm"). Igual a lower(btrim()) do SQL. */
export const chaveOpcao = (nome: string) => String(nome || '').trim().toLowerCase();

export const novoId = () => Math.random().toString(36).slice(2, 10);

export const temVariacoes = (item: Pick<MenuItem, 'variacoes'> | null | undefined): boolean =>
    !!item && Array.isArray(item.variacoes) && item.variacoes.some(g => g && Array.isArray(g.opcoes) && g.opcoes.length > 0);

export const grupoQueDefine = (item: Pick<MenuItem, 'variacoes'>): GrupoVariacao | undefined =>
    (item.variacoes || []).find(g => g.modo === 'define' && g.opcoes.length > 0);

export const opcoesAtivas = (g: GrupoVariacao): OpcaoVariacao[] => g.opcoes.filter(o => !o.pausada);

/** Preço de vitrine: o menor preço possível ("a partir de"). */
export function precoMinimo(item: Pick<MenuItem, 'variacoes' | 'price'>): number {
    const gd = grupoQueDefine(item);
    let base = Number(item.price) || 0;
    if (gd) {
        const ps = opcoesAtivas(gd).map(o => Number(o.preco) || 0);
        if (ps.length) base = Math.min(...ps);
    }
    for (const g of item.variacoes || []) {
        if (g.modo !== 'soma' || !g.opcoes.length) continue;
        const ps = opcoesAtivas(g).map(o => Number(o.preco) || 0);
        if (ps.length) base += Math.min(...ps);
    }
    return Math.round(base * 100) / 100;
}

/** Preço do adicional no tamanho escolhido (sem linha para o tamanho, vale o preço normal). */
export function precoDoAdicional(a: Pick<Addon, 'price' | 'precosPorTamanho'>, tamanho: string | null): number {
    const t = tamanho ? a.precosPorTamanho?.[chaveOpcao(tamanho)] : undefined;
    return Number(t ?? a.price) || 0;
}

/** Sabores que podem dividir a pizza: mesma categoria, disponíveis, com o MESMO tamanho ativo. */
export function saboresDoTamanho(item: MenuItem, todos: MenuItem[], tamanho: string): MenuItem[] {
    const k = chaveOpcao(tamanho);
    return todos.filter(p => p.id !== item.id && p.categoryId === item.categoryId && p.isAvailable !== false && !p.somenteBalcao
        && !!grupoQueDefine(p) && opcoesAtivas(grupoQueDefine(p)!).some(o => chaveOpcao(o.nome) === k));
}

export function precoNoTamanho(p: MenuItem, tamanho: string): number | null {
    const gd = grupoQueDefine(p);
    const o = gd && opcoesAtivas(gd).find(x => chaveOpcao(x.nome) === chaveOpcao(tamanho));
    return o ? Number(o.preco) || 0 : null;
}

export interface EscolhaVariacao {
    /** opção escolhida em cada grupo: id do grupo -> id da opção */
    escolhas: Record<string, string>;
    /** sabores extras da pizza dividida (sem o próprio produto) */
    sabores: MenuItem[];
    adicionais: Addon[];
    quantidade: number;
    observacao: string;
}

/** O que falta escolher (texto para o cliente) ou null se está tudo certo. */
export function faltaEscolher(item: MenuItem, e: EscolhaVariacao): string | null {
    for (const g of item.variacoes || []) {
        if (!g.opcoes.length) continue;
        const o = g.opcoes.find(x => x.id === e.escolhas[g.id]);
        if (!o || o.pausada) return `Escolha ${g.nome.toLowerCase() || 'uma opção'}`;
    }
    const gd = grupoQueDefine(item);
    const o = gd && gd.opcoes.find(x => x.id === e.escolhas[gd.id]);
    if (e.sabores.length && (!o || e.sabores.length + 1 > Math.max(1, o.maxSabores || 1))) return 'Esse tamanho não divide em tantos sabores';
    return null;
}

/** Monta a linha do carrinho: nome completo (a cozinha lê sem saber de variação) e preço unitário sem adicionais. */
export function montarItem(item: MenuItem, e: EscolhaVariacao): CartItem {
    const gd = grupoQueDefine(item);
    const opTam = gd ? gd.opcoes.find(o => o.id === e.escolhas[gd.id]) : undefined;
    const tamanho = opTam ? opTam.nome : null;
    let base = opTam ? Number(opTam.preco) || 0 : Number(item.price) || 0;
    if (tamanho) for (const s of e.sabores) base = Math.max(base, precoNoTamanho(s, tamanho) ?? 0);
    const extras: string[] = [];
    let soma = 0;
    for (const g of item.variacoes || []) {
        if (g.modo !== 'soma' || !g.opcoes.length) continue;
        const o = g.opcoes.find(x => x.id === e.escolhas[g.id]);
        if (o) { extras.push(o.nome); soma += Number(o.preco) || 0; }
    }
    const partes = [tamanho, ...extras].filter(Boolean).join(', ');
    const n = e.sabores.length + 1;
    const nomeBase = n > 1 ? [item, ...e.sabores].map(s => `1/${n} ${s.name}`).join(' + ') : item.name;
    return {
        ...item,
        variacoes: undefined, // a lista de opções não vai para o pedido (só o que foi escolhido)
        name: partes ? `${nomeBase} (${partes})` : nomeBase,
        price: Math.round((base + soma) * 100) / 100,
        cartId: `${item.id}-${Date.now()}-${novoId()}`,
        quantity: e.quantidade,
        notes: e.observacao,
        isCombo: false,
        selectedAddons: e.adicionais.map(a => ({ ...a, price: precoDoAdicional(a, tamanho) })),
        escolhas: (item.variacoes || []).filter(g => g.opcoes.length).map(g => ({ g: g.id, o: e.escolhas[g.id] })),
        sabores: e.sabores.map(s => s.id),
    };
}

/** Modelos de um toque na tela do lojista. */
export const MODELOS: { rotulo: string; grupo: string; modo: 'define' | 'soma'; opcoes: string[] }[] = [
    { rotulo: 'P / M / G', grupo: 'Tamanho', modo: 'define', opcoes: ['P', 'M', 'G'] },
    { rotulo: '4 / 8 / 10 fatias', grupo: 'Fatias', modo: 'define', opcoes: ['4 fatias', '8 fatias', '10 fatias'] },
    { rotulo: '20 / 30 / 35 cm', grupo: 'Tamanho', modo: 'define', opcoes: ['20 cm', '30 cm', '35 cm'] },
    { rotulo: '300 / 500 / 700 ml', grupo: 'Volume', modo: 'define', opcoes: ['300 ml', '500 ml', '700 ml'] },
    { rotulo: '34 a 44', grupo: 'Numeração', modo: 'define', opcoes: ['34', '35', '36', '37', '38', '39', '40', '41', '42', '43', '44'] },
    { rotulo: 'PP a GG', grupo: 'Tamanho', modo: 'define', opcoes: ['PP', 'P', 'M', 'G', 'GG'] },
    { rotulo: 'Cor', grupo: 'Cor', modo: 'soma', opcoes: ['Preto', 'Branco'] },
];

/** Confere e arruma os grupos antes de salvar. Devolve o erro (texto) ou os grupos limpos. */
export function validarGrupos(grupos: GrupoVariacao[]): { erro: string } | { grupos: GrupoVariacao[] } {
    const limpos: GrupoVariacao[] = [];
    for (const g of grupos) {
        const nome = g.nome.trim();
        const opcoes = g.opcoes.map(o => ({ ...o, nome: o.nome.trim(), preco: Math.round((Number(o.preco) || 0) * 100) / 100 })).filter(o => o.nome);
        if (!opcoes.length) continue;
        if (!nome) return { erro: 'Dê um nome para cada grupo de variação (ex.: Tamanho, Fatias).' };
        const chaves = new Set(opcoes.map(o => chaveOpcao(o.nome)));
        if (chaves.size !== opcoes.length) return { erro: `O grupo "${nome}" tem duas opções com o mesmo nome.` };
        if (opcoes.some(o => o.preco < 0)) return { erro: `Preço negativo no grupo "${nome}".` };
        if (g.modo === 'define' && opcoes.some(o => o.preco <= 0)) return { erro: `No grupo "${nome}", toda opção precisa de preço.` };
        limpos.push({ ...g, nome, opcoes: opcoes.map(o => ({ ...o, maxSabores: g.modo === 'define' ? Math.min(4, Math.max(1, Math.round(o.maxSabores || 1))) : undefined })) });
    }
    if (limpos.filter(g => g.modo === 'define').length > 1) return { erro: 'Só um grupo pode definir o preço. Os outros somam ao preço.' };
    return { grupos: limpos };
}

/**
 * Repetir pedido: refaz a linha de um produto com variação com os preços de hoje. Devolve null se a opção ou um
 * sabor não existe mais (ou está pausado): aí o item fica de fora, como os produtos que acabaram.
 */
export function refazerItem(antigo: CartItem, atual: MenuItem, todos: MenuItem[]): CartItem | null {
    if (!temVariacoes(atual)) return null;
    const escolhas: Record<string, string> = {};
    for (const e of antigo.escolhas || []) escolhas[e.g] = e.o;
    const sabores = (antigo.sabores || []).map(id => todos.find(m => String(m.id) === String(id)));
    if (sabores.some(s => !s || s.isAvailable === false)) return null;
    const lista = (atual.selectedAddons && atual.selectedAddons.length) ? atual.selectedAddons : (atual.addons || []);
    const adicionais = (antigo.selectedAddons || []).map(a => lista.find(x => x.id === a.id && x.isAvailable !== false));
    if (adicionais.some(a => !a)) return null;
    const e: EscolhaVariacao = { escolhas, sabores: sabores as MenuItem[], adicionais: adicionais as Addon[], quantidade: antigo.quantity || 1, observacao: antigo.notes || '' };
    if (faltaEscolher(atual, e)) return null;
    const gd = grupoQueDefine(atual);
    const tam = gd && gd.opcoes.find(o => o.id === escolhas[gd.id]);
    if (tam && e.sabores.some(s => precoNoTamanho(s, tam.nome) === null)) return null;
    return montarItem(atual, e);
}
