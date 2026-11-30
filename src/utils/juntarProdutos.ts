/**
 * Sugestões de junção (ver src/pages/superadmin/JuntarProdutos.tsx): produtos da mesma categoria com o mesmo nome e a
 * medida entre parênteses no fim viram um produto com variação.
 */
export interface Produto { id: number; name: string; price: number; category_id: number; variacoes: unknown; is_available: boolean | null }
export interface Opcao { id: number; nome: string; preco: string }
export interface Sugestao { chave: string; categoria: number; nome: string; grupo: string; opcoes: Opcao[]; marcado: boolean }

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
export const lerPreco = (s: string) => { const n = Number(String(s).replace(/[^\d,.]/g, '').replace(',', '.')); return s.trim() !== '' && Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null; };
const nomeDoGrupo = (tamanhos: string[]) => {
    const t = tamanhos.join(' ').toLowerCase();
    if (/fatia/.test(t)) return 'Fatias';
    if (/\bml\b|\d\s*l\b|litro/.test(t)) return 'Volume';
    if (/^\s*\d{2}\s*$/.test(tamanhos[0] || '') && tamanhos.every(x => /^\s*\d{2}\s*$/.test(x))) return 'Numeração';
    return 'Tamanho';
};

/** Sugestões: mesma categoria + mesmo nome base + medida entre parênteses no fim. */
export function sugerirJuncoes(produtos: Produto[]): Sugestao[] {
    const grupos = new Map<string, { base: string; categoria: number; itens: { p: Produto; tam: string }[] }>();
    for (const p of produtos) {
        if (Array.isArray(p.variacoes) && p.variacoes.length) continue;
        const m = /^(.+?)\s*\(([^()]+)\)\s*$/.exec(String(p.name || ''));
        if (!m) continue;
        const chave = `${p.category_id}|${norm(m[1])}`;
        if (!grupos.has(chave)) grupos.set(chave, { base: m[1].trim(), categoria: p.category_id, itens: [] });
        grupos.get(chave)!.itens.push({ p, tam: m[2].trim() });
    }
    return [...grupos.entries()]
        .filter(([, g]) => g.itens.length >= 2 && new Set(g.itens.map(i => norm(i.tam))).size === g.itens.length)
        .map(([chave, g]) => {
            const itens = [...g.itens].sort((a, b) => (Number(a.p.price) || 0) - (Number(b.p.price) || 0));
            return {
                chave, categoria: g.categoria, nome: g.base, grupo: nomeDoGrupo(itens.map(i => i.tam)), marcado: true,
                opcoes: itens.map(i => ({ id: i.p.id, nome: i.tam, preco: (Number(i.p.price) || 0).toFixed(2).replace('.', ',') })),
            };
        });
}

