// Stub do supabaseService para o teste da página inicial (vitrine-b.tsx). Dados num objeto global que o teste troca.
const g: any = globalThis;
export const dadosVitrine: any = (g.__vit ||= {
    config: { inicio_versao: 'B', inicio_vitrine: true, inicio_movimento: true, inicio_impulso: true, inicio_vagas: 3 },
    lojas: [], infos: [], produtos: [], vistas: [],
});
const consulta = (tabela: string) => {
    const q: any = {
        select: () => q, eq: () => q, in: () => q, not: () => q, neq: () => q, limit: () => q, order: () => q,
        maybeSingle: async () => (tabela === 'plataforma_marca' ? { data: dadosVitrine.config, error: null } : { data: null, error: null }),
        then: (ok: any) => ok(tabela === 'menu_items' ? { data: dadosVitrine.produtos, error: null } : tabela === 'vitrine_fotos' ? { data: dadosVitrine.vistas, error: null } : { data: [], error: null }),
        update: () => ({ eq: async () => ({ error: null }) }),
    };
    return q;
};
export const supabase: any = { from: consulta, rpc: async () => ({ data: null, error: { message: 'sem rpc' } }) };
export interface LojaShopping { id: string; name: string; slug: string; logo_url?: string | null; categoria?: string | null; cidade?: string | null; impulso?: string; impulso_ate?: string | null }
export const fetchLojasShopping = async () => dadosVitrine.lojas;
export const fetchInfoLojasShopping = async () => dadosVitrine.infos;
export const impulsoAtivo = (l: any) => (l.impulso === 'patrocinada' || l.impulso === 'destaque') && l.impulso_ate && new Date(l.impulso_ate).getTime() > Date.now() ? l.impulso : null;
