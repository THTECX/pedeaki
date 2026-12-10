import { useEffect, useState } from 'react';
import { Star } from 'lucide-react';
import { supabase } from '../services/supabaseService';
import { QrDaEntrega } from './QrDaEntrega';
import { linkRecebedor } from '../utils/qrEntrega';

/**
 * Andamento e codigo de entrega do cliente. Aparece depois que o PIX confirma, em pedido de Entrega feita pelo motoboy do Pede Aki, e
 * fica na tela (guardado no aparelho) ate a entrega acabar. O CODIGO so aparece quando o motoboy coleta o pedido na loja
 * ("coletado, em rota de entrega"); so o cliente ve o codigo e o motoboy digita no aplicativo dele.
 */
const CHAVE = 'pedeaki_pedido_ativo';
export interface PedidoAtivo { orderId: string; phone: string; storeId: string }

export const guardarPedidoAtivo = (p: PedidoAtivo) => { try { localStorage.setItem(CHAVE, JSON.stringify(p)); } catch { /* sem armazenamento: o codigo so aparece na confirmacao */ } };
const limpar = () => { try { localStorage.removeItem(CHAVE); } catch { /* tudo bem */ } };
const ler = (): PedidoAtivo | null => { try { const b = localStorage.getItem(CHAVE); return b ? JSON.parse(b) as PedidoAtivo : null; } catch { return null; } };

interface Info { tem_entrega: boolean; status?: string; codigo?: string | null; motoboy?: string | null; bloqueada?: boolean; pronta?: boolean; avaliada?: boolean; qr?: boolean; recebedor?: string | null }
const TEXTO: Record<string, string> = {
    prevista: 'Pagamento recebido. Aguardando a loja aceitar o pedido.',
    efetivada: 'A loja aceitou e está preparando o seu pedido.',
    disponivel: 'Pedido em fila de coleta. Estamos chamando um motoboy.',
    aceita: 'Um motoboy já aceitou e vai coletar o seu pedido.',
    retirada: 'Pedido coletado, em rota de entrega.',
};

// Estrelas depois da entrega (SQL 32). Cores fixas do Pede Aki: tambem aparece no Perfil, fora do tema da loja.
const Avaliar = ({ pedido, motoboy, fechar }: { pedido: PedidoAtivo; motoboy?: string | null; fechar: () => void }) => {
    const [nota, setNota] = useState(0);
    const [comentario, setComentario] = useState('');
    const [estado, setEstado] = useState<'' | 'enviando' | 'feito'>('');
    const [erro, setErro] = useState('');
    const enviar = async () => {
        setEstado('enviando'); setErro('');
        const { data, error } = await supabase.rpc('motoboy_avaliar', { p_order: pedido.orderId, p_phone: pedido.phone, p_nota: nota, p_comentario: comentario });
        if (error) { setEstado(''); setErro('Sem conexão. Tente de novo.'); return; }
        if (!data?.ok) { setEstado(''); setErro(data?.erro || 'Não foi possível avaliar.'); return; }
        limpar(); setEstado('feito'); setTimeout(fechar, 2500);
    };
    return (
        <div className="fixed bottom-4 left-1/2 z-[64] w-[92%] max-w-sm -translate-x-1/2 rounded-2xl border-2 border-[#FF6A1A] bg-white p-4 text-center text-gray-900 shadow-2xl">
            {estado === 'feito' ? <p className="font-bold">Obrigado pela avaliação!</p> : (
                <>
                    <p className="font-bold">Como foi a entrega{motoboy ? ` de ${motoboy.split(' ')[0]}` : ''}?</p>
                    <div className="my-2 flex justify-center gap-1">
                        {[1, 2, 3, 4, 5].map(n => (
                            <button key={n} type="button" onClick={() => setNota(n)} aria-label={`${n} de 5 estrelas`} aria-pressed={nota === n} className="p-1">
                                <Star size={32} className={n <= nota ? 'fill-[#FF6A1A] text-[#FF6A1A]' : 'text-gray-300'} />
                            </button>
                        ))}
                    </div>
                    {nota > 0 && <textarea value={comentario} onChange={e => setComentario(e.target.value)} maxLength={300} rows={2} placeholder="Quer contar algo? (só o Pede Aki lê)" className="mb-2 w-full rounded-lg border border-gray-300 bg-white p-2 text-sm text-gray-900" />}
                    {erro && <p className="mb-2 text-xs font-bold text-red-700">{erro}</p>}
                    {nota > 0 && <button type="button" onClick={enviar} disabled={estado === 'enviando'} className="w-full rounded-lg bg-[#FF6A1A] p-2 text-sm font-bold text-white disabled:opacity-60">{estado === 'enviando' ? 'Enviando...' : 'Enviar avaliação'}</button>}
                    <button type="button" onClick={() => { limpar(); fechar(); }} className="mt-2 text-xs text-gray-500 underline">Agora não</button>
                </>
            )}
        </div>
    );
};

// Quem comprou manda para quem vai receber um link com o codigo e o QR (SQL 33).
const OutraPessoa = ({ pedido, nomeSalvo }: { pedido: PedidoAtivo; nomeSalvo?: string | null }) => {
    const [aberto, setAberto] = useState(false);
    const [nome, setNome] = useState(nomeSalvo || '');
    const [link, setLink] = useState('');
    const [erro, setErro] = useState('');
    const gerar = async () => {
        setErro('');
        const { data, error } = await supabase.rpc('cliente_link_recebedor', { p_order: pedido.orderId, p_phone: pedido.phone, p_nome: nome });
        if (error || !data?.ok) { setErro(data?.erro || 'Sem conexão. Tente de novo.'); return; }
        setLink(linkRecebedor(data.link));
    };
    if (!aberto) return <button type="button" onClick={() => setAberto(true)} className="mt-2 w-full text-center text-xs font-bold underline">Outra pessoa vai receber?</button>;
    const mensagem = `Oi${nome ? `, ${nome}` : ''}! Tem um pedido para você receber. O código para o motoboy aparece neste link: ${link}`;
    return (
        <div className="mt-2 space-y-2">
            {link ? (
                <a href={`https://wa.me/?text=${encodeURIComponent(mensagem)}`} target="_blank" rel="noreferrer" className="block rounded-lg bg-green-600 p-2 text-center text-sm font-bold text-white">Enviar pelo WhatsApp</a>
            ) : (
                <>
                    <input value={nome} onChange={e => setNome(e.target.value)} maxLength={60} placeholder="Nome de quem vai receber" className="w-full rounded-lg border border-gray-300 bg-white p-2 text-sm text-gray-900" />
                    <button type="button" onClick={gerar} className="w-full rounded-lg bg-primary p-2 text-sm font-bold text-background">Gerar o link</button>
                </>
            )}
            {erro && <p className="text-center text-xs font-bold text-red-600">{erro}</p>}
        </div>
    );
};

/** Sem storeId (tela de Perfil) mostra so o pedido de avaliacao, de qualquer loja. */
export const CodigoEntregaPill = ({ storeId }: { storeId?: string }) => {
    const [pedido, setPedido] = useState<PedidoAtivo | null>(() => { const p = ler(); return p && (!storeId || p.storeId === storeId) ? p : null; });
    const [info, setInfo] = useState<Info | null>(null);
    const [aberto, setAberto] = useState(true);
    const [verQr, setVerQr] = useState(false);

    useEffect(() => {
        // outro pedido pode ter sido guardado depois (acabou de pagar): confere a cada ciclo
        let vivo = true;
        const conferir = async () => {
            const atual = ler();
            if (!atual || (storeId && atual.storeId !== storeId)) { if (vivo) { setPedido(null); setInfo(null); } return; }
            if (vivo) setPedido(atual);
            try {
                const { data } = await supabase.rpc('pedido_entrega', { p_order: atual.orderId, p_phone: atual.phone });
                if (!vivo) return;
                const i = data as Info | null;
                // entregue e ainda sem nota fica guardado para avaliar (sem o SQL 32 o campo nao vem e limpa como antes)
                const acabou = !i?.status || ['cancelada', 'frustrada'].includes(i.status) || (i.status === 'entregue' && i.avaliada !== false);
                if (!i || !i.tem_entrega || acabou) { limpar(); setPedido(null); setInfo(null); return; }
                setInfo(i);
            } catch { /* tenta de novo no proximo ciclo */ }
        };
        conferir();
        const t = setInterval(conferir, 8000);
        return () => { vivo = false; clearInterval(t); };
    }, [storeId]);

    if (!pedido || !info) return null;
    if (info.status === 'entregue') return <Avaliar key={pedido.orderId} pedido={pedido} motoboy={info.motoboy} fechar={() => { setPedido(null); setInfo(null); }} />;
    if (!storeId) return null;
    if (!info.codigo) {
        return (
            <div className="fixed bottom-4 left-1/2 z-[64] w-[92%] max-w-sm -translate-x-1/2 rounded-2xl border border-primary bg-surface px-4 py-3 text-text-light shadow-xl">
                <p className="text-xs font-bold uppercase tracking-wide text-text-dark">Seu pedido</p>
                <p className="text-sm font-semibold">{info.status === 'aceita' && info.pronta ? 'Pedido pronto, aguardando o motoboy coletar.' : (TEXTO[info.status || ''] || 'Pedido em andamento.')}</p>
                <p className="text-xs text-text-dark">O código para o motoboy aparece aqui quando ele coletar o pedido na loja.</p>
                {info.qr && <OutraPessoa key={pedido.orderId} pedido={pedido} nomeSalvo={info.recebedor} />}
            </div>
        );
    }
    if (!aberto) {
        return <button onClick={() => setAberto(true)} className="fixed bottom-4 right-4 z-[64] rounded-full bg-primary px-4 py-2 text-sm font-bold text-background shadow-lg">Código de entrega</button>;
    }
    return (
        <div className="fixed bottom-4 left-1/2 z-[64] w-[92%] max-w-sm -translate-x-1/2 rounded-2xl border-2 border-primary bg-surface p-4 text-text-light shadow-2xl max-h-[85vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-2">
                <p className="text-xs font-bold uppercase tracking-wide text-text-dark">Seu código de entrega</p>
                <button onClick={() => setAberto(false)} className="text-xs text-text-dark underline">minimizar</button>
            </div>
            <p className="my-1 text-center text-4xl font-black tracking-[0.3em] text-primary">{info.codigo}</p>
            <p className="text-center text-xs font-semibold">Só passe este código ao motoboy quando receber o pedido na sua mão.</p>
            <p className="mt-2 text-center text-xs text-text-dark">{info.bloqueada ? 'Código bloqueado. O suporte do Pede Aki vai gerar um novo.' : (TEXTO[info.status || ''] || '')}{info.motoboy ? ` Motoboy: ${info.motoboy}.` : ''}</p>
            {info.qr && (
                <>
                    <div className="mt-2">
                        {verQr
                            ? <QrDaEntrega buscar={() => supabase.rpc('cliente_qr_entrega', { p_order: pedido.orderId, p_phone: pedido.phone })} />
                            : <button type="button" onClick={() => setVerQr(true)} className="w-full rounded-lg bg-primary p-2 text-sm font-bold text-background">Mostrar QR para o motoboy</button>}
                    </div>
                    <OutraPessoa key={pedido.orderId} pedido={pedido} nomeSalvo={info.recebedor} />
                </>
            )}
        </div>
    );
};
