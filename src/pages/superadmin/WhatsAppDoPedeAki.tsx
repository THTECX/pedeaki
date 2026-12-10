import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { supabase } from '../../services/supabaseService';

/** Número de suporte do Pede Aki e instância do BTZap (SQL 37). Nada disso fica no código. */
interface Config { numero: string | null; tem_token: boolean; ativo: boolean; recebida_em: string | null; pronto: boolean; resposta_btzap: number | null }
const campo = 'w-full rounded-lg bg-gray-900 border border-gray-700 px-3 py-2 text-sm text-white';

export const WhatsAppDoPedeAki = () => {
    const [config, setConfig] = useState<Config | null | undefined>(undefined);
    const [numero, setNumero] = useState('');
    const [token, setToken] = useState('');
    const [ativo, setAtivo] = useState(false);
    const [recado, setRecado] = useState('');
    const [salvando, setSalvando] = useState(false);

    const ler = useCallback(async (preencher: boolean) => {
        const { data, error } = await supabase.rpc('whatsapp_config_ler');
        if (error) { setConfig(null); return; }
        setConfig(data as Config);
        if (preencher) { setNumero((data as Config).numero || ''); setAtivo((data as Config).ativo); }
    }, []);
    useEffect(() => { void ler(true); }, [ler]);
    // Enquanto espera a primeira mensagem, confere sozinho
    useEffect(() => {
        if (!config?.ativo || config.pronto) return;
        const i = setInterval(() => void ler(false), 5000);
        return () => clearInterval(i);
    }, [config?.ativo, config?.pronto, ler]);

    const salvar = async (e: FormEvent) => {
        e.preventDefault();
        setSalvando(true); setRecado('');
        const { error } = await supabase.rpc('whatsapp_config_salvar', { p_numero: numero, p_token: token, p_ativo: ativo, p_url: `${window.location.origin}/api/whatsapp` });
        setSalvando(false);
        if (error) { setRecado(error.message); return; }
        setToken(''); setRecado('Salvo.');
        void ler(true);
    };

    if (config === undefined) return null;
    return (
        <form onSubmit={salvar} className="bg-gray-800 rounded-xl border border-gray-700 p-5 space-y-3">
            <h2 className="text-lg font-bold text-white">WhatsApp do Pede Aki</h2>
            {config === null ? <p className="text-sm text-amber-300">Rode o SQL 37 para configurar.</p> : (
                <>
                    <p className="text-sm text-gray-400">Número de suporte e instância do BTZap. É por ele que o cliente confirma o telefone.</p>
                    <label className="block text-sm text-gray-300">Número (com DDD)
                        <input value={numero} onChange={e => setNumero(e.target.value)} inputMode="tel" placeholder="32 90000-0000" className={campo} />
                    </label>
                    <label className="block text-sm text-gray-300">Token da instância no BTZap
                        <input value={token} onChange={e => setToken(e.target.value)} type="password" autoComplete="off" placeholder={config.tem_token ? 'Já salvo. Preencha só para trocar.' : 'Cole o token aqui'} className={campo} />
                    </label>
                    <label className="flex items-center gap-2 text-sm text-white">
                        <input type="checkbox" checked={ativo} onChange={e => setAtivo(e.target.checked)} className="h-4 w-4" />
                        Ligar o cadastro do cliente com confirmação por WhatsApp
                    </label>
                    <button type="submit" disabled={salvando} className="rounded-lg bg-orange-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">{salvando ? 'Salvando...' : 'Salvar'}</button>
                    {recado && <p role="status" className="text-sm text-gray-300">{recado}</p>}
                    <p className={`text-sm font-bold ${config.pronto ? 'text-green-400' : 'text-amber-300'}`}>
                        {config.pronto ? `Funcionando. Última mensagem: ${new Date(config.recebida_em!).toLocaleString('pt-BR')}.`
                            : !config.ativo ? 'Desligado: o cliente entra só com o telefone, como antes.'
                                : 'Falta a prova: mande um "oi" de outro celular para esse número. O cadastro liga quando a mensagem chegar aqui.'}
                    </p>
                    {!config.pronto && config.ativo && config.resposta_btzap !== null && config.resposta_btzap >= 300 && (
                        <p className="text-sm text-red-400">O BTZap recusou o registro (código {config.resposta_btzap}). Confira o token.</p>
                    )}
                </>
            )}
        </form>
    );
};
