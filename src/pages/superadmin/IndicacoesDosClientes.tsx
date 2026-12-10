import { useEffect, useState } from 'react';
import { supabase } from '../../services/supabaseService';
import { telefoneBonito } from '../../utils/telefoneCliente';

interface Linha { nome: string | null; telefone: string; codigo: string; indicados: number; confirmados: number }

/** Quem mais traz gente (SQL 34). Serve de base para decidir a recompensa. */
export const IndicacoesDosClientes = () => {
    const [linhas, setLinhas] = useState<Linha[] | null>(null);
    useEffect(() => { void supabase.rpc('indicacoes_clientes').then(({ data }) => { if (Array.isArray(data)) setLinhas(data as Linha[]); }); }, []);
    if (!linhas) return null;
    return (
        <section className="space-y-2 rounded-xl border border-gray-700 p-4">
            <h2 className="font-bold text-white">Indicações dos clientes</h2>
            <p className="text-xs text-gray-500">Só contagem, sem recompensa por enquanto. "Confirmado" é o amigo que já teve um pedido pago e entregue.</p>
            {linhas.length === 0 && <p className="text-sm text-gray-500">Nenhuma indicação ainda.</p>}
            {linhas.map(l => (
                <div key={l.codigo} className="flex flex-wrap items-center gap-3 rounded-lg bg-gray-800 p-3 text-sm">
                    <span className="font-bold text-white">{l.nome || 'Cliente'}</span>
                    <span className="text-gray-400">{telefoneBonito(l.telefone)}</span>
                    <span className="text-xs text-gray-500">{l.codigo}</span>
                    <span className="flex-1" />
                    <span className="text-xs text-gray-300">{l.indicados} indicado(s)</span>
                    <span className="text-xs font-bold text-green-300">{l.confirmados} confirmado(s)</span>
                </div>
            ))}
        </section>
    );
};
