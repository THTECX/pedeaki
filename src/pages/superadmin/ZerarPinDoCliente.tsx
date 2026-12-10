import { useState, type FormEvent } from 'react';
import { supabase } from '../../services/supabaseService';

/** PIN do cliente (SQL 37): apaga o PIN e as sessões dele; ele cria outro pelo Perfil. Confirme antes que é a própria pessoa. */
export const ZerarPinDoCliente = () => {
    const [telefone, setTelefone] = useState('');
    const [resposta, setResposta] = useState('');

    const zerar = async (e: FormEvent) => {
        e.preventDefault();
        if (!window.confirm(`Apagar o PIN do telefone ${telefone}? Confirme antes que é a própria pessoa pedindo.`)) return;
        const { data, error } = await supabase.rpc('apagar_pin_cliente', { p_phone: telefone });
        setResposta(error ? 'Não deu certo. O SQL 37 já foi rodado?' : data ? 'PIN apagado. O cliente já pode criar outro.' : 'Esse telefone não tem PIN.');
        if (!error) setTelefone('');
    };

    return (
        <form onSubmit={zerar} className="bg-gray-800 rounded-xl border border-gray-700 p-4 flex flex-col gap-2">
            <h3 className="font-bold text-white">Cliente esqueceu o PIN</h3>
            <div className="flex gap-2">
                <input value={telefone} onChange={e => { setTelefone(e.target.value); setResposta(''); }} placeholder="Telefone com DDD" inputMode="tel" aria-label="Telefone do cliente"
                    className="flex-1 min-w-0 rounded-lg bg-gray-900 border border-gray-700 px-3 py-2 text-sm text-white" />
                <button type="submit" disabled={telefone.replace(/\D/g, '').length < 10} className="rounded-lg bg-gray-700 px-3 py-2 text-sm font-bold text-white disabled:opacity-40">Apagar PIN</button>
            </div>
            {resposta && <p className="text-sm text-gray-300">{resposta}</p>}
        </form>
    );
};
