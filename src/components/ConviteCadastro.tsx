import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { UserPlus } from 'lucide-react';
import { supabase } from '../services/supabaseService';
import { lerSessaoCliente } from '../utils/sessaoCliente';

/** Convite na loja para quem ainda não entrou. Pedir continua sem cadastro; só aparece com o login ligado (SQL 37). */
export const ConviteCadastro = () => {
    const [mostrar, setMostrar] = useState(false);
    useEffect(() => {
        if (lerSessaoCliente()) return;
        let vivo = true;
        void supabase.rpc('pede_aki_contato').then(({ data }) => { if (vivo && data?.cadastro_ligado) setMostrar(true); });
        return () => { vivo = false; };
    }, []);
    if (!mostrar) return null;
    return (
        <Link to="/perfil" className="mx-4 my-2 flex items-center gap-3 rounded-xl border border-[#4A4154] bg-[#2A2430] px-3 py-2.5 text-[#F7EFE4]">
            <UserPlus size={20} className="shrink-0 text-[#FF6A1A]" />
            <span className="text-[13px] leading-tight"><b>Crie seu perfil.</b> Seus dados ficam salvos e o próximo pedido sai mais rápido.</span>
        </Link>
    );
};
