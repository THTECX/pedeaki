import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Lock, X } from 'lucide-react';
import { supabase } from '../services/supabaseService';
import { chaveDoAparelho } from '../utils/chaveDoAparelho';

/** PIN do cliente no Perfil (SQL 35). Protege os pontos; o uso deles no pedido ainda não está liberado. */
interface Situacao { tem_pin: boolean; pode_criar: boolean }

const MOTIVOS: Record<string, string> = {
    fraco: 'Escolha 4 números menos fáceis (nada de 1111 ou 1234).',
    errado: 'O PIN atual não confere.',
    bloqueado: 'Muitas tentativas erradas. Espere um pouco e tente de novo.',
    sem_prova: 'Este celular ainda não tem um pedido entregue ou pago neste telefone.',
    ja_existe: 'Esse telefone já tem PIN.',
    sem_pin: 'Esse telefone ainda não tem PIN.',
};

const campo = 'w-full rounded-md border border-[#E3D8C9] bg-white px-3 py-3 text-center text-[20px] font-bold tracking-[0.4em] text-[#15121A] outline-none focus:border-[#FF6A1A]';
const soNumeros = (v: string) => v.replace(/\D/g, '').slice(0, 4);

export const PinDoCliente = ({ telefone }: { telefone: string }) => {
    const [situacao, setSituacao] = useState<Situacao | null>(null);
    const [aberto, setAberto] = useState(false);
    const [atual, setAtual] = useState('');
    const [novo, setNovo] = useState('');
    const [repete, setRepete] = useState('');
    const [erro, setErro] = useState('');
    const [ocupado, setOcupado] = useState(false);

    const conferir = useCallback(async () => {
        const { data, error } = await supabase.rpc('pin_situacao', { p_phone: telefone, p_chave: chaveDoAparelho() });
        return error ? null : (data as Situacao | null);
    }, [telefone]);

    useEffect(() => {
        let vivo = true;
        setSituacao(null); setAberto(false);
        void conferir().then(s => { if (vivo) setSituacao(s); });
        return () => { vivo = false; };
    }, [conferir]);

    if (!situacao) return null; // sem o SQL 35
    const trocando = situacao.tem_pin;
    const abrir = () => { setAtual(''); setNovo(''); setRepete(''); setErro(''); setAberto(true); };

    const salvar = async (e: FormEvent) => {
        e.preventDefault();
        if (novo !== repete) { setErro('Os dois números não são iguais.'); return; }
        setOcupado(true); setErro('');
        const { data, error } = trocando
            ? await supabase.rpc('trocar_pin', { p_phone: telefone, p_atual: atual, p_novo: novo })
            : await supabase.rpc('criar_pin', { p_phone: telefone, p_pin: novo, p_chave: chaveDoAparelho() });
        setOcupado(false);
        if (error || !data?.ok) { setErro(MOTIVOS[data?.motivo] || 'Não foi possível salvar. Confira a internet e tente de novo.'); return; }
        setAberto(false);
        setSituacao({ tem_pin: true, pode_criar: false });
    };

    return (
        <div className="flex items-center gap-3 rounded-xl border border-[#4A4154] bg-[#2A2430] px-3 py-2.5">
            <Lock size={22} className="shrink-0 text-[#FF6A1A]" />
            <div className="min-w-0 flex-1">
                <p className="text-[10px] font-bold uppercase tracking-widest text-[#CFC7D6]">PIN dos seus pontos</p>
                <p className="text-[13px] leading-tight text-[#CFC7D6]">
                    {situacao.tem_pin ? 'PIN criado. Não conte para ninguém.' : situacao.pode_criar ? 'Crie 4 números para proteger seus pontos.' : 'Libera depois de um pedido feito neste celular ser entregue.'}
                </p>
            </div>
            {(situacao.tem_pin || situacao.pode_criar) && (
                <button type="button" onClick={abrir} className="shrink-0 rounded-lg bg-[#FF6A1A] px-3 py-2 text-[12px] font-bold uppercase tracking-wider text-black">
                    {situacao.tem_pin ? 'Trocar' : 'Criar'}
                </button>
            )}
            {aberto && (
                <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 px-6" onClick={() => !ocupado && setAberto(false)}>
                    <form onSubmit={salvar} onClick={e => e.stopPropagation()} className="flex w-full max-w-[340px] flex-col gap-3 rounded-2xl bg-[#F7EFE4] p-5 text-[#15121A]">
                        <div className="flex items-center justify-between">
                            <h2 className="text-[20px] font-black uppercase tracking-wide">{trocando ? 'Trocar PIN' : 'Criar PIN'}</h2>
                            <button type="button" onClick={() => setAberto(false)} aria-label="Fechar" className="p-1"><X size={20} /></button>
                        </div>
                        {trocando && (
                            <input type="password" inputMode="numeric" autoComplete="off" aria-label="PIN atual" placeholder="Atual" value={atual} onChange={e => setAtual(soNumeros(e.target.value))} className={campo} />
                        )}
                        <input type="password" inputMode="numeric" autoComplete="off" aria-label="PIN novo" placeholder="Novo" value={novo} onChange={e => setNovo(soNumeros(e.target.value))} className={campo} />
                        <input type="password" inputMode="numeric" autoComplete="off" aria-label="Repita o PIN novo" placeholder="Repita" value={repete} onChange={e => setRepete(soNumeros(e.target.value))} className={campo} />
                        {erro && <p role="alert" className="text-[12px] font-bold text-[#B3261E]">{erro}</p>}
                        <button type="submit" disabled={ocupado || novo.length !== 4 || repete.length !== 4 || (trocando && atual.length !== 4)} className="w-full rounded-lg bg-[#FF6A1A] py-3 text-[16px] font-black uppercase tracking-wider text-black disabled:opacity-50">
                            {ocupado ? 'Salvando...' : 'Salvar'}
                        </button>
                        {trocando && <p className="text-[12px] text-[#55565B]">Esqueceu o PIN? Fale com o Pede Aki.</p>}
                    </form>
                </div>
            )}
        </div>
    );
};
