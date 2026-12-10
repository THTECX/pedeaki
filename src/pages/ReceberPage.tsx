import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { supabase } from '../services/supabaseService';
import { QrDaEntrega } from '../components/QrDaEntrega';

/** /receber/LINK: quem vai receber o pedido de outra pessoa. Sem endereço, telefone nem preço. */
interface Info { ok: boolean; status?: string; loja?: string; motoboy?: string | null; nome?: string | null; codigo?: string | null; bloqueada?: boolean }
const TEXTO: Record<string, string> = {
    prevista: 'Pedido pago. Aguardando a loja aceitar.',
    efetivada: 'A loja está preparando o pedido.',
    disponivel: 'Pedido pronto. Chamando um motoboy.',
    aceita: 'Um motoboy vai coletar o pedido.',
    retirada: 'O pedido está a caminho.',
    entregue: 'Pedido entregue.',
    cancelada: 'Esta entrega foi cancelada. Fale com quem fez o pedido.',
    frustrada: 'A entrega não foi concluída. Fale com quem fez o pedido.',
};

const ReceberPage = () => {
    const { token } = useParams();
    const [info, setInfo] = useState<Info | null>(null);
    const [erro, setErro] = useState('');
    const [verQr, setVerQr] = useState(false);
    useEffect(() => {
        let vivo = true;
        const conferir = async () => {
            const { data, error } = await supabase.rpc('receber_ver', { p_link: token });
            if (!vivo) return;
            if (error) { setErro('Sem conexão. Tentando de novo...'); return; }
            setErro(''); setInfo(data as Info);
        };
        void conferir();
        const t = setInterval(conferir, 10000);
        return () => { vivo = false; clearInterval(t); };
    }, [token]);

    return (
        <div className="flex min-h-screen justify-center bg-[#F3F3F1] p-4 text-gray-900" style={{ fontFamily: '"Space Grotesk", sans-serif' }}>
            <div className="w-full max-w-sm space-y-3 pt-6 text-center">
                <p className="text-sm font-bold text-[#D1560F]">Pede Aki</p>
                {erro && <p className="rounded-lg bg-yellow-100 p-2 text-sm text-yellow-900">{erro}</p>}
                {info && !info.ok && <p className="text-lg font-bold">Link não encontrado.</p>}
                {info?.ok && (
                    <>
                        <h1 className="text-xl font-bold">{info.nome ? `${info.nome}, tem` : 'Tem'} um pedido para você receber</h1>
                        <p className="text-sm text-gray-600">{info.loja}</p>
                        <p className="rounded-xl bg-white p-3 text-sm font-semibold">{TEXTO[info.status || ''] || 'Pedido em andamento.'}{info.motoboy && ['aceita', 'retirada'].includes(info.status || '') ? ` Motoboy: ${info.motoboy}.` : ''}</p>
                        {info.codigo ? (
                            <div className="space-y-3 rounded-xl border-2 border-[#F26B1D] bg-white p-4">
                                <p className="text-xs font-bold uppercase text-gray-500">Código de entrega</p>
                                <p className="text-4xl font-black tracking-[0.3em] text-[#D1560F]">{info.codigo}</p>
                                <p className="text-xs font-semibold">Só passe o código quando o pedido estiver na sua mão. Ele já está pago.</p>
                                {verQr
                                    ? <QrDaEntrega buscar={() => supabase.rpc('receber_qr', { p_link: token })} />
                                    : <button onClick={() => setVerQr(true)} className="w-full rounded-lg bg-[#F26B1D] p-2.5 text-sm font-bold">Mostrar QR para o motoboy</button>}
                                {info.bloqueada && <p className="text-xs font-bold text-red-600">Código bloqueado. Fale com quem fez o pedido.</p>}
                            </div>
                        ) : !['entregue', 'cancelada', 'frustrada'].includes(info.status || '') && <p className="text-xs text-gray-500">O código aparece aqui quando o motoboy coletar o pedido. Deixe esta página aberta ou volte pelo mesmo link.</p>}
                    </>
                )}
            </div>
        </div>
    );
};

export default ReceberPage;
