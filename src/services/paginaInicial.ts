import { supabase } from './supabaseService';
import { precoMinimo } from '../utils/variacoes';
import type { MenuItem } from '../types';

/**
 * Versão da página inicial (SQL 26), escolhida no Super Admin > Shopping.
 * Sem o SQL (colunas ainda não existem) ou sem rede, vale a versão A: a de sempre.
 */
export interface InicioConfig { versao: 'A' | 'B'; vitrine: boolean; movimento: boolean; impulso: boolean; vagas: number; formato: 'faixa' | 'dois' }
export const INICIO_PADRAO: InicioConfig = { versao: 'A', vitrine: true, movimento: true, impulso: true, vagas: 3, formato: 'faixa' };

const CHAVE = 'pedeaki_inicio_config';
/** Última config vista, guardada no aparelho: a página abre já na versão certa, sem piscar a A antes da B. */
export const inicioGuardado = (): InicioConfig => {
    try { const j = JSON.parse(localStorage.getItem(CHAVE) || 'null'); return j && (j.versao === 'A' || j.versao === 'B') ? { ...INICIO_PADRAO, ...j } : INICIO_PADRAO; }
    catch { return INICIO_PADRAO; }
};

export const fetchInicioConfig = async (): Promise<InicioConfig> => {
    const colunas = 'inicio_versao,inicio_vitrine,inicio_movimento,inicio_impulso,inicio_vagas';
    const ler = async (c: string): Promise<{ data: any; error: unknown }> => supabase.from('plataforma_marca').select(c).eq('id', 1).maybeSingle();
    let { data, error } = await ler(`${colunas},inicio_formato`);
    // SQL 27 ainda não rodou: lê sem o formato (fica a faixa larga) em vez de cair para a versão A
    if (error) ({ data, error } = await ler(colunas));
    if (error || !data) return INICIO_PADRAO;
    const c: InicioConfig = {
        versao: data.inicio_versao === 'B' ? 'B' : 'A',
        vitrine: data.inicio_vitrine !== false, movimento: data.inicio_movimento !== false,
        impulso: data.inicio_impulso !== false, vagas: Number.isInteger(data.inicio_vagas) ? data.inicio_vagas : 3,
        formato: data.inicio_formato === 'dois' ? 'dois' : 'faixa',
    };
    try { localStorage.setItem(CHAVE, JSON.stringify(c)); } catch { /* tudo bem */ }
    return c;
};

export const salvarInicioConfig = async (c: InicioConfig) => {
    const { error } = await supabase.from('plataforma_marca').update({
        inicio_versao: c.versao, inicio_vitrine: c.vitrine, inicio_movimento: c.movimento, inicio_impulso: c.impulso, inicio_vagas: c.vagas, inicio_formato: c.formato,
    }).eq('id', 1);
    if (error) throw new Error(/inicio_formato/i.test(error.message) ? 'Rode o SQL 27 antes (formato da vitrine).' : /column|coluna/i.test(error.message) ? 'Rode o SQL 26 antes (colunas da página inicial).' : error.message);
};

/** Produto da vitrine: só com foto, disponível e que o cliente pode pedir pelo app. */
export interface ProdutoVitrine { id: number | string; name: string; preco: number; image: string; store_id: string; aPartirDe: boolean }

export const fetchProdutosVitrine = async (lojaIds: string[]): Promise<ProdutoVitrine[]> => {
    if (!lojaIds.length) return [];
    const { data, error } = await supabase.from('menu_items')
        .select('id,name,price,image,store_id,variacoes,somente_balcao')
        .in('store_id', lojaIds).eq('is_available', true).not('image', 'is', null).neq('image', '')
        .limit(300);
    if (error) return [];
    return ((data || []) as any[])
        .filter(p => p.somente_balcao !== true && typeof p.image === 'string' && /^https?:\/\//.test(p.image))
        .map(p => {
            const temVar = Array.isArray(p.variacoes) && p.variacoes.length > 0;
            return { id: p.id, name: p.name, image: p.image, store_id: p.store_id, preco: temVar ? precoMinimo(p as MenuItem) : Number(p.price) || 0, aPartirDe: temVar };
        });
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
