import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BarraDoMotoboy } from '../components/BarraDoMotoboy';
import { tocarSom } from '../utils/somDoMotoboy';
import { Navigate, useNavigate } from 'react-router-dom';
import { lerTokenMotoboy as lerToken, guardarTokenMotoboy as guardarToken } from '../utils/motoboySessao';
import { supabase } from '../services/supabaseService';
import { ativarPushMotoboy, renovarPushMotoboySeAtivo } from '../services/pushMotoboy';
import { LeitorQr } from '../components/LeitorQr';
import { lerLink, posicaoAtual } from '../utils/qrEntrega';

/**
 * Central do motoboy do Pede Aki (/motoboy). Login por telefone e senha (cadastro feito pelo administrador).
 * Fluxo (da mais distante para a mais proxima):
 *   Previa (pedido feito, so aviso na tela) -> Pedido efetivado (a loja aceitou: ja da para ACEITAR a entrega, mesmo a caminho)
 *   -> a loja clica Pronto (coleta disponivel para todos, ou aviso so para quem ja aceitou) -> na loja o motoboy toca "Peguei o pedido"
 *   (o endereco do cliente aparece e o cliente recebe o codigo) -> entrega digitando o codigo que o cliente passou.
 * Previa e efetivado nao tocam o celular. Atualiza sozinho a cada 5 segundos; coleta disponivel e pedido pronto apitam e vibram.
 */
interface Entrega {
    id: string; status: string; frete: number; loja: string; loja_endereco?: string | null; bairro?: string | null; pronta?: boolean;
    cliente?: string; endereco?: string; referencia?: string; prazo_entregar?: string | null; pronto_previsto?: string | null;
    preparo_min?: number; disponivel_em?: string | null; tentativas?: number; bloqueada?: boolean;
}
interface Painel { ok: boolean; erro?: string; nome: string; online: boolean; ganhos_hoje: number; a_receber: number; minhas: Entrega[]; disponiveis: Entrega[]; efetivadas: Entrega[]; previas: Entrega[] }

const brl = (v: number) => `R$ ${(Number(v) || 0).toFixed(2).replace('.', ',')}`;
const hora = (iso?: string | null) => iso ? new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '--:--';
const maps = (texto: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${texto}, Tocantins, MG`)}`;
const waze = (texto: string) => `https://waze.com/ul?q=${encodeURIComponent(`${texto}, Tocantins, MG`)}&navigate=yes`;

const Contagem: React.FC<{ ate?: string | null; rotulo: string }> = ({ ate, rotulo }) => {
    const [, setT] = useState(0);
    useEffect(() => { const i = setInterval(() => setT(x => x + 1), 1000); return () => clearInterval(i); }, []);
    if (!ate) return null;
    const falta = Math.floor((new Date(ate).getTime() - Date.now()) / 1000);
    const abs = Math.abs(falta);
    const txt = `${String(Math.floor(abs / 60)).padStart(2, '0')}:${String(abs % 60).padStart(2, '0')}`;
    return <span className={`text-xs font-bold ${falta < 0 ? 'text-red-600' : 'text-gray-700'}`}>{rotulo} até {hora(ate)} ({falta < 0 ? `atrasado ${txt}` : `faltam ${txt}`})</span>;
};

export const MotoboyPage: React.FC = () => {
    const [token, setToken] = useState(lerToken());
    const navigate = useNavigate();
    const [erro, setErro] = useState('');
    const [painel, setPainel] = useState<Painel | null>(null);
    const [codigos, setCodigos] = useState<Record<string, string>>({});
    const [ocupado, setOcupado] = useState(false);
    const [lendo, setLendo] = useState(false);
    // SQL 33: sem ele a funcao nao existe e o leitor de QR nao aparece
    const [recebedores, setRecebedores] = useState<Record<string, string> | null>(null);
    const [aviso, setAviso] = useState<{ ligado: boolean; motivo?: string }>({ ligado: false });
    const vistas = useRef<Set<string>>(new Set());
    const prontasVistas = useRef<Set<string>>(new Set());
    const primeira = useRef(true);

    const [calados, setCalados] = useState<string[]>([]);
    const apitar = () => tocarSom();

    const atualizar = useCallback(async () => {
        if (!token) return;
        const { data, error } = await supabase.rpc('motoboy_painel', { p_token: token });
        if (error) { setErro('Sem conexão. Tentando de novo...'); return; }
        const p = data as Painel;
        if (!p?.ok) { guardarToken(''); setToken(''); setPainel(null); setErro(p?.erro || 'Entre de novo.'); return; }
        setErro('');
        const novas = p.disponiveis.filter(e => !vistas.current.has(e.id));
        p.disponiveis.forEach(e => vistas.current.add(e.id));
        // pedido que eu ja aceitei e a loja acabou de marcar como pronto
        const prontasNovas = p.minhas.filter(e => e.status === 'aceita' && e.pronta && !prontasVistas.current.has(e.id));
        p.minhas.forEach(e => { if (e.pronta) prontasVistas.current.add(e.id); });
        if (!primeira.current && (novas.length > 0 || prontasNovas.length > 0) && p.online) apitar();
        primeira.current = false;
        setPainel(p);
        const x = await supabase.rpc('motoboy_extras', { p_token: token });
        if (x.data?.ok) setRecebedores(x.data.recebedores || {});
    }, [token]);

    useEffect(() => {
        if (!token) return;
        atualizar();
        const i = setInterval(atualizar, 5000);
        // internet que volta ou a pessoa que volta para o aplicativo: atualiza na hora
        const agora = () => { if (document.visibilityState === 'visible') atualizar(); };
        window.addEventListener('online', agora);
        document.addEventListener('visibilitychange', agora);
        return () => { clearInterval(i); window.removeEventListener('online', agora); document.removeEventListener('visibilitychange', agora); };
    }, [token, atualizar]);

    // Enquanto houver coleta que ninguem aceitou, toca de novo a cada 20 s (ate aceitarem ou ele silenciar)
    const tocando = painel?.online ? painel.disponiveis.filter(e => !calados.includes(e.id)).map(e => e.id).join(',') : '';
    useEffect(() => {
        if (!tocando) return;
        const i = setInterval(() => tocarSom(), 20000);
        return () => clearInterval(i);
    }, [tocando]);

    // Se o aviso com a tela bloqueada ja estava ligado neste aparelho, renova o registro em silencio.
    useEffect(() => {
        if (!token) return;
        let vivo = true;
        renovarPushMotoboySeAtivo(token).then(ok => { if (vivo && ok) setAviso({ ligado: true }); });
        return () => { vivo = false; };
    }, [token]);
    const ligarAviso = async () => {
        const r = await ativarPushMotoboy(token);
        setAviso(r.ok ? { ligado: true } : { ligado: false, motivo: r.motivo });
    };

    const sair = () => { guardarToken(''); setToken(''); setPainel(null); vistas.current.clear(); prontasVistas.current.clear(); navigate('/perfil', { replace: true }); };

    const chamar = async (fn: string, args: Record<string, unknown>, sucesso?: () => void) => {
        setOcupado(true);
        const { data, error } = await supabase.rpc(fn, { p_token: token, ...args });
        setOcupado(false);
        if (error) { alert('Sem conexão. Tente de novo.'); return null; }
        if (!data?.ok) { alert(data?.erro || 'Não foi possível.'); atualizar(); return data; }
        sucesso?.(); atualizar(); return data;
    };
    const alternarOnline = async () => {
        if (!painel) return;
        const r = await chamar('motoboy_online', { p_online: !painel.online });
        if (r?.ok && !painel.online && !aviso.ligado) void ligarAviso(); // ficou online: oferece ligar o aviso
    };
    const entregar = async (e: Entrega) => {
        const codigo = (codigos[e.id] || '').trim();
        if (codigo.length !== 4) { alert('Digite os 4 números do código que o cliente passou.'); return; }
        const r = await chamar('motoboy_entregar', { p_entrega: e.id, p_codigo: codigo });
        if (r?.ok) { alert(`Entrega confirmada! Você ganhou ${brl(r.ganho)}.`); setCodigos({ ...codigos, [e.id]: '' }); }
        else if (r && !r.ok && r.restantes !== undefined && !r.bloqueada) alert(`Código incorreto. Restam ${r.restantes} tentativa(s).`);
    };
    const leu = async (texto: string) => {
        setLendo(false);
        const qr = lerLink(texto);
        if (!qr) { alert('Este não é um QR de entrega do Pede Aki.'); return; }
        const gps = await posicaoAtual();
        const r = await chamar(qr.tipo === 'retirada' ? 'motoboy_ler_retirada' : 'motoboy_ler_entrega', { p_qr: qr.token, p_gps: gps });
        if (r?.ok) alert(qr.tipo === 'retirada' ? 'Retirada confirmada. Boa entrega!' : `Entrega confirmada! Você ganhou ${brl(r.ganho)}.`);
    };
    const frustrada = async (e: Entrega) => {
        const motivo = window.prompt('O que aconteceu? (cliente não atende, recusou, endereço não existe...)');
        if (!motivo) return;
        if (!window.confirm('Registrar entrega não concluída? O suporte do Pede Aki vai decidir o resto.')) return;
        await chamar('motoboy_frustrada', { p_entrega: e.id, p_motivo: motivo });
    };

    const caixa = 'rounded-xl border border-gray-300 bg-white p-3 shadow-sm space-y-2';
    const botao = 'rounded-lg px-4 py-2.5 text-sm font-bold disabled:opacity-50 active:scale-95';

    // Ja entrou mas o painel ainda nao chegou (carregando ou sem internet): nao volta para a tela de senha.
    if (token && !painel) {
        return (
            <div className="min-h-screen bg-[#F3F3F1] text-[#1A1A1A] flex items-center justify-center p-6 text-center" style={{ fontFamily: '"Space Grotesk", sans-serif' }}>
                <div className="space-y-3">
                    <p className="text-lg font-bold text-[#1A1A1A]">Carregando suas entregas...</p>
                    {erro && <p className="text-sm text-gray-600">{erro} Assim que a internet voltar, atualiza sozinho.</p>}
                    <button onClick={atualizar} className="rounded-lg bg-[#F26B1D] px-4 py-2 text-sm font-bold text-[#1F1F1F]">Tentar agora</button>
                    <button onClick={sair} className="block w-full text-sm text-gray-500 underline">Sair</button>
                </div>
            </div>
        );
    }

    // Sem sessao: a porta do app e o Perfil (cliente, motoboy e lojista entram por la).
    if (!token) return <Navigate to="/perfil" replace />;
    if (!painel) return null;

    return (
        <div className="min-h-screen bg-[#F3F3F1] text-[#1A1A1A] pb-24" style={{ fontFamily: '"Space Grotesk", sans-serif' }}>
            <header className="sticky top-0 z-10 bg-[#F26B1D] px-4 py-3 text-[#1F1F1F]">
                <div className="mx-auto flex max-w-md items-center gap-3">
                    <div className="flex-1">
                        <p className="text-lg font-bold leading-tight">Olá, {painel.nome.split(' ')[0]}</p>
                        <p className="text-xs">Hoje {brl(painel.ganhos_hoje)} | A receber {brl(painel.a_receber)}</p>
                    </div>
                    <button onClick={alternarOnline} disabled={ocupado} className={`${botao} ${painel.online ? 'bg-green-700 text-white' : 'bg-white text-gray-700'}`}>{painel.online ? 'Online' : 'Offline'}</button>
                </div>
            </header>
            <main className="mx-auto max-w-md space-y-5 p-4">
                {erro && <p className="rounded-lg bg-yellow-100 p-2 text-sm text-yellow-900">{erro}</p>}
                {!painel.online && <p className="rounded-lg bg-white p-3 text-sm text-gray-700">Você está offline. Toque em Offline para ficar online, ouvir os avisos e aparecer para os clientes.</p>}

                {painel.online && !aviso.ligado && (
                    <div className="rounded-lg bg-white p-3 text-sm text-gray-700 space-y-2">
                        <p>Para o celular tocar quando houver coleta, mesmo com a tela bloqueada, ligue o aviso neste aparelho.</p>
                        <button onClick={ligarAviso} className={`${botao} bg-[#F26B1D] text-[#1F1F1F]`}>Ligar o aviso de coleta</button>
                        {aviso.motivo && <p className="text-xs text-red-600">{aviso.motivo}</p>}
                    </div>
                )}

                <section className="space-y-2">
                    <h2 className="text-sm font-bold uppercase tracking-wide text-gray-600">Minhas entregas</h2>
                    {painel.minhas.length === 0 && <p className="text-sm text-gray-500">Nenhuma entrega com você agora.</p>}
                    {painel.minhas.map(e => (
                        <div key={e.id} className={caixa}>
                            <div className="flex items-center justify-between">
                                <p className="font-bold text-[#1A1A1A]">{e.loja}</p>
                                <p className="text-lg font-bold text-[#D1560F]">{brl(e.frete)}</p>
                            </div>
                            {recebedores && recebedores[e.id] !== undefined && (
                                <p className="rounded-lg bg-blue-50 p-2 text-sm font-bold text-blue-900">Outra pessoa vai receber{recebedores[e.id] ? `: ${recebedores[e.id]}` : ''}. Ela tem o código.</p>
                            )}
                            {e.status === 'aceita' && (
                                <>
                                    {recebedores && e.pronta && <button disabled={ocupado} onClick={() => setLendo(true)} className={`${botao} w-full bg-[#1F1F1F] text-white`}>Ler o QR do cupom</button>}
                                    <p className="text-sm text-gray-700">Destino: {e.bairro || 'bairro a confirmar'}</p>
                                    <p className="text-sm text-gray-700">Retirar em: {e.loja_endereco || 'endereço da loja'}</p>
                                    {e.loja_endereco && <p className="flex gap-4"><a className="text-sm font-bold text-blue-700 underline" href={maps(e.loja_endereco)} target="_blank" rel="noreferrer">Abrir a loja no mapa</a><a className="text-sm font-bold text-blue-700 underline" href={waze(e.loja_endereco)} target="_blank" rel="noreferrer">Waze</a></p>}
                                    <p className={`text-sm font-bold ${e.pronta ? 'text-green-700' : 'text-gray-600'}`}>{e.pronta ? 'Pedido pronto! Pode coletar na loja.' : `Em preparo. Pronto por volta de ${hora(e.pronto_previsto)}.`}</p>
                                    <div className="flex gap-2">
                                        <button disabled={ocupado || !e.pronta} onClick={() => window.confirm('Você está na loja e pegou o pedido? O cliente será avisado e receberá o código de entrega.') && chamar('motoboy_retirei', { p_entrega: e.id })} className={`${botao} flex-1 bg-[#F26B1D] text-[#1F1F1F]`}>{e.pronta ? 'Peguei o pedido na loja' : 'Aguardando a loja ficar pronta'}</button>
                                        <button disabled={ocupado} onClick={() => window.confirm('Devolver esta entrega para outros motoboys?') && chamar('motoboy_soltar', { p_entrega: e.id })} className={`${botao} bg-gray-200 text-gray-800`}>Devolver</button>
                                    </div>
                                </>
                            )}
                            {e.status === 'retirada' && (
                                <>
                                    <p className="text-sm text-gray-700">Cliente: {e.cliente}</p>
                                    <p className="text-sm font-bold text-[#1A1A1A]">{e.endereco}</p>
                                    {e.referencia && <p className="text-sm text-gray-700">Referência: {e.referencia}</p>}
                                    {e.endereco && <p className="flex gap-4"><a className="text-sm font-bold text-blue-700 underline" href={maps(e.endereco.replace(/ - Bairro:/, ','))} target="_blank" rel="noreferrer">Abrir o destino no mapa</a><a className="text-sm font-bold text-blue-700 underline" href={waze(e.endereco.replace(/ - Bairro:/, ','))} target="_blank" rel="noreferrer">Waze</a></p>}
                                    <div><Contagem ate={e.prazo_entregar} rotulo="Entregar" /></div>
                                    <div className="rounded-lg bg-gray-50 p-2 space-y-2">
                                        <p className="text-sm font-bold text-green-700">Já pago pelo aplicativo. Não cobre nada.</p>
                                        <p className="text-xs font-semibold text-gray-600">Só peça o código ou o QR quando entregar o pedido na mão de quem vai receber.</p>
                                        {recebedores && <button disabled={ocupado || !!e.bloqueada} onClick={() => setLendo(true)} className={`${botao} w-full bg-[#1F1F1F] text-white`}>Ler o QR de quem recebe</button>}
                                        <div className="flex gap-2">
                                            <input value={codigos[e.id] || ''} onChange={ev => setCodigos({ ...codigos, [e.id]: ev.target.value.replace(/\D/g, '').slice(0, 4) })} inputMode="numeric" placeholder="Código do cliente" className="w-full rounded-lg border border-gray-300 p-2.5 text-center text-lg tracking-widest bg-white text-[#1A1A1A] placeholder:text-gray-400" disabled={!!e.bloqueada} />
                                            <button disabled={ocupado || !!e.bloqueada} onClick={() => entregar(e)} className={`${botao} bg-green-700 text-white`}>Entregar</button>
                                        </div>
                                        {e.bloqueada && <p className="text-xs font-bold text-red-600">Código bloqueado por erros. Fale com o suporte.</p>}
                                    </div>
                                    <div className="flex gap-2">
                                        <button disabled={ocupado} onClick={() => chamar('motoboy_cheguei', { p_entrega: e.id })} className={`${botao} flex-1 bg-gray-200 text-gray-800`}>Cheguei ao destino</button>
                                        <button disabled={ocupado} onClick={() => frustrada(e)} className={`${botao} flex-1 bg-gray-200 text-gray-800`}>Não recebeu</button>
                                    </div>
                                </>
                            )}
                        </div>
                    ))}
                </section>

                <section className="space-y-2">
                    <h2 className="text-sm font-bold uppercase tracking-wide text-gray-600">Coleta disponível (pedido pronto)</h2>
                    {tocando && <button onClick={() => setCalados(painel.disponiveis.map(e => e.id))} className={`${botao} w-full bg-gray-200 text-gray-800`}>Silenciar o aviso</button>}
                    {painel.disponiveis.length === 0 && <p className="text-sm text-gray-500">{painel.online ? 'Nenhuma coleta pronta agora. Fique atento.' : 'Fique online para ver e aceitar entregas.'}</p>}
                    {painel.disponiveis.map(e => (
                        <div key={e.id} className={`${caixa} border-[#F26B1D] border-2`}>
                            <div className="flex items-center justify-between">
                                <p className="font-bold text-[#1A1A1A]">{e.loja}</p>
                                <p className="text-lg font-bold text-[#D1560F]">{brl(e.frete)}</p>
                            </div>
                            <p className="text-sm text-gray-700">Destino: {e.bairro || 'bairro a confirmar'}</p>
                            <p className="text-sm text-gray-700">Retirar em: {e.loja_endereco || 'endereço da loja'}</p>
                            {e.loja_endereco && <p className="flex gap-4"><a className="text-sm font-bold text-blue-700 underline" href={maps(e.loja_endereco)} target="_blank" rel="noreferrer">Abrir a loja no mapa</a><a className="text-sm font-bold text-blue-700 underline" href={waze(e.loja_endereco)} target="_blank" rel="noreferrer">Waze</a></p>}
                            <p className="text-xs text-gray-500">Pedido pronto desde {hora(e.disponivel_em)}.</p>
                            <button disabled={ocupado || !painel.online} onClick={() => chamar('motoboy_aceitar', { p_entrega: e.id })} className={`${botao} w-full bg-[#F26B1D] text-[#1F1F1F]`}>Aceitar esta entrega</button>
                        </div>
                    ))}
                </section>

                {painel.efetivadas.length > 0 && (
                    <section className="space-y-2">
                        <h2 className="text-sm font-bold uppercase tracking-wide text-gray-600">Pedido efetivado (em preparo)</h2>
                        {painel.efetivadas.map(e => (
                            <div key={e.id} className="rounded-xl border border-gray-300 bg-white p-3 space-y-2">
                                <div className="flex items-center justify-between"><p className="font-bold text-gray-800">{e.loja}</p><p className="font-bold text-[#D1560F]">{brl(e.frete)}</p></div>
                                <p className="text-sm text-gray-600">A loja aceitou e está preparando. Destino: {e.bairro || 'a confirmar'}. Pronto por volta de {hora(e.pronto_previsto)}. Você já pode aceitar e ir para a loja.</p>
                                <button disabled={ocupado || !painel.online} onClick={() => chamar('motoboy_aceitar', { p_entrega: e.id })} className={`${botao} w-full bg-[#F26B1D] text-[#1F1F1F]`}>Aceitar esta entrega</button>
                            </div>
                        ))}
                    </section>
                )}

                {painel.previas.length > 0 && (
                    <section className="space-y-2">
                        <h2 className="text-sm font-bold uppercase tracking-wide text-gray-600">Prévia</h2>
                        {painel.previas.map(e => (
                            <div key={e.id} className="rounded-xl border border-dashed border-gray-300 bg-gray-100 p-3">
                                <div className="flex items-center justify-between"><p className="font-bold text-gray-700">{e.loja}</p><p className="font-bold text-gray-600">{brl(e.frete)}</p></div>
                                <p className="text-sm text-gray-500">Destino: {e.bairro || 'a confirmar'}. Preparo costuma levar cerca de {e.preparo_min || 20} min. Ainda falta o pagamento e a loja aceitar; não é certo. Se puder, fique perto.</p>
                            </div>
                        ))}
                    </section>
                )}

                {recebedores && <p className="text-center text-xs text-gray-500">Ao ler um QR, o app registra onde você está, como prova da retirada ou da entrega. <a href="/privacidade" target="_blank" rel="noreferrer" className="underline">Política de Privacidade</a></p>}
                <button onClick={sair} className="w-full text-center text-sm text-gray-500 underline">Sair</button>
            </main>
            <BarraDoMotoboy ativo="entregas" />
            {lendo && <LeitorQr onLer={leu} onFechar={() => setLendo(false)} />}
        </div>
    );
};

export default MotoboyPage;
