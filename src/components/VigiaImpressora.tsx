import { useEffect, useState } from 'react';
import { Printer, Download, RefreshCw } from 'lucide-react';
import {
    arquivoDoVigia, consultarVigia, pedirAoVigia, podeTerVigia,
    type EstadoVigia, type StatusVigia,
} from '../services/agenteImpressao';

/** Cartão das Configurações: situação do vigia de impressão deste computador e tudo que se ajusta nele. */
export const VigiaImpressora = ({ aoListarImpressoras }: { aoListarImpressoras: (nomes: string[]) => void }) => {
    const [estado, setEstado] = useState<EstadoVigia>({ situacao: 'verificando' });
    const [status, setStatus] = useState<StatusVigia | null>(null);
    const [extras, setExtras] = useState<string | null>(null);
    const [registro, setRegistro] = useState<string[] | null>(null);
    const [aviso, setAviso] = useState('');
    const [ocupado, setOcupado] = useState(false);

    const conferir = async () => {
        setOcupado(true);
        const novo = await consultarVigia();
        setEstado(novo);
        setStatus(null);
        if (novo.situacao === 'ligado') {
            try {
                const lista = await pedirAoVigia<{ Name: string }[]>('/printers');
                aoListarImpressoras(lista.map(p => p.Name));
                if (novo.ehVigia) setStatus(await pedirAoVigia<StatusVigia>('/status'));
            } catch (e: any) { setAviso(e.message); }
        }
        window.dispatchEvent(new Event('pedeaki-conferir-vigia'));
        setOcupado(false);
    };
    useEffect(() => { if (podeTerVigia()) conferir(); }, []);

    const fazer = async (acao: () => Promise<unknown>, deuCerto: string) => {
        setOcupado(true);
        setAviso('');
        try { await acao(); setAviso(deuCerto); } catch (e: any) { setAviso(e.message); }
        setOcupado(false);
    };

    if ((window as any).electron) return null;

    const botao = 'px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-600 text-sm font-bold text-gray-800 dark:text-gray-100 disabled:opacity-50';

    if (!podeTerVigia()) {
        return (
            <div className="bg-white dark:bg-gray-800 p-6 rounded-lg shadow-sm border border-gray-200 dark:border-gray-700">
                <h3 className="text-lg font-bold mb-2 flex items-center gap-2 text-gray-900 dark:text-gray-100"><Printer size={20} /> Impressora Pede Aki</h3>
                <p className="text-sm text-gray-600 dark:text-gray-300">A impressão automática é feita por um computador com Windows na loja. Neste aparelho você acompanha os pedidos; eles imprimem no computador onde o painel e a Impressora Pede Aki estiverem abertos.</p>
            </div>
        );
    }

    const cor = estado.situacao === 'ligado' ? 'bg-green-500' : estado.situacao === 'verificando' ? 'bg-yellow-400' : 'bg-red-500';
    const frase = {
        ligado: estado.ehVigia ? `Ligada neste computador (versão ${estado.version})` : 'Servidor de impressão antigo ligado neste computador',
        verificando: 'Procurando... Se o Chrome perguntar, toque em Permitir.',
        desligado: 'Não encontrada neste computador',
        bloqueado: 'O Chrome está bloqueando o acesso à impressora',
    }[estado.situacao];

    return (
        <div className="bg-white dark:bg-gray-800 p-6 rounded-lg shadow-sm border border-gray-200 dark:border-gray-700 space-y-3">
            <h3 className="text-lg font-bold flex items-center gap-2 text-gray-900 dark:text-gray-100"><Printer size={20} /> Impressora Pede Aki</h3>
            <div className="flex flex-wrap items-center gap-2">
                <span className={`inline-block h-3 w-3 rounded-full ${cor}`} />
                <span className="text-sm font-bold text-gray-900 dark:text-gray-100">{frase}</span>
                <button type="button" onClick={conferir} disabled={ocupado} className={`${botao} flex items-center gap-1`}><RefreshCw size={14} /> Conferir</button>
            </div>

            {estado.situacao === 'bloqueado' && (
                <p className="text-sm text-red-600 dark:text-red-400">Toque no ícone ao lado do endereço (ou nos três pontinhos do app instalado, Informações do app), abra as permissões do site e mude "Apps no dispositivo" ou "Rede local" para Permitir. Depois toque em Conferir.</p>
            )}

            {estado.situacao === 'desligado' && (
                <div className="space-y-2">
                    <ol className="text-sm text-gray-600 dark:text-gray-300 list-decimal ml-5 space-y-1">
                        <li>Baixe e abra o programa. Se o Windows avisar que não conhece o arquivo, toque em Mais informações e Executar assim mesmo.</li>
                        <li>Ele se instala sozinho, fica perto do relógio e liga junto com o Windows.</li>
                        <li>Volte aqui e toque em Conferir.</li>
                    </ol>
                    <a href={arquivoDoVigia()} download className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-orange-600 text-white font-bold text-sm"><Download size={16} /> Baixar a Impressora Pede Aki</a>
                </div>
            )}

            {status && (
                <div className="space-y-3">
                    <p className="text-xs text-gray-500">Computador {status.pc}. {status.impressos} cupom(ns) desde que ligou.</p>
                    <div className="space-y-1">
                        {status.impressoras.map(p => (
                            <div key={p.Name} className="flex flex-wrap items-center gap-2 text-sm text-gray-800 dark:text-gray-100">
                                <span className="flex-1 min-w-0 break-words">{p.Name}{p.IsDefault ? ' (padrão do Windows)' : ''}{p.Offline ? <span className="text-red-600 font-bold"> desligada</span> : null}</span>
                                <button type="button" disabled={ocupado} className={botao} onClick={() => fazer(() => pedirAoVigia('/comando', { tipo: 'teste', impressora: p.Name }, 60000), `Teste enviado para ${p.Name}.`)}>Testar</button>
                                {!p.Extra && <button type="button" disabled={ocupado} className={botao} onClick={() => fazer(() => pedirAoVigia('/comando', { tipo: 'limpar_fila', impressora: p.Name }), 'Fila limpa.')}>Limpar fila</button>}
                            </div>
                        ))}
                    </div>

                    <label className="flex items-start gap-2 text-sm text-gray-800 dark:text-gray-100">
                        <input type="checkbox" className="mt-1" checked={status.confirmar} disabled={ocupado}
                            onChange={e => { const v = e.target.checked; fazer(async () => setStatus(await pedirAoVigia<StatusVigia>('/config', { confirmar: v })), 'Salvo.'); }} />
                        <span>Conferir se o cupom saiu da impressora (recomendado). Desligue só se a impressora imprime e mesmo assim o painel avisa erro.</span>
                    </label>

                    <div className="flex flex-wrap gap-2">
                        <button type="button" className={botao} disabled={ocupado} onClick={() => fazer(async () => setExtras((await pedirAoVigia('/extras')).texto || ''), '')}>Impressora Wi-Fi ou Bluetooth</button>
                        <button type="button" className={botao} disabled={ocupado} onClick={() => fazer(async () => setRegistro((await pedirAoVigia('/log')).linhas), '')}>Ver registro</button>
                    </div>

                    {extras !== null && (
                        <div className="space-y-2">
                            <p className="text-xs text-gray-500">Uma por linha. Rede: Cozinha WiFi = tcp:192.168.0.50 · Bluetooth pareado: Moto BT = COM5</p>
                            <textarea value={extras} onChange={e => setExtras(e.target.value)} rows={4}
                                className="w-full font-mono text-sm p-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100" />
                            <button type="button" className={botao} disabled={ocupado} onClick={() => fazer(async () => { await pedirAoVigia('/extras', { texto: extras }); await conferir(); }, 'Impressoras salvas.')}>Salvar impressoras</button>
                        </div>
                    )}

                    {status.erros.length > 0 && (
                        <div className="text-xs text-red-600 dark:text-red-400">
                            <p className="font-bold">Últimas falhas</p>
                            {status.erros.slice(-5).reverse().map((e, i) => <p key={i}>{e}</p>)}
                        </div>
                    )}

                    {registro && (
                        <pre className="text-[10px] max-h-48 overflow-auto p-2 rounded-lg bg-gray-100 dark:bg-gray-900 text-gray-700 dark:text-gray-300 whitespace-pre-wrap">{registro.slice(-60).join('\n')}</pre>
                    )}
                </div>
            )}

            {aviso && <p className="text-sm font-bold text-gray-900 dark:text-gray-100">{aviso}</p>}
        </div>
    );
};
