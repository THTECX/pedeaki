import React, { useEffect, useMemo, useState } from 'react';
import { fetchFotosParaEscolher, escolherFoto, type FotoParaEscolher } from '../../services/paginaInicial';
import { usePlataforma } from './dados';

/**
 * Fotos da vitrine (SQL 28): todas as fotos de produto dos lojistas, em miniatura, por loja.
 * Tocar marca ou desmarca. Desmarcar também grava (a foto foi vista e não volta como "nova").
 * A vitrine usa a FOTO aprovada: se o lojista trocar, o produto sai e volta aqui como "trocada".
 */
type Filtro = 'esperando' | 'escolhidas' | 'todas';
const reais = (n: number) => `R$ ${n.toFixed(2).replace('.', ',')}`;
const SELO: Record<FotoParaEscolher['situacao'], { texto: string; cor: string }> = {
    escolhida: { texto: 'na vitrine', cor: 'bg-orange-500 text-black' },
    fora: { texto: 'fora', cor: 'bg-gray-700 text-gray-300' },
    nova: { texto: 'nova', cor: 'bg-blue-600 text-white' },
    trocada: { texto: 'foto trocada', cor: 'bg-yellow-500 text-black' },
};

export const FotosDaVitrine: React.FC<{ onMudou?: () => void }> = ({ onMudou }) => {
    const d = usePlataforma();
    const [fotos, setFotos] = useState<FotoParaEscolher[] | null>(null);
    const [semTabela, setSemTabela] = useState(false);
    const [filtro, setFiltro] = useState<Filtro>('esperando');
    const [loja, setLoja] = useState('');
    const [ocupado, setOcupado] = useState<string | null>(null);
    const [erro, setErro] = useState('');

    const carregar = async () => {
        const r = await fetchFotosParaEscolher();
        setFotos(r.fotos); setSemTabela(r.semTabela);
    };
    useEffect(() => { void carregar(); }, []);

    const nomeDaLoja = (id: string) => d.stores.find(s => s.id === id)?.name || 'Loja';
    const esperando = (fotos || []).filter(f => f.situacao === 'nova' || f.situacao === 'trocada').length;
    const escolhidas = (fotos || []).filter(f => f.situacao === 'escolhida').length;
    const lojasComFoto = useMemo(() => [...new Set((fotos || []).map(f => f.store_id))].sort((a, b) => nomeDaLoja(a).localeCompare(nomeDaLoja(b))), [fotos, d.stores]); // eslint-disable-line react-hooks/exhaustive-deps
    const visiveis = (fotos || []).filter(f =>
        (!loja || f.store_id === loja) &&
        (filtro === 'todas' || (filtro === 'escolhidas' ? f.situacao === 'escolhida' : f.situacao === 'nova' || f.situacao === 'trocada')));
    const porLoja = lojasComFoto.map(id => ({ id, fotos: visiveis.filter(f => f.store_id === id) })).filter(g => g.fotos.length);

    const alternar = async (f: FotoParaEscolher) => {
        const escolher = f.situacao !== 'escolhida';
        setErro(''); setOcupado(String(f.id));
        try {
            await escolherFoto(f, escolher);
            setFotos(l => l!.map(x => (x.id === f.id ? { ...x, situacao: escolher ? 'escolhida' : 'fora' } : x)));
            onMudou?.();
        } catch (e) { falhou((e as Error).message); }
        setOcupado(null);
    };
    // o aviso do topo fica fora da tela quando se esta rolando as fotos: avisa tambem por cima de tudo
    const falhou = (motivo: string) => { setErro(motivo); window.alert(`A foto não foi gravada: ${motivo}`); };

    const porTodas = async (lista: FotoParaEscolher[]) => {
        const faltam = lista.filter(f => f.situacao !== 'escolhida');
        if (!faltam.length || !window.confirm(`Pôr ${faltam.length} foto(s) desta loja na vitrine?`)) return;
        setErro(''); setOcupado('todas');
        try {
            for (const f of faltam) {
                await escolherFoto(f, true);
                setFotos(l => l!.map(x => (x.id === f.id ? { ...x, situacao: 'escolhida' } : x)));
            }
            onMudou?.();
        } catch (e) { falhou((e as Error).message); }
        setOcupado(null);
    };

    if (!fotos) return null;
    return (
        <div className="rounded-xl border border-gray-700 bg-gray-800 p-4 space-y-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div>
                    <h2 className="text-lg font-bold text-white">Fotos da vitrine</h2>
                    <p className="text-xs text-gray-400">{escolhidas} na vitrine de {fotos.length} fotos. Toque na foto para pôr ou tirar. A foto só roda quando a loja está aberta.</p>
                </div>
                {esperando > 0 && <span className="rounded-full bg-blue-600 px-3 py-1 text-xs font-bold text-white">{esperando} esperando você</span>}
            </div>
            {semTabela && <p className="rounded-lg bg-yellow-900/40 p-3 text-sm text-yellow-200">Rode o SQL 28 para poder escolher as fotos.</p>}
            {erro && <p className="rounded-lg bg-red-900/50 p-3 text-sm font-bold text-red-200">{erro}</p>}
            <div className="flex flex-wrap gap-2">
                {([['esperando', `Esperando (${esperando})`], ['escolhidas', `Na vitrine (${escolhidas})`], ['todas', `Todas (${fotos.length})`]] as const).map(([v, t]) => (
                    <button key={v} onClick={() => setFiltro(v)} className={`rounded-full px-3 py-1.5 text-xs font-bold ${filtro === v ? 'bg-orange-500 text-black' : 'bg-gray-700 text-gray-300'}`}>{t}</button>
                ))}
                <select value={loja} onChange={e => setLoja(e.target.value)} className="rounded-full border border-gray-600 bg-gray-700 px-3 py-1.5 text-xs text-white" aria-label="Filtrar por loja">
                    <option value="">Todas as lojas</option>
                    {lojasComFoto.map(id => <option key={id} value={id}>{nomeDaLoja(id)}</option>)}
                </select>
            </div>
            {porLoja.length === 0 && (
                <p className="rounded-lg bg-gray-900/60 p-3 text-sm text-gray-400">
                    {fotos.length === 0 ? 'Nenhum lojista subiu foto de produto ainda.' : filtro === 'esperando' ? 'Nenhuma foto esperando. Tudo visto.' : 'Nada neste filtro.'}
                </p>
            )}
            {porLoja.map(g => (
                <section key={g.id} className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                        <h3 className="text-xs font-bold uppercase tracking-wide text-gray-400">{nomeDaLoja(g.id)}</h3>
                        {g.fotos.some(f => f.situacao !== 'escolhida') && !semTabela && (
                            <button onClick={() => porTodas(g.fotos)} disabled={ocupado !== null} className="rounded-full bg-gray-700 px-3 py-1 text-xs font-bold text-gray-200 disabled:opacity-50">Pôr todas</button>
                        )}
                    </div>
                    <div className="grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-7">
                        {g.fotos.map(f => {
                            const marcada = f.situacao === 'escolhida';
                            return (
                                <button key={f.id} onClick={() => alternar(f)} disabled={ocupado === String(f.id) || semTabela} aria-pressed={marcada}
                                    className={`group relative overflow-hidden rounded-lg border-2 text-left disabled:opacity-50 ${marcada ? 'border-orange-500' : 'border-gray-700'}`}>
                                    <img src={f.image} alt="" loading="lazy" decoding="async" className={`aspect-square w-full object-cover ${marcada ? '' : 'opacity-70 group-hover:opacity-100'}`} />
                                    <span className={`absolute left-1 top-1 rounded px-1.5 py-0.5 text-[9px] font-bold uppercase ${SELO[f.situacao].cor}`}>{SELO[f.situacao].texto}</span>
                                    <span className="block bg-gray-900 px-1.5 py-1">
                                        <span className="block truncate text-[11px] font-bold text-white">{f.name}</span>
                                        <span className="block text-[10px] text-gray-400">{f.aPartirDe ? 'a partir de ' : ''}{reais(f.preco)}</span>
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                </section>
            ))}
        </div>
    );
};
