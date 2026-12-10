import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { supabase } from '../services/supabaseService';
import { lerTokenMotoboy } from '../utils/motoboySessao';
import { posicaoAtual } from '../utils/qrEntrega';

/** /r/CODIGO e /e/CODIGO: QR lido com a câmera comum do celular. Só o motoboy certo, já logado, conclui. */
const QrMotoboyPage = ({ tipo }: { tipo: 'retirada' | 'entrega' }) => {
    const { token: qr } = useParams();
    const navigate = useNavigate();
    const [sessao] = useState(lerTokenMotoboy());
    const [texto, setTexto] = useState('Conferindo...');
    useEffect(() => {
        if (!sessao) return;
        void (async () => {
            const gps = await posicaoAtual();
            const { data, error } = await supabase.rpc(tipo === 'retirada' ? 'motoboy_ler_retirada' : 'motoboy_ler_entrega', { p_token: sessao, p_qr: qr, p_gps: gps });
            if (error) setTexto('Sem conexão. Leia o QR de novo.');
            else if (!data?.ok) setTexto(data?.erro || 'Não foi possível.');
            else setTexto(tipo === 'retirada' ? 'Retirada confirmada. Boa entrega!' : 'Entrega confirmada!');
        })();
    }, [sessao, qr, tipo]);
    return (
        <div className="flex min-h-screen items-center justify-center bg-[#F3F3F1] p-6 text-center text-gray-900" style={{ fontFamily: '"Space Grotesk", sans-serif' }}>
            <div className="max-w-xs space-y-4">
                <p className="text-lg font-bold">{sessao ? texto : 'Este QR é para o motoboy do Pede Aki.'}</p>
                {!sessao && <p className="text-sm text-gray-600">Se você é o motoboy, entre no Perfil e leia o QR pela Central de entregas.</p>}
                <button onClick={() => navigate(sessao ? '/motoboy' : '/perfil')} className="rounded-lg bg-[#F26B1D] px-5 py-2.5 text-sm font-bold">{sessao ? 'Ir para a central' : 'Ir para o Perfil'}</button>
            </div>
        </div>
    );
};

export default QrMotoboyPage;
