/**
 * Metas da semana do motoboy (etapa 1 da área do motoboy, 02/12/2026). A semana vai de segunda a domingo.
 * Os números ficam aqui, num lugar só: mudou a meta, muda só esta lista.
 * Por enquanto o nível é selo e motivação, sem dinheiro nem prioridade nos pedidos.
 */
export interface NivelMotoboy { nome: 'Bronze' | 'Prata' | 'Ouro'; entregas: number; cor: string }
export const NIVEIS: NivelMotoboy[] = [
    { nome: 'Bronze', entregas: 20, cor: '#B87333' },
    { nome: 'Prata', entregas: 40, cor: '#8E9AA6' },
    { nome: 'Ouro', entregas: 80, cor: '#D4A017' },
];

export interface MetaDaSemana {
    atual: NivelMotoboy | null;
    proximo: NivelMotoboy | null;
    faltam: number;
    /** 0 a 100: caminho entre o nível atual (ou zero) e o próximo */
    progresso: number;
}

export function metaDaSemana(entregas: number): MetaDaSemana {
    const n = Math.max(0, Math.floor(Number(entregas) || 0));
    const atual = [...NIVEIS].reverse().find(x => n >= x.entregas) || null;
    const proximo = NIVEIS.find(x => n < x.entregas) || null;
    if (!proximo) return { atual, proximo: null, faltam: 0, progresso: 100 };
    const base = atual ? atual.entregas : 0;
    return { atual, proximo, faltam: proximo.entregas - n, progresso: Math.round(((n - base) / (proximo.entregas - base)) * 100) };
}
