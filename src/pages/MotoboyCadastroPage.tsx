import React, { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Bike, Check } from 'lucide-react';
import { supabase } from '../services/supabaseService';

/**
 * Cadastro do motoboy pelo app (/motoboy/cadastro). O motoboy se cadastra sozinho e fica "em análise":
 * só pega pedido depois que o Ikarus aprova no Super Admin (depois de conferir que o número está no grupo).
 * O link de um motoboy pode trazer o código dele (?ref=MARCOS47), que vem preenchido no campo de indicação.
 */
const corte = (px: number): React.CSSProperties => ({
    clipPath: `polygon(${px}px 0%, calc(100% - ${px}px) 0%, 100% ${px}px, 100% calc(100% - ${px}px), calc(100% - ${px}px) 100%, ${px}px 100%, 0% calc(100% - ${px}px), 0% ${px}px)`,
});
const campo = 'w-full bg-white border border-[#E3D8C9] rounded-md px-3 py-2.5 text-[16px] text-[#15121A] placeholder:text-[#8A8294] outline-none focus:border-[#FF6A1A]';

const MotoboyCadastroPage: React.FC = () => {
    const [params] = useSearchParams();
    const [nome, setNome] = useState('');
    const [telefone, setTelefone] = useState('');
    const [senha, setSenha] = useState('');
    const [senha2, setSenha2] = useState('');
    const [codigo, setCodigo] = useState((params.get('ref') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12));
    const [erro, setErro] = useState('');
    const [ocupado, setOcupado] = useState(false);
    const [enviado, setEnviado] = useState(false);

    const enviar = async (e: React.FormEvent) => {
        e.preventDefault();
        if (ocupado) return;
        if (nome.trim().length < 2) { setErro('Escreva o seu nome.'); return; }
        if (telefone.replace(/\D/g, '').length < 10) { setErro('Escreva o telefone com DDD.'); return; }
        if (senha.length < 6) { setErro('A senha precisa ter pelo menos 6 caracteres.'); return; }
        if (senha !== senha2) { setErro('As duas senhas são diferentes.'); return; }
        setErro(''); setOcupado(true);
        try {
            const { data, error } = await supabase.rpc('motoboy_cadastrar', { p_nome: nome, p_telefone: telefone, p_senha: senha, p_codigo: codigo || null });
            if (error) throw error;
            if (!data?.ok) { setErro(data?.erro || 'Não foi possível enviar o cadastro.'); setOcupado(false); return; }
            setEnviado(true);
        } catch (err: any) {
            const semFuncao = err?.code === 'PGRST202' || err?.code === '42883';
            setErro(semFuncao ? 'O cadastro ainda não está liberado. Fale com o Pede Aki.' : 'Sem conexão. Tente de novo.');
        }
        setOcupado(false);
    };

    return (
        <div className="min-h-screen flex justify-center bg-[#0B0910]" style={{ fontFamily: '"Space Grotesk", sans-serif' }}>
            <div className="w-full max-w-[390px] min-h-screen bg-[#110E15] text-[#F7EFE4] border-x border-[#241F2B] flex flex-col pb-10">
                <header className="px-4 pt-3 pb-2.5 border-b border-[#241F2B] flex items-center gap-3">
                    <Link to="/perfil" aria-label="Voltar" className="text-[#F7EFE4]"><ArrowLeft size={22} /></Link>
                    <div className="flex items-center gap-1.5">
                        <div className="w-1.5 h-4 bg-[#FF6A1A] shadow-[0_0_8px_#FF6A1A]" />
                        <span style={{ fontFamily: 'Anton, sans-serif', textShadow: '0 0 12px rgba(255,106,26,.7)' }} className="text-[22px] tracking-wider uppercase">PEDE AKI</span>
                    </div>
                </header>

                <main className="px-4 pt-4">
                    {enviado ? (
                        <div style={corte(14)} className="bg-[#F7EFE4] text-[#15121A] p-4 flex flex-col gap-3 border-2 border-[#F7EFE4]">
                            <div className="flex items-center gap-2 text-[#1E9E53]"><Check size={26} /><h1 style={{ fontFamily: 'Anton, sans-serif' }} className="text-[24px] tracking-wide uppercase leading-none">Cadastro enviado</h1></div>
                            <p className="text-[14px] leading-snug">Falta só uma coisa: entre no grupo dos motoboys do Pede Aki e avise que você se cadastrou. O Pede Aki confere o seu número no grupo e aprova o seu cadastro.</p>
                            <p className="text-[13px] text-[#55565B] leading-snug">Quando for aprovado, entre pelo Perfil, em "Sou motoboy", com o seu telefone e a senha que você escolheu.</p>
                            <Link to="/perfil" style={{ ...corte(10), fontFamily: 'Anton, sans-serif' }} className="w-full py-3 bg-[#FF6A1A] text-black text-[18px] tracking-wider uppercase text-center">VOLTAR AO PERFIL</Link>
                        </div>
                    ) : (
                        <form onSubmit={enviar} style={corte(14)} className="bg-[#F7EFE4] text-[#15121A] p-4 flex flex-col gap-2.5 border-2 border-[#F7EFE4]">
                            <h1 style={{ fontFamily: 'Anton, sans-serif' }} className="text-[26px] tracking-wide uppercase leading-none flex items-center gap-2"><Bike size={24} className="text-[#FF6A1A]" />Quero entregar</h1>
                            <p className="text-[13px] text-[#55565B] leading-snug">Preencha e envie. Você só começa a receber pedidos depois que o Pede Aki aprovar o seu cadastro.</p>
                            <label className="flex flex-col gap-1 text-[12px] font-bold uppercase tracking-wider text-[#55565B]">Nome
                                <input id="mb-nome" className={campo} value={nome} onChange={e => { setNome(e.target.value); setErro(''); }} autoComplete="name" maxLength={60} placeholder="Seu nome" />
                            </label>
                            <label className="flex flex-col gap-1 text-[12px] font-bold uppercase tracking-wider text-[#55565B]">Telefone (WhatsApp)
                                <input id="mb-telefone" className={campo} value={telefone} onChange={e => { setTelefone(e.target.value); setErro(''); }} type="tel" inputMode="tel" autoComplete="tel-national" placeholder="(32) 99999-9999" />
                            </label>
                            <label className="flex flex-col gap-1 text-[12px] font-bold uppercase tracking-wider text-[#55565B]">Senha
                                <input id="mb-senha" className={campo} value={senha} onChange={e => { setSenha(e.target.value); setErro(''); }} type="password" autoComplete="new-password" placeholder="Pelo menos 6 caracteres" />
                            </label>
                            <label className="flex flex-col gap-1 text-[12px] font-bold uppercase tracking-wider text-[#55565B]">Repita a senha
                                <input id="mb-senha2" className={campo} value={senha2} onChange={e => { setSenha2(e.target.value); setErro(''); }} type="password" autoComplete="new-password" />
                            </label>
                            <label className="flex flex-col gap-1 text-[12px] font-bold uppercase tracking-wider text-[#55565B]">Código de quem te indicou (se tiver)
                                <input id="mb-codigo" className={campo} value={codigo} onChange={e => { setCodigo(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12)); setErro(''); }} autoCapitalize="characters" placeholder="Ex.: MARCOS47" />
                            </label>
                            {erro && <p role="alert" className="text-[13px] font-bold text-[#B3261E]">{erro}</p>}
                            <button type="submit" disabled={ocupado} style={{ ...corte(10), fontFamily: 'Anton, sans-serif' }} className="w-full py-3 bg-[#FF6A1A] text-black text-[18px] tracking-wider uppercase disabled:opacity-50 active:scale-[0.98]">
                                {ocupado ? 'ENVIANDO...' : 'ENVIAR CADASTRO'}
                            </button>
                            <p className="text-center text-[12px] text-[#55565B] leading-snug">Ao enviar, você concorda com os <a href="/termos" target="_blank" rel="noreferrer" className="underline">Termos de Uso</a> e a <a href="/privacidade" target="_blank" rel="noreferrer" className="underline">Política de Privacidade</a>.</p>
                            <p className="text-[11px] text-[#55565B] leading-snug">Já tem cadastro aprovado? Entre pelo <Link to="/perfil" className="underline font-bold">Perfil</Link>, em "Sou motoboy".</p>
                        </form>
                    )}
                </main>
            </div>
        </div>
    );
};

export default MotoboyCadastroPage;
