import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { supabase } from '../services/supabaseService';
import { chaveDoAparelho } from '../utils/chaveDoAparelho';
import { guardarSessaoCliente } from '../utils/sessaoCliente';

/**
 * Entrada no perfil do cliente (SQL 37). Quem tem conta digita o PIN. Quem não tem (ou esqueceu) escolhe um e confirma
 * MANDANDO um código pelo próprio WhatsApp: é o número que enviou que prova de quem é o telefone.
 */
const MOTIVOS: Record<string, string> = {
    errado: 'PIN errado.',
    bloqueado: 'Muitas tentativas erradas. Espere um pouco, ou use "Esqueci o PIN".',
    sem_pin: 'Esse telefone ainda não tem PIN.',
    fraco: 'Escolha 4 números menos fáceis (nada de 1111 ou 1234).',
    muitas: 'Muitos pedidos de confirmação. Tente de novo daqui a uma hora.',
    desligado: 'O cadastro está desligado no momento.',
    telefone: 'Confira o telefone com DDD.',
};
const campo = 'w-full rounded-md border border-[#E3D8C9] bg-white px-3 py-3 text-center text-[20px] font-bold tracking-[0.4em] text-[#15121A] outline-none focus:border-[#FF6A1A]';
const principal = 'w-full rounded-lg bg-[#FF6A1A] py-3 text-center text-[15px] font-black uppercase tracking-wider text-black disabled:opacity-50';
const soNumeros = (v: string) => v.replace(/\D/g, '').slice(0, 4);

interface Props { telefone: string; temConta: boolean; suporte?: string | null; onEntrou: () => void; onVoltar: () => void; rotuloVoltar?: string }

export const LoginDoCliente = ({ telefone, temConta, suporte, onEntrou, onVoltar, rotuloVoltar = 'Usar outro telefone' }: Props) => {
    const [modo, setModo] = useState<'entrar' | 'criar'>(temConta ? 'entrar' : 'criar');
    const [pin, setPin] = useState('');
    const [repete, setRepete] = useState('');
    const [erro, setErro] = useState('');
    const [ocupado, setOcupado] = useState(false);
    const [espera, setEspera] = useState<{ codigo: string; numero: string } | null>(null);

    const entrar = useCallback((token: string) => { guardarSessaoCliente(token); onEntrou(); }, [onEntrou]);

    // Esperando a mensagem: confere a cada 3 s e assim que o cliente volta do WhatsApp
    useEffect(() => {
        if (!espera) return;
        let vivo = true;
        const conferir = async () => {
            const { data } = await supabase.rpc('confirmacao_situacao', { p_codigo: espera.codigo, p_chave: chaveDoAparelho() });
            if (!vivo) return;
            if (data?.estado === 'confirmado') { vivo = false; entrar(data.token); }
            else if (data?.estado === 'expirado') { setEspera(null); setErro('O código venceu. Peça outro.'); }
        };
        const i = setInterval(conferir, 3000);
        const voltou = () => { if (document.visibilityState === 'visible') void conferir(); };
        document.addEventListener('visibilitychange', voltou);
        return () => { vivo = false; clearInterval(i); document.removeEventListener('visibilitychange', voltou); };
    }, [espera, entrar]);

    const enviar = async (e: FormEvent) => {
        e.preventDefault();
        if (modo === 'criar' && pin !== repete) { setErro('Os dois números não são iguais.'); return; }
        setOcupado(true); setErro('');
        const { data, error } = modo === 'entrar'
            ? await supabase.rpc('login_entrar', { p_phone: telefone, p_pin: pin })
            : await supabase.rpc('confirmacao_pedir', { p_phone: telefone, p_pin: pin, p_chave: chaveDoAparelho() });
        setOcupado(false);
        if (error || !data?.ok) { setErro(MOTIVOS[data?.motivo] || 'Não foi possível. Confira a internet e tente de novo.'); return; }
        if (modo === 'entrar') entrar(data.token);
        else setEspera({ codigo: data.codigo, numero: data.numero });
    };
    const trocarModo = (m: 'entrar' | 'criar') => { setModo(m); setPin(''); setRepete(''); setErro(''); };

    return (
        <div className="flex flex-col gap-2.5 rounded-xl border-2 border-[#F7EFE4] bg-[#F7EFE4] p-4 text-[#15121A]">
            {espera ? (
                <>
                    <h1 className="text-[22px] font-black uppercase leading-none">Confirme no WhatsApp</h1>
                    <p className="text-[13px] leading-snug text-[#55565B]">Toque no botão e envie a mensagem como ela está, <b>do seu número</b>. Depois volte para cá: o app entra sozinho.</p>
                    <a className={principal} target="_blank" rel="noreferrer"
                        href={`https://wa.me/${espera.numero}?text=${encodeURIComponent(`Quero criar meu PIN no Pede Aki. Código ${espera.codigo}`)}`}>Confirmar no WhatsApp</a>
                    <p role="status" className="text-center text-[12px] text-[#55565B]">Esperando a sua mensagem ({espera.codigo})...</p>
                    <button type="button" onClick={() => setEspera(null)} className="text-[12px] text-[#55565B] underline">Cancelar</button>
                </>
            ) : (
                <form onSubmit={enviar} className="flex flex-col gap-2.5">
                    <h1 className="text-[22px] font-black uppercase leading-none">{modo === 'entrar' ? 'Digite seu PIN' : 'Crie seu PIN'}</h1>
                    <p className="text-[13px] leading-snug text-[#55565B]">
                        {modo === 'entrar' ? 'Os 4 números que você escolheu.' : 'Seus dados ficam salvos e o pedido sai mais rápido. Escolha 4 números.'}
                    </p>
                    <input type="password" inputMode="numeric" autoComplete="off" aria-label="PIN" placeholder="PIN" value={pin} onChange={e => setPin(soNumeros(e.target.value))} className={campo} />
                    {modo === 'criar' && (
                        <input type="password" inputMode="numeric" autoComplete="off" aria-label="Repita o PIN" placeholder="Repita" value={repete} onChange={e => setRepete(soNumeros(e.target.value))} className={campo} />
                    )}
                    {erro && <p role="alert" className="text-[12px] font-bold text-[#B3261E]">{erro}</p>}
                    <button type="submit" className={principal} disabled={ocupado || pin.length !== 4 || (modo === 'criar' && repete.length !== 4)}>
                        {ocupado ? 'Um momento...' : modo === 'entrar' ? 'Entrar' : 'Continuar'}
                    </button>
                    {modo === 'entrar'
                        ? <button type="button" onClick={() => trocarModo('criar')} className="text-[12px] text-[#55565B] underline">Esqueci o PIN</button>
                        : temConta && <button type="button" onClick={() => trocarModo('entrar')} className="text-[12px] text-[#55565B] underline">Já sei meu PIN</button>}
                </form>
            )}
            <div className="flex justify-between text-[12px] text-[#55565B]">
                <button type="button" onClick={onVoltar} className="underline">{rotuloVoltar}</button>
                {suporte && <a href={`https://wa.me/${suporte}`} target="_blank" rel="noreferrer" className="underline">Falar com o Pede Aki</a>}
            </div>
        </div>
    );
};
