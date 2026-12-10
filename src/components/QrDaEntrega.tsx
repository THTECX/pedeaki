import { useEffect, useState } from 'react';
import { QrImagem } from './QrImagem';
import { linkEntrega } from '../utils/qrEntrega';

/** QR que o motoboy lê na entrega. Vale 1 minuto: a tela vai buscando o atual enquanto estiver aberta. */
export const QrDaEntrega = ({ buscar }: { buscar: () => PromiseLike<{ data: any; error: any }> }) => {
    const [token, setToken] = useState('');
    const [erro, setErro] = useState('');
    useEffect(() => {
        let vivo = true;
        const atualizar = async () => {
            const { data, error } = await buscar();
            if (!vivo) return;
            if (error || !data?.ok) { setToken(''); setErro(data?.erro || 'Sem conexão. Use o código.'); return; }
            setErro(''); setToken(data.token);
        };
        void atualizar();
        const t = setInterval(atualizar, 15000);
        return () => { vivo = false; clearInterval(t); };
    }, []); // eslint-disable-line react-hooks/exhaustive-deps
    if (erro) return <p className="text-center text-xs font-bold text-red-600">{erro}</p>;
    return token ? <QrImagem texto={linkEntrega(token)} tamanho={200} /> : <p className="text-center text-xs">Gerando o QR...</p>;
};
