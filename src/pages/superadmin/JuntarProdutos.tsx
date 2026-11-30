import React, { useEffect, useMemo, useState } from 'react';
import { supabase } from '../../services/supabaseService';
import { sugerirJuncoes, lerPreco, type Produto, type Opcao, type Sugestao } from '../../utils/juntarProdutos';

/**
 * Juntar produtos separados por tamanho num só, com variação (fase 2 das variações, 30/11/2026).
 * Acha sozinho os produtos da MESMA categoria com o mesmo nome e a medida entre parênteses no fim:
 * "Especial (4 fatias)", "Especial (8 fatias)" -> "Especial" com o grupo Fatias: 4 fatias, 8 fatias.
 * O Ikarus confere, corrige e confirma. Fica o primeiro produto (foto e descrição dele); os outros saem.
 */
// caixa: sem largura (para w-24/w-28 valerem; com w-full junto o w-full ganha e espreme o nome no celular)
const caixa = 'min-w-0 rounded-lg border border-gray-600 bg-gray-700 p-2 text-white placeholder:text-gray-400 focus:ring-2 focus:ring-blue-500';
const campo = `w-full ${caixa}`;

export const JuntarProdutos: React.FC<{ loja: { id: string; name: string }; chamar: (corpo: object) => Promise<any>; onVoltar: () => void }> = ({ loja, chamar, onVoltar }) => {
    const [sugestoes, setSugestoes] = useState<Sugestao[] | null>(null);
    const [categorias, setCategorias] = useState<Record<number, string>>({});
    const [erro, setErro] = useState('');
    const [ocupado, setOcupado] = useState('');
    const [pronto, setPronto] = useState('');

    const carregar = async () => {
        setErro('');
        const [{ data: prods, error }, { data: cats }] = await Promise.all([
            supabase.from('menu_items').select('id,name,price,category_id,variacoes,is_available').eq('store_id', loja.id).limit(5000),
            supabase.from('categories').select('id,name').eq('store_id', loja.id),
        ]);
        if (error) { setErro('Não consegui ler os produtos da loja.'); setSugestoes([]); return; }
        setCategorias(Object.fromEntries((cats || []).map((c: { id: number; name: string }) => [c.id, c.name])));
        setSugestoes(sugerirJuncoes((prods || []) as Produto[]));
    };
    useEffect(() => { void carregar(); }, [loja.id]); // eslint-disable-line react-hooks/exhaustive-deps

    const muda = (k: string, m: Partial<Sugestao>) => setSugestoes(l => l!.map(s => (s.chave === k ? { ...s, ...m } : s)));
    const mudaOp = (k: string, i: number, m: Partial<Opcao>) => setSugestoes(l => l!.map(s => (s.chave === k ? { ...s, opcoes: s.opcoes.map((o, x) => (x === i ? { ...o, ...m } : o)) } : s)));
    const validas = useMemo(() => (sugestoes || []).filter(s => s.marcado && s.nome.trim() && s.opcoes.length >= 2 && s.opcoes.every(o => o.nome.trim() && lerPreco(o.preco) !== null)), [sugestoes]);

    const juntar = async () => {
        if (!validas.length) return;
        if (!window.confirm(`Juntar ${validas.length} produto(s) em ${loja.name}? Os produtos separados saem do cardápio.`)) return;
        setErro(''); setOcupado('Juntando...');
        try {
            const j = await chamar({
                acao: 'juntar', store_id: loja.id,
                grupos: validas.map(s => ({ ids: s.opcoes.map(o => o.id), nome: s.nome.trim(), grupo: s.grupo.trim(), opcoes: s.opcoes.map(o => ({ nome: o.nome.trim(), preco: lerPreco(o.preco) })) })),
            });
            setPronto(`${j.juntados} produto(s) juntado(s).${j.escondidos ? ` ${j.escondidos} produto(s) antigo(s) não puderam ser apagados e ficaram indisponíveis.` : ''} Confira no painel e marque "até 2 sabores" nas pizzas que dividem.`);
            await carregar();
        } catch (e) { setErro((e as Error).message); }
        setOcupado('');
    };

    return (
        <div className="space-y-4 text-gray-200">
            <button onClick={onVoltar} className="text-sm text-gray-400 underline">Voltar para a importação</button>
            <p className="text-sm text-gray-400">Produtos da mesma categoria com o mesmo nome e a medida entre parênteses, como "Especial (4 fatias)" e "Especial (8 fatias)", viram um produto só com os tamanhos. Fica o primeiro (com a foto dele); os outros saem do cardápio.</p>
            {erro && <p className="rounded-lg bg-red-900/50 p-3 text-sm font-bold text-red-200">{erro}</p>}
            {ocupado && <p className="rounded-lg bg-blue-900/40 p-3 text-sm text-blue-100">{ocupado}</p>}
            {pronto && <p className="rounded-lg bg-green-900/50 p-3 text-sm font-bold text-green-200">{pronto}</p>}
            {sugestoes === null && <p className="text-sm">Procurando...</p>}
            {sugestoes && sugestoes.length === 0 && <p className="rounded-lg bg-gray-700 p-3 text-sm">Nada para juntar nesta loja.</p>}
            {(sugestoes || []).map(s => (
                <section key={s.chave} className={`space-y-2 rounded-xl border border-gray-700 p-3 ${s.marcado ? '' : 'opacity-50'}`}>
                    <div className="flex items-center gap-2">
                        <input type="checkbox" className="h-5 w-5 shrink-0" checked={s.marcado} onChange={e => muda(s.chave, { marcado: e.target.checked })} aria-label="Juntar este" />
                        <input className={`${campo} font-bold`} value={s.nome} onChange={e => muda(s.chave, { nome: e.target.value })} aria-label="Nome do produto" />
                        <input className={`${caixa} w-32 shrink-0`} value={s.grupo} onChange={e => muda(s.chave, { grupo: e.target.value })} aria-label="Nome do grupo" />
                    </div>
                    <p className="text-xs text-gray-400">Categoria: {categorias[s.categoria] || s.categoria}</p>
                    {s.opcoes.map((o, i) => (
                        <div key={o.id} className="flex items-center gap-2 pl-7">
                            <input className={campo} value={o.nome} onChange={e => mudaOp(s.chave, i, { nome: e.target.value })} aria-label="Tamanho" />
                            <input className={`${caixa} w-24 shrink-0 text-right ${lerPreco(o.preco) === null ? 'border-red-400' : ''}`} inputMode="decimal" value={o.preco} onChange={e => mudaOp(s.chave, i, { preco: e.target.value })} aria-label="Preço" />
                        </div>
                    ))}
                </section>
            ))}
            {sugestoes && sugestoes.length > 0 && (
                <button onClick={juntar} disabled={!!ocupado || !validas.length} className="w-full rounded-lg bg-blue-600 px-5 py-3 font-bold text-white disabled:opacity-50">Juntar {validas.length}</button>
            )}
        </div>
    );
};
