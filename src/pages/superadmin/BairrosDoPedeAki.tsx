import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { supabase, fetchDeliveryZones } from '../../services/supabaseService';
import { brl } from './util';

type Bairro = { id: string; nome: string; fee: number; ativo: boolean };
type Frete = { id: string; frete: number; loja: string; quando: string };
const campo = 'rounded-lg bg-gray-900 border border-gray-700 px-3 py-2 text-sm text-white';

/** Bairros e fretes das lojas com motoboy do Pede Aki (SQL 38). O frete do bairro é o que o motoboy recebe. */
export const BairrosDoPedeAki = () => {
    const [bairros, setBairros] = useState<Bairro[]>([]);
    const [lojas, setLojas] = useState<{ id: string; name: string }[]>([]);
    const [fretes, setFretes] = useState<Frete[]>([]);
    const [nome, setNome] = useState('');
    const [fee, setFee] = useState('');
    const [erro, setErro] = useState('');
    const [ocupado, setOcupado] = useState(false);

    const carregar = useCallback(async () => {
        const [b, l, e] = await Promise.all([
            supabase.from('pedeaki_bairros').select('id, nome, fee, ativo').order('nome'),
            supabase.from('stores').select('id, name').order('name'),
            supabase.from('entregas_app').select('id, order_id, store_id, frete, criada_em').eq('motivo', 'Loja entrega por conta propria').is('frete_devolvido_em', null).gt('frete', 0),
        ]);
        if (b.error) { setErro('Não deu para ler os bairros. O SQL 38 já foi rodado?'); return; }
        setBairros((b.data || []) as Bairro[]);
        setLojas(l.data || []);
        // só devolve frete de pedido pago e não cancelado
        const ids = (e.data || []).map(x => x.order_id);
        const pedidos = ids.length ? (await supabase.from('orders').select('id, status, payment_status').in('id', ids)).data || [] : [];
        const pagos = new Set(pedidos.filter(o => o.payment_status === 'pago' && o.status !== 'Cancelado').map(o => String(o.id)));
        const nomes = new Map((l.data || []).map(s => [s.id, s.name]));
        setFretes((e.data || []).filter(x => pagos.has(String(x.order_id))).map(x => ({ id: x.id, frete: Number(x.frete), loja: nomes.get(x.store_id) || 'Loja', quando: x.criada_em })));
    }, []);
    useEffect(() => { void carregar(); }, [carregar]);

    const executar = async (acao: () => PromiseLike<{ error: { message: string } | null }>) => {
        setOcupado(true); setErro('');
        const { error } = await acao();
        if (error) setErro(`Não gravou: ${error.message}`);
        await carregar();
        setOcupado(false);
        return !error;
    };

    const adicionar = async (e: FormEvent) => {
        e.preventDefault();
        const valor = Number(fee.replace(',', '.'));
        if (!nome.trim() || !fee.trim() || !(valor >= 0)) return;
        if (await executar(() => supabase.from('pedeaki_bairros').insert({ nome: nome.trim(), fee: valor }))) { setNome(''); setFee(''); }
    };

    const copiarDe = async (storeId: string) => {
        if (!storeId) return;
        const ja = new Set(bairros.map(b => b.nome.trim().toLowerCase()));
        const novos: { nome: string; fee: number }[] = [];
        for (const z of await fetchDeliveryZones(storeId)) {
            const chave = String(z.neighborhood_name).trim().toLowerCase();
            if (z.pedeaki_bairro_id || !chave || ja.has(chave)) continue;
            ja.add(chave); novos.push({ nome: String(z.neighborhood_name).trim(), fee: Number(z.fee) });
        }
        if (!novos.length) { setErro('Essa loja não tem bairro novo para copiar.'); return; }
        if (window.confirm(`Copiar ${novos.length} bairro(s) com os valores dessa loja?`)) await executar(() => supabase.from('pedeaki_bairros').insert(novos));
    };

    const mudarValor = (b: Bairro, texto: string) => {
        const valor = Number(texto.replace(',', '.'));
        if (texto.trim() && valor >= 0 && valor !== Number(b.fee)) void executar(() => supabase.from('pedeaki_bairros').update({ fee: valor }).eq('id', b.id));
    };

    return (
        <div className="bg-gray-800 rounded-xl border border-gray-700 p-5 flex flex-col gap-3">
            <div>
                <h3 className="font-bold text-white">Bairros do motoboy do Pede Aki</h3>
                <p className="text-sm text-gray-400">Vale para toda loja com entrega pelo app. O cliente paga este frete e o motoboy recebe o mesmo valor. Sem bairro ativo aqui, cada loja segue com a tabela dela.</p>
            </div>
            <form onSubmit={adicionar} className="flex flex-wrap gap-2">
                <input value={nome} onChange={e => setNome(e.target.value)} placeholder="Nome do bairro" aria-label="Nome do bairro" className={`${campo} flex-1 min-w-40`} />
                <input value={fee} onChange={e => setFee(e.target.value)} placeholder="Frete R$" inputMode="decimal" aria-label="Frete do bairro" className={`${campo} w-28`} />
                <button type="submit" disabled={ocupado} className="rounded-lg bg-orange-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-40">Adicionar</button>
                <select value="" disabled={ocupado} onChange={e => void copiarDe(e.target.value)} aria-label="Copiar bairros de uma loja" className={campo}>
                    <option value="">Copiar de uma loja...</option>
                    {lojas.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
                </select>
            </form>
            {erro && <p role="alert" className="text-sm text-red-300">{erro}</p>}
            {bairros.length > 0 && (
                <ul className="max-h-72 overflow-y-auto flex flex-col gap-1">
                    {bairros.map(b => (
                        <li key={b.id} className="flex items-center gap-2 text-sm">
                            <span className={`flex-1 min-w-0 truncate ${b.ativo ? 'text-white' : 'text-gray-500 line-through'}`}>{b.nome}</span>
                            <input key={`${b.id}-${b.fee}`} defaultValue={Number(b.fee).toFixed(2)} onBlur={e => mudarValor(b, e.target.value)} inputMode="decimal" aria-label={`Frete de ${b.nome}`} className={`${campo} w-24 py-1`} />
                            <button type="button" disabled={ocupado} onClick={() => void executar(() => supabase.from('pedeaki_bairros').update({ ativo: !b.ativo }).eq('id', b.id))} className="w-16 text-xs font-bold text-gray-300">{b.ativo ? 'Desligar' : 'Ligar'}</button>
                            <button type="button" disabled={ocupado} onClick={() => { if (window.confirm(`Excluir o bairro ${b.nome}?`)) void executar(() => supabase.from('pedeaki_bairros').delete().eq('id', b.id)); }} className="text-xs font-bold text-red-300">Excluir</button>
                        </li>
                    ))}
                </ul>
            )}
            {fretes.length > 0 && (
                <div className="border-t border-gray-700 pt-3">
                    <h4 className="text-sm font-bold text-amber-300">Fretes para devolver à loja (ela mesma entregou)</h4>
                    <ul className="mt-1 flex flex-col gap-1">
                        {fretes.map(f => (
                            <li key={f.id} className="flex items-center gap-2 text-sm text-white">
                                <span className="flex-1">{f.loja}, {new Date(f.quando).toLocaleDateString('pt-BR')}: {brl(f.frete)}</span>
                                <button type="button" disabled={ocupado} onClick={() => { if (window.confirm(`Já enviou ${brl(f.frete)} para ${f.loja}?`)) void executar(() => supabase.from('entregas_app').update({ frete_devolvido_em: new Date().toISOString() }).eq('id', f.id)); }} className="text-xs font-bold text-green-300">Já paguei</button>
                            </li>
                        ))}
                    </ul>
                </div>
            )}
        </div>
    );
};
