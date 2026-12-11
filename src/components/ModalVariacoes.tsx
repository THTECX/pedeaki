/**
 * Produto com variações no cardápio do site (fase 1, 30/11/2026): escolhe a opção de cada grupo (tamanho, fatias...),
 * divide a pizza em sabores quando o tamanho deixa (cobra o mais caro), marca os adicionais (com preço do tamanho)
 * e manda ao carrinho UMA linha com o nome completo. Regras em src/utils/variacoes.ts.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { X, Check, Minus, Plus } from 'lucide-react';
import type { Addon, CartItem, MenuItem } from '../types';
import { faltaEscolher, grupoQueDefine, montarItem, opcoesAtivas, precoDoAdicional, precoNoTamanho, saboresDoTamanho } from '../utils/variacoes';

const brl = (v: number) => `R$ ${(Number(v) || 0).toFixed(2).replace('.', ',')}`;

/** `adicionais`: lista pronta de quem chama (o Balcão resolve pela regra dele); sem ela, usa os adicionais do produto. */
export const ModalVariacoes: React.FC<{ item: MenuItem; todos: MenuItem[]; onAddToCart: (c: CartItem) => void; onClose: () => void; adicionais?: Addon[] }> = ({ item, todos, onAddToCart, onClose, adicionais: adicionaisDados }) => {
    const gd = grupoQueDefine(item);
    const [escolhas, setEscolhas] = useState<Record<string, string>>(() => {
        // grupo com uma opção só já vem escolhido
        const ini: Record<string, string> = {};
        for (const g of item.variacoes || []) { const at = opcoesAtivas(g); if (at.length === 1) ini[g.id] = at[0].id; }
        return ini;
    });
    const [partes, setPartes] = useState(1);
    const [sabores, setSabores] = useState<MenuItem[]>([]);
    const [adicionais, setAdicionais] = useState<Addon[]>([]);
    const [quantidade, setQuantidade] = useState(1);
    const [obs, setObs] = useState('');
    useEffect(() => {
        const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
        window.addEventListener('keydown', esc);
        return () => window.removeEventListener('keydown', esc);
    }, [onClose]);

    const opTam = gd ? gd.opcoes.find(o => o.id === escolhas[gd.id]) : undefined;
    const tamanho = opTam ? opTam.nome : null;
    const maxPartes = opTam ? Math.max(1, opTam.maxSabores || 1) : 1;
    const candidatos = useMemo(() => (tamanho && maxPartes > 1 ? saboresDoTamanho(item, todos, tamanho) : []), [item, todos, tamanho, maxPartes]);
    const listaAdicionais = (adicionaisDados || ((item.selectedAddons && item.selectedAddons.length) ? item.selectedAddons : (item.addons || []))).filter(a => a.isAvailable !== false);

    const escolher = (gid: string, oid: string) => {
        setEscolhas(e => ({ ...e, [gid]: oid }));
        if (gd && gid === gd.id) {
            const op = gd.opcoes.find(o => o.id === oid);
            const max = op ? Math.max(1, op.maxSabores || 1) : 1;
            const nome = op ? op.nome : '';
            // troca de tamanho: tira os sabores que não têm esse tamanho e respeita o máximo
            setSabores(s => s.filter(x => precoNoTamanho(x, nome) !== null).slice(0, max - 1));
            setPartes(p => Math.min(p, max));
        }
    };
    const mudaPartes = (n: number) => { setPartes(n); setSabores(s => s.slice(0, n - 1)); };
    const alternaSabor = (s: MenuItem) => setSabores(l => l.some(x => x.id === s.id) ? l.filter(x => x.id !== s.id) : l.length < partes - 1 ? [...l, s] : l);
    const alternaAdicional = (a: Addon) => setAdicionais(l => l.some(x => x.id === a.id) ? l.filter(x => x.id !== a.id) : [...l, a]);

    const escolha = { escolhas, sabores, adicionais, quantidade, observacao: obs.trim() };
    const faltaSabor = partes > 1 && sabores.length < partes - 1;
    const falta = faltaEscolher(item, escolha) || (faltaSabor ? `Escolha ${partes - 1 - sabores.length} sabor(es)` : null);
    const linha = montarItem(item, escolha);
    const total = (linha.price + linha.selectedAddons.reduce((s, a) => s + (Number(a.price) || 0), 0)) * quantidade;

    const adicionar = () => { if (falta) return; onAddToCart(linha); onClose(); };

    return (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-md z-[100] flex items-end md:items-center justify-center p-0 md:p-4" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
            <div className="pa-janela bg-[#130826] border border-purple-500/30 md:rounded-3xl rounded-t-3xl w-full max-w-lg h-[92vh] md:h-auto md:max-h-[90vh] flex flex-col text-white overflow-hidden" data-testid="modal-variacoes">
                <div className="flex items-center gap-3 px-4 pt-4 pb-3 border-b border-purple-500/20 shrink-0">
                    {item.image && <img src={item.image} alt="" className="w-12 h-12 rounded-xl object-cover" />}
                    <div className="flex-1 min-w-0">
                        <p className="font-black text-base truncate">{item.name}</p>
                        {item.description && <p className="text-xs text-purple-200/80 line-clamp-2">{item.description}</p>}
                    </div>
                    <button onClick={onClose} className="p-2 -mr-2 rounded-full hover:bg-white/10" aria-label="Fechar"><X size={20} /></button>
                </div>

                <div className="flex-1 overflow-y-auto px-4 py-4 space-y-5">
                    {(item.variacoes || []).filter(g => opcoesAtivas(g).length).map(g => (
                        <section key={g.id}>
                            <p className="text-lg font-black">{g.nome}</p>
                            <p className="text-xs text-purple-200/70 mb-2">Obrigatório · escolha 1</p>
                            <div className="grid grid-cols-2 gap-2">
                                {opcoesAtivas(g).map(o => {
                                    const marcado = escolhas[g.id] === o.id;
                                    return (
                                        <button key={o.id} onClick={() => escolher(g.id, o.id)} data-testid={`var-${o.id}`}
                                            className={`p-3 rounded-2xl border text-left transition-all ${marcado ? 'border-purple-400 bg-purple-500/25' : 'border-white/10 bg-white/5 hover:bg-white/10'}`}>
                                            <span className="block font-bold text-sm">{o.nome}</span>
                                            <span className="block text-sm font-black text-emerald-300">
                                                {g.modo === 'define' ? brl(o.preco) : Number(o.preco) > 0 ? `+ ${brl(o.preco)}` : ''}
                                            </span>
                                            {g.modo === 'define' && (o.maxSabores || 1) > 1 && <span className="block text-[11px] text-purple-200/70">até {o.maxSabores} sabores</span>}
                                        </button>
                                    );
                                })}
                            </div>
                        </section>
                    ))}

                    {maxPartes > 1 && candidatos.length > 0 && (
                        <section>
                            <p className="text-lg font-black">Quer dividir?</p>
                            <p className="text-xs text-purple-200/70 mb-2">Na pizza dividida vale o preço do sabor mais caro.</p>
                            <div className="flex gap-2 mb-3">
                                {Array.from({ length: Math.min(maxPartes, candidatos.length + 1) }, (_, i) => i + 1).map(n => (
                                    <button key={n} onClick={() => mudaPartes(n)} data-testid={`partes-${n}`}
                                        className={`flex-1 py-2.5 rounded-xl border text-sm font-bold ${partes === n ? 'border-purple-400 bg-purple-500/25' : 'border-white/10 bg-white/5'}`}>
                                        {n === 1 ? 'Inteira' : `${n} sabores`}
                                    </button>
                                ))}
                            </div>
                            {partes > 1 && (
                                <>
                                    <p className="text-sm font-bold mb-2">1º sabor: {item.name}. Escolha mais {partes - 1}:</p>
                                    <div className="space-y-2">
                                        {candidatos.map(s => {
                                            const marcado = sabores.some(x => x.id === s.id);
                                            return (
                                                <button key={s.id} onClick={() => alternaSabor(s)} data-testid={`sabor-${s.id}`}
                                                    className={`w-full flex items-center gap-3 p-3 rounded-2xl border text-left ${marcado ? 'border-purple-400 bg-purple-500/20' : 'border-white/10 bg-white/5'}`}>
                                                    <span className={`w-5 h-5 shrink-0 rounded-md border-2 flex items-center justify-center ${marcado ? 'border-purple-400 bg-purple-500' : 'border-white/30'}`}>{marcado && <Check size={13} strokeWidth={4} />}</span>
                                                    <span className="flex-1 min-w-0">
                                                        <span className="block font-bold text-sm">{s.name}</span>
                                                        {s.description && <span className="block text-xs text-purple-200/70 truncate">{s.description}</span>}
                                                    </span>
                                                    <span className="text-sm font-black text-emerald-300">{brl(precoNoTamanho(s, tamanho!) || 0)}</span>
                                                </button>
                                            );
                                        })}
                                    </div>
                                </>
                            )}
                        </section>
                    )}

                    {listaAdicionais.length > 0 && (
                        <section>
                            <p className="text-lg font-black">Adicionais</p>
                            <p className="text-xs text-purple-200/70 mb-2">Escolha quantos quiser, ou pule{tamanho ? ` · preços do tamanho ${tamanho}` : ''}</p>
                            <div className="space-y-2">
                                {listaAdicionais.map(a => {
                                    const marcado = adicionais.some(x => x.id === a.id);
                                    const p = precoDoAdicional(a, tamanho);
                                    return (
                                        <button key={a.id} onClick={() => alternaAdicional(a)} data-testid={`adicional-${a.id}`}
                                            className={`w-full flex items-center gap-3 p-3 rounded-2xl border text-left ${marcado ? 'border-purple-400 bg-purple-500/20' : 'border-white/10 bg-white/5'}`}>
                                            <span className={`w-5 h-5 shrink-0 rounded-md border-2 flex items-center justify-center ${marcado ? 'border-purple-400 bg-purple-500' : 'border-white/30'}`}>{marcado && <Check size={13} strokeWidth={4} />}</span>
                                            <span className="flex-1 font-bold text-sm">{a.name}</span>
                                            {p > 0 && <span className="text-sm font-black text-emerald-300">+ {brl(p)}</span>}
                                        </button>
                                    );
                                })}
                            </div>
                        </section>
                    )}

                    <section>
                        <p className="text-xs uppercase tracking-wider text-purple-200/60 font-bold mb-1">Observação</p>
                        <textarea value={obs} onChange={e => setObs(e.target.value)} rows={2} placeholder="Algum pedido especial?" className="w-full rounded-xl bg-white/5 border border-white/10 p-3 text-sm outline-none focus:border-purple-400" />
                    </section>
                </div>

                <div className="p-4 border-t border-purple-500/20 shrink-0">
                    {!falta && <p className="text-xs text-purple-200/80 mb-2 truncate" data-testid="resumo-variacao">{linha.name}</p>}
                    <div className="flex items-center gap-3">
                        <div className="flex items-center bg-white/5 rounded-2xl border border-white/10">
                            <button onClick={() => setQuantidade(q => Math.max(1, q - 1))} className="p-3" aria-label="Menos"><Minus size={16} /></button>
                            <span className="w-8 text-center font-black">{quantidade}</span>
                            <button onClick={() => setQuantidade(q => Math.min(99, q + 1))} className="p-3" aria-label="Mais"><Plus size={16} /></button>
                        </div>
                        <button onClick={adicionar} disabled={!!falta} data-testid="adicionar-variacao"
                            className="pa-botao flex-1 py-3.5 rounded-2xl font-black bg-emerald-500 hover:bg-emerald-400 text-slate-950 disabled:bg-white/10 disabled:text-white/50">
                            {falta || `Adicionar ${brl(total)}`}
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default ModalVariacoes;
