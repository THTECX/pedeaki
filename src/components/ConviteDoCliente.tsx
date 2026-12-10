import { useEffect, useState } from 'react';
import { Users } from 'lucide-react';
import { supabase } from '../services/supabaseService';
import { linkDeIndicacao } from '../utils/indicacao';

/** Convite do cliente no Perfil (SQL 34). Por enquanto só conta os amigos: não promete recompensa. */
interface Convite { codigo: string; indicados: number; confirmados: number }

export const ConviteDoCliente = ({ telefone }: { telefone: string }) => {
    const [convite, setConvite] = useState<Convite | null>(null);
    useEffect(() => {
        let vivo = true;
        setConvite(null);
        void supabase.rpc('meu_codigo_indicacao', { p_phone: telefone }).then(({ data }) => { if (vivo && data?.ok) setConvite(data as Convite); });
        return () => { vivo = false; };
    }, [telefone]);
    if (!convite) return null; // sem pedido ainda, ou sem o SQL 34
    const mensagem = `Oi! Já conhece o Pede Aki? É o app das lojas de Tocantins, com entrega na sua porta. Pede por este link: ${linkDeIndicacao(convite.codigo)}`;
    const contagem = convite.indicados === 0 ? 'Chame um amigo para o Pede Aki'
        : `${convite.indicados} ${convite.indicados === 1 ? 'amigo chegou' : 'amigos chegaram'} · ${convite.confirmados} já ${convite.confirmados === 1 ? 'recebeu' : 'receberam'}`;
    return (
        <div className="flex items-center gap-3 rounded-xl border border-[#4A4154] bg-[#2A2430] px-3 py-2.5">
            <Users size={22} className="shrink-0 text-[#FF6A1A]" />
            <div className="min-w-0 flex-1">
                <p className="text-[10px] font-bold uppercase tracking-widest text-[#CFC7D6]">Convide um amigo</p>
                <p className="text-[13px] leading-tight text-[#CFC7D6]">{contagem}</p>
            </div>
            <a href={`https://wa.me/?text=${encodeURIComponent(mensagem)}`} target="_blank" rel="noreferrer"
                className="shrink-0 rounded-lg bg-[#FF6A1A] px-3 py-2 text-[12px] font-bold uppercase tracking-wider text-black">Convidar</a>
        </div>
    );
};
