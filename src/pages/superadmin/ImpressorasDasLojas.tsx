import React, { useCallback, useEffect, useState } from 'react';
import { supabase } from '../../services/supabaseService';
import { usePlataforma } from './dados';
import { haQuanto } from './util';

interface Sinal {
    store_id: string; pc: string; situacao: string; versao: string | null; variante: string | null; painel_versao: string | null;
    impressos: number; impressoras: { Name: string; IsDefault?: boolean; Offline?: boolean; Extra?: boolean }[]; erros: string[]; atualizado_em: string;
}
interface Comando { id: string; store_id: string; pc: string; tipo: string; impressora: string; estado: string; resultado: string | null; criado_em: string }

// o painel avisa a cada 30 s: sem aviso há 2 minutos, o painel está fechado ou sem internet
const SEM_SINAL = 2 * 60 * 1000;
const NOMES: Record<string, string> = { teste: 'Teste', limpar_fila: 'Limpar fila' };

/** Impressora Pede Aki de cada loja (SQL 31): situação, impressoras, falhas e dois comandos a distância. */
export const ImpressorasDasLojas: React.FC = () => {
    const d = usePlataforma();
    const [sinais, setSinais] = useState<Sinal[]>([]);
    const [comandos, setComandos] = useState<Comando[]>([]);
    const [publicada, setPublicada] = useState('');
    const [falta, setFalta] = useState(false);
    const [erro, setErro] = useState('');
    const [agora, setAgora] = useState(Date.now());

    const carregar = useCallback(async () => {
        const [s, c] = await Promise.all([
            supabase.from('vigia_lojas').select('*').order('atualizado_em', { ascending: false }),
            supabase.from('vigia_comandos').select('*').order('criado_em', { ascending: false }).limit(60),
        ]);
        setAgora(Date.now());
        if (s.error) {
            if (/vigia_lojas/.test(s.error.message)) setFalta(true); else setErro(s.error.message);
            return;
        }
        setFalta(false); setErro('');
        setSinais((s.data || []) as Sinal[]);
        setComandos((c.data || []) as Comando[]);
    }, []);

    useEffect(() => {
        carregar();
        fetch('/agente-impressora/versao.json', { cache: 'no-store' }).then(r => r.json()).then(j => setPublicada(j.versao)).catch(() => {});
        const t = setInterval(carregar, 10000);
        return () => clearInterval(t);
    }, [carregar]);

    const mandar = async (s: Sinal, tipo: 'teste' | 'limpar_fila', impressora: string) => {
        const { error } = await supabase.from('vigia_comandos').insert({ store_id: s.store_id, pc: s.pc, tipo, impressora });
        setErro(error ? error.message : '');
        carregar();
    };

    const botao = 'rounded border border-gray-600 px-2 py-1 text-xs font-bold text-gray-200 hover:bg-gray-700 disabled:opacity-40';

    return (
        <div className="space-y-3">
            <div>
                <h2 className="text-2xl font-bold text-white">Impressoras das lojas</h2>
                <p className="text-sm text-gray-400 mt-1">O painel de cada loja avisa a cada 30 segundos. O comando chega na loja em até 30 segundos, com o painel aberto.</p>
            </div>
            {falta && <p className="rounded-lg border border-yellow-700 bg-yellow-900/30 p-4 text-sm text-yellow-200">Falta rodar o SQL 31 no Supabase.</p>}
            {erro && <p className="text-sm text-red-300">{erro}</p>}
            {!falta && sinais.length === 0 && <p className="rounded-xl border border-gray-700 bg-gray-800 p-6 text-sm text-gray-400">Nenhuma loja com a Impressora Pede Aki ainda.</p>}

            {sinais.map(s => {
                const calado = agora - new Date(s.atualizado_em).getTime() > SEM_SINAL;
                const [cor, rotulo] = calado ? ['bg-gray-700 text-gray-200', 'Painel fechado ou sem internet']
                    : s.situacao === 'ligado' ? ['bg-green-900 text-green-200', 'Ligada']
                        : s.situacao === 'bloqueado' ? ['bg-yellow-900 text-yellow-200', 'Chrome bloqueando']
                            : ['bg-red-900 text-red-200', 'Impressora Pede Aki desligada'];
                const ultimos = comandos.filter(c => c.store_id === s.store_id && c.pc === s.pc).slice(0, 3);
                return (
                    <div key={`${s.store_id}-${s.pc}`} className="rounded-xl border border-gray-700 bg-gray-800 p-4 space-y-3">
                        <div className="flex flex-wrap items-center gap-2">
                            <p className="font-bold text-white">{d.lojaPorId(s.store_id)?.name || 'loja removida'}</p>
                            <span className="font-mono text-xs text-gray-400">{s.pc}</span>
                            <span className={`rounded px-2 py-1 text-xs font-bold ${cor}`}>{rotulo}</span>
                            <span className="text-xs text-gray-400">último aviso {haQuanto(s.atualizado_em, agora)}</span>
                        </div>
                        <p className="text-xs text-gray-400">
                            Vigia {s.versao || '-'}{publicada && s.versao && s.versao !== publicada && <span className="text-yellow-300"> (publicado {publicada})</span>}
                            {s.variante === 'win7' ? ' · Windows 7' : ''} · painel {s.painel_versao || '-'} · {s.impressos} cupom(ns) desde que ligou
                        </p>
                        <div className="space-y-1">
                            {s.impressoras.map(p => (
                                <div key={p.Name} className="flex flex-wrap items-center gap-2 text-sm text-gray-200">
                                    <span className="min-w-0 flex-1 break-words">{p.Name}{p.IsDefault ? ' (padrão)' : ''}{p.Offline && <span className="font-bold text-red-300"> desligada</span>}</span>
                                    <button type="button" className={botao} disabled={calado || s.situacao !== 'ligado'} onClick={() => mandar(s, 'teste', p.Name)}>Testar</button>
                                    {!p.Extra && <button type="button" className={botao} disabled={calado || s.situacao !== 'ligado'} onClick={() => mandar(s, 'limpar_fila', p.Name)}>Limpar fila</button>}
                                </div>
                            ))}
                        </div>
                        {s.erros.length > 0 && (
                            <div className="text-xs text-red-300">
                                <p className="font-bold">Últimas falhas</p>
                                {s.erros.slice().reverse().map((e, i) => <p key={i} className="break-words">{e}</p>)}
                            </div>
                        )}
                        {ultimos.length > 0 && (
                            <div className="text-xs text-gray-400 border-t border-gray-700 pt-2">
                                {ultimos.map(c => <p key={c.id}>{NOMES[c.tipo] || c.tipo} em {c.impressora}: {c.estado === 'pendente' ? 'esperando a loja' : c.estado === 'enviado' ? 'na loja' : c.resultado || c.estado} ({haQuanto(c.criado_em, agora)})</p>)}
                            </div>
                        )}
                    </div>
                );
            })}
        </div>
    );
};
