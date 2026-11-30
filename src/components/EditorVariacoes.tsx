import React, { useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { GrupoVariacao, OpcaoVariacao } from '../types';
import { MODELOS, novoId } from '../utils/variacoes';

/**
 * Variações do produto na tela do lojista: grupos com nome livre (Fatias, Tamanho, Numeração, Cor...), modelos de um
 * toque e preço por opção. Regras em src/utils/variacoes.ts.
 */
const campo = 'w-full px-2 py-1.5 border rounded-lg text-sm focus:ring-2 focus:ring-red-500 dark:bg-gray-700 dark:border-gray-600 dark:text-white';

/** Preço digitado com vírgula: guarda o texto enquanto a pessoa digita ("8," não vira "8"). */
const CampoPreco: React.FC<{ valor: number; onValor: (n: number) => void; vazioSeZero: boolean }> = ({ valor, onValor, vazioSeZero }) => {
    const fmt = (n: number) => (n === 0 && vazioSeZero ? '' : String(n).replace('.', ','));
    const [txt, setTxt] = useState(fmt(valor));
    useEffect(() => { if ((Number(txt.replace(',', '.')) || 0) !== valor) setTxt(fmt(valor)); }, [valor]); // eslint-disable-line react-hooks/exhaustive-deps
    return (
        <input className={`${campo} w-20 text-right`} inputMode="decimal" value={txt} placeholder="0,00" aria-label="Preço da opção"
            onChange={e => { const t = e.target.value.replace(/[^\d,.]/g, ''); setTxt(t); onValor(Math.round((Number(t.replace(',', '.')) || 0) * 100) / 100); }} />
    );
};

export const EditorVariacoes: React.FC<{ grupos: GrupoVariacao[]; onChange: (g: GrupoVariacao[]) => void }> = ({ grupos, onChange }) => {
    const temDefine = grupos.some(g => g.modo === 'define');
    const muda = (gi: number, m: Partial<GrupoVariacao>) => onChange(grupos.map((g, i) => (i === gi ? { ...g, ...m } : g)));
    const mudaOp = (gi: number, oi: number, m: Partial<OpcaoVariacao>) =>
        muda(gi, { opcoes: grupos[gi].opcoes.map((o, i) => (i === oi ? { ...o, ...m } : o)) });
    const usarModelo = (m: typeof MODELOS[number]) => {
        const modo = m.modo === 'define' && temDefine ? 'soma' : m.modo;
        onChange([...grupos, { id: novoId(), nome: m.grupo, modo, opcoes: m.opcoes.map(nome => ({ id: novoId(), nome, preco: 0, maxSabores: modo === 'define' ? 1 : undefined })) }]);
    };

    return (
        <div className="rounded-lg border border-gray-200 p-3 dark:border-gray-600">
            <p className="text-sm font-bold text-gray-800 dark:text-gray-100">Variações (tamanho, fatias, numeração, cor...)</p>
            <p className="mb-2 text-xs text-gray-500">O cliente escolhe uma opção de cada grupo. O grupo que define o preço troca o preço do produto; os outros somam (normalmente + R$ 0).</p>

            {grupos.map((g, gi) => (
                <div key={g.id} className="mb-3 space-y-2 rounded-lg bg-gray-50 p-2 dark:bg-gray-700/40">
                    <div className="flex gap-2">
                        <input className={campo} value={g.nome} onChange={e => muda(gi, { nome: e.target.value })} placeholder="Nome do grupo (ex.: Tamanho)" aria-label="Nome do grupo" />
                        <select className={`${campo} w-40 shrink-0`} value={g.modo} onChange={e => muda(gi, { modo: e.target.value as 'define' | 'soma' })} aria-label="Como o preço funciona">
                            <option value="define" disabled={temDefine && g.modo !== 'define'}>Define o preço</option>
                            <option value="soma">Soma ao preço</option>
                        </select>
                        <button type="button" onClick={() => onChange(grupos.filter((_, i) => i !== gi))} className="shrink-0 rounded p-1.5 text-red-500 hover:bg-red-50" aria-label="Tirar grupo"><Trash2 size={16} /></button>
                    </div>
                    {g.opcoes.map((o, oi) => (
                        <div key={o.id} className={`flex flex-wrap items-center gap-2 ${o.pausada ? 'opacity-50' : ''}`}>
                            <input className={`${campo} min-w-0 flex-1`} value={o.nome} onChange={e => mudaOp(gi, oi, { nome: e.target.value })} placeholder="Opção (ex.: 8 fatias)" aria-label="Nome da opção" />
                            <span className="text-xs text-gray-500">{g.modo === 'define' ? 'R$' : '+ R$'}</span>
                            <CampoPreco valor={o.preco} vazioSeZero={g.modo === 'define'} onValor={n => mudaOp(gi, oi, { preco: n })} />
                            {g.modo === 'define' && (
                                <select className={`${campo} w-28`} value={o.maxSabores || 1} onChange={e => mudaOp(gi, oi, { maxSabores: Number(e.target.value) })} aria-label="Até quantos sabores" title="Pizza dividida: até quantos sabores neste tamanho">
                                    <option value={1}>1 sabor</option>
                                    <option value={2}>até 2 sabores</option>
                                    <option value={3}>até 3 sabores</option>
                                    <option value={4}>até 4 sabores</option>
                                </select>
                            )}
                            <label className="flex items-center gap-1 text-xs text-gray-600 dark:text-gray-300" title="Esgotou: some do cardápio até você desmarcar">
                                <input type="checkbox" checked={!!o.pausada} onChange={e => mudaOp(gi, oi, { pausada: e.target.checked })} /> acabou
                            </label>
                            <button type="button" onClick={() => muda(gi, { opcoes: g.opcoes.filter((_, i) => i !== oi) })} className="rounded p-1 text-gray-400 hover:text-red-500" aria-label="Tirar opção"><Trash2 size={14} /></button>
                        </div>
                    ))}
                    <button type="button" onClick={() => muda(gi, { opcoes: [...g.opcoes, { id: novoId(), nome: '', preco: 0, maxSabores: g.modo === 'define' ? 1 : undefined }] })}
                        className="flex items-center gap-1 text-xs font-bold text-red-600"><Plus size={14} /> opção</button>
                    {g.modo === 'define' && g.opcoes.some(o => (o.maxSabores || 1) > 1) && (
                        <p className="text-[11px] text-gray-500">Pizza dividida: o cliente escolhe os outros sabores entre os produtos desta mesma categoria que têm o mesmo tamanho. Cobra o sabor mais caro.</p>
                    )}
                </div>
            ))}

            <div className="flex flex-wrap gap-1.5">
                {MODELOS.map(m => (
                    <button key={m.rotulo} type="button" onClick={() => usarModelo(m)} className="rounded-full bg-gray-100 px-3 py-1 text-xs font-medium text-gray-700 hover:bg-red-50 dark:bg-gray-600 dark:text-gray-100">
                        + {m.rotulo}
                    </button>
                ))}
                <button type="button" onClick={() => onChange([...grupos, { id: novoId(), nome: '', modo: temDefine ? 'soma' : 'define', opcoes: [{ id: novoId(), nome: '', preco: 0, maxSabores: 1 }] }])}
                    className="rounded-full bg-gray-100 px-3 py-1 text-xs font-medium text-gray-700 hover:bg-red-50 dark:bg-gray-600 dark:text-gray-100">+ grupo em branco</button>
            </div>
        </div>
    );
};
