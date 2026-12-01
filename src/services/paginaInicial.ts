import { supabase, fetchLojasShopping } from './supabaseService';
import { precoMinimo } from '../utils/variacoes';
import type { MenuItem } from '../types';

/**
 * Versão da página inicial (SQL 26), escolhida no Super Admin > Shopping.
 * Sem o SQL (colunas ainda não existem) ou sem rede, vale a versão A: a de sempre.
 * curadoria (SQL 28): true = só as fotos que o Ikarus aprovou rodam na vitrine; false = todas com foto.
 */
export interface InicioConfig { versao: 'A' | 'B'; vitrine: boolean; movimento: boolean; impulso: boolean; vagas: number; formato: 'faixa' | 'dois'; curadoria: boolean }
export const INICIO_PADRAO: InicioConfig = { versao: 'A', vitrine: true, movimento: true, impulso: true, vagas: 3, formato: 'faixa', curadoria: false };

const CHAVE = 'pedeaki_inicio_config';
/** Última config vista, guardada no aparelho: a página abre já na versão certa, sem piscar a A antes da B. */
export const inicioGuardado = (): InicioConfig => {
    try { const j = JSON.parse(localStorage.getItem(CHAVE) || 'null'); return j && (j.versao === 'A' || j.versao === 'B') ? { ...INICIO_PADRAO, ...j } : INICIO_PADRAO; }
    catch { return INICIO_PADRAO; }
};

export const fetchInicioConfig = async (): Promise<InicioConfig> => {
    const base = 'inicio_versao,inicio_vitrine,inicio_movimento,inicio_impulso,inicio_vagas';
    const ler = async (c: string): Promise<{ data: any; error: unknown }> => supabase.from('plataforma_marca').select(c).eq('id', 1).maybeSingle();
    // Cada SQL novo acrescenta uma coluna; se algum ainda não rodou, lê sem ela em vez de cair para a versão A.
    let { data, error } = await ler(`${base},inicio_formato,inicio_curadoria`);
    if (error) ({ data, error } = await ler(`${base},inicio_formato`));
    if (error) ({ data, error } = await ler(base));
    if (error || !data) return INICIO_PADRAO;
    const c: InicioConfig = {
        versao: data.inicio_versao === 'B' ? 'B' : 'A',
        vitrine: data.inicio_vitrine !== false, movimento: data.inicio_movimento !== false,
        impulso: data.inicio_impulso !== false, vagas: Number.isInteger(data.inicio_vagas) ? data.inicio_vagas : 3,
        formato: data.inicio_formato === 'dois' ? 'dois' : 'faixa',
        curadoria: data.inicio_curadoria === true,
    };
    try { localStorage.setItem(CHAVE, JSON.stringify(c)); } catch { /* tudo bem */ }
    return c;
};

export const salvarInicioConfig = async (c: InicioConfig) => {
    const { error } = await supabase.from('plataforma_marca').update({
        inicio_versao: c.versao, inicio_vitrine: c.vitrine, inicio_movimento: c.movimento, inicio_impulso: c.impulso, inicio_vagas: c.vagas,
        inicio_formato: c.formato, inicio_curadoria: c.curadoria,
    }).eq('id', 1);
    if (error) throw new Error(
        /inicio_curadoria/i.test(error.message) ? 'Rode o SQL 28 antes (fotos da vitrine).'
            : /inicio_formato/i.test(error.message) ? 'Rode o SQL 27 antes (formato da vitrine).'
                : /column|coluna/i.test(error.message) ? 'Rode o SQL 26 antes (colunas da página inicial).' : error.message);
};

/** Produto da vitrine: só com foto, disponível e que o cliente pode pedir pelo app. */
export interface ProdutoVitrine { id: number | string; name: string; preco: number; image: string; store_id: string; aPartirDe: boolean }

const comFotoDeLink = (p: any) => p.somente_balcao !== true && typeof p.image === 'string' && /^https?:\/\//.test(p.image);
const paraVitrine = (p: any): ProdutoVitrine => {
    const temVar = Array.isArray(p.variacoes) && p.variacoes.length > 0;
    return { id: p.id, name: p.name, image: p.image, store_id: p.store_id, preco: temVar ? precoMinimo(p as MenuItem) : Number(p.price) || 0, aPartirDe: temVar };
};

/** Fotos que o Ikarus já viu: id do produto -> { foto vista, se escolheu }. null se a tabela ainda não existe (SQL 28). */
type Vista = { image: string; escolhida: boolean };
export const fetchFotosVistas = async (lojaIds?: string[]): Promise<Map<string, Vista> | null> => {
    let q = supabase.from('vitrine_fotos').select('menu_item_id,image,escolhida');
    if (lojaIds) q = q.in('store_id', lojaIds);
    const { data, error } = await q.limit(3000);
    if (error) return null;
    return new Map(((data || []) as { menu_item_id: number; image: string; escolhida: boolean }[]).map(f => [String(f.menu_item_id), { image: f.image, escolhida: f.escolhida !== false }]));
};

export const fetchProdutosVitrine = async (lojaIds: string[], curadoria = false): Promise<ProdutoVitrine[]> => {
    if (!lojaIds.length) return [];
    const { data, error } = await supabase.from('menu_items')
        .select('id,name,price,image,store_id,variacoes,somente_balcao')
        .in('store_id', lojaIds).eq('is_available', true).not('image', 'is', null).neq('image', '')
        .limit(300);
    if (error) return [];
    let lista = ((data || []) as any[]).filter(comFotoDeLink);
    if (curadoria) {
        // Só a foto que o Ikarus aprovou: se o lojista trocou a foto depois, o produto fica de fora até nova aprovação.
        const vistas = await fetchFotosVistas(lojaIds);
        lista = vistas ? lista.filter(p => { const v = vistas.get(String(p.id)); return !!v && v.escolhida && v.image === p.image; }) : [];
    }
    return lista.map(paraVitrine);
};

/** Super Admin: todas as fotos de produto de todas as lojas, com a situação de cada uma. */
/** escolhida: roda na vitrine; fora: vista e deixada de fora; nova: nunca vista; trocada: o lojista trocou a foto depois. */
export interface FotoParaEscolher extends ProdutoVitrine { situacao: 'escolhida' | 'fora' | 'nova' | 'trocada' }
export const fetchFotosParaEscolher = async (): Promise<{ fotos: FotoParaEscolher[]; semTabela: boolean }> => {
    // Só lojas que estão no shopping (ativas, não vencidas e com "aparecer no shopping"): loja fora não roda na vitrine.
    const ids = (await fetchLojasShopping().catch(() => [])).map(l => l.id);
    if (!ids.length) return { fotos: [], semTabela: (await fetchFotosVistas()) === null };
    const [{ data }, vistas] = await Promise.all([
        supabase.from('menu_items').select('id,name,price,image,store_id,variacoes,somente_balcao')
            .in('store_id', ids).eq('is_available', true).not('image', 'is', null).neq('image', '').limit(3000),
        fetchFotosVistas(),
    ]);
    const fotos = ((data || []) as any[]).filter(comFotoDeLink).map(p => {
        const v = vistas?.get(String(p.id));
        const situacao: FotoParaEscolher['situacao'] = !v ? 'nova' : v.image !== p.image ? 'trocada' : v.escolhida ? 'escolhida' : 'fora';
        return { ...paraVitrine(p), situacao };
    });
    return { fotos, semTabela: vistas === null };
};

export const escolherFoto = async (f: ProdutoVitrine, escolher: boolean) => {
    // Deixar de fora também grava (escolhida false): a foto foi vista e não volta a aparecer como nova.
    const { error } = await supabase.from('vitrine_fotos').upsert(
        { menu_item_id: Number(f.id), store_id: f.store_id, image: f.image, escolhida: escolher, aprovado_em: new Date().toISOString() },
        { onConflict: 'menu_item_id' });
    if (error) throw new Error(/relation|does not exist|não existe/i.test(error.message) ? 'Rode o SQL 28 antes (fotos da vitrine).' : error.message);
};

/** Quantas fotos esperam a sua olhada (novas ou trocadas pelo lojista). Para o aviso no menu do Super Admin. */
export const contarFotosEsperando = async (): Promise<number> => {
    const { fotos, semTabela } = await fetchFotosParaEscolher();
    return semTabela ? 0 : fotos.filter(f => f.situacao === 'nova' || f.situacao === 'trocada').length;
};

/**
 * Monta a sequência da vitrine: uma loja de cada vez (nunca a mesma loja duas vezes seguidas quando há outra),
 * produtos sorteados dentro de cada loja, no máximo `max` quadros.
 */
export function sequenciaDaVitrine(produtos: ProdutoVitrine[], max = 8, sorteio: () => number = Math.random): ProdutoVitrine[] {
    const porLoja = new Map<string, ProdutoVitrine[]>();
    for (const p of produtos) { if (!porLoja.has(p.store_id)) porLoja.set(p.store_id, []); porLoja.get(p.store_id)!.push(p); }
    const filas = [...porLoja.values()].map(l => l.map(p => ({ p, k: sorteio() })).sort((a, b) => a.k - b.k).map(x => x.p));
    // a ordem das lojas também é sorteada, para nenhuma ficar sempre em primeiro
    filas.sort(() => sorteio() - 0.5);
    const saida: ProdutoVitrine[] = [];
    for (let volta = 0; saida.length < max; volta++) {
        let pos = false;
        for (const f of filas) { if (f[volta]) { saida.push(f[volta]); pos = true; if (saida.length >= max) break; } }
        if (!pos) break;
    }
    return saida;
}
