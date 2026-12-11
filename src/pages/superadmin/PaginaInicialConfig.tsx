import React, { useEffect, useState } from 'react';
import { fetchInicioConfig, salvarInicioConfig, INICIO_PADRAO, type InicioConfig } from '../../services/paginaInicial';

/**
 * Versão da página inicial do Pede Aki (SQL 26). A troca vale na hora para todos os clientes, sem build:
 * se a B der problema, volta para a A aqui mesmo.
 */
export const PaginaInicialConfig: React.FC = () => {
    const [cfg, setCfg] = useState<InicioConfig | null>(null);
    const [salvo, setSalvo] = useState<InicioConfig | null>(null);
    const [msg, setMsg] = useState<{ erro: boolean; texto: string } | null>(null);
    const [salvando, setSalvando] = useState(false);

    useEffect(() => { fetchInicioConfig().then(c => { setCfg(c); setSalvo(c); }).catch(() => { setCfg(INICIO_PADRAO); setSalvo(INICIO_PADRAO); }); }, []);
    if (!cfg) return null;

    const mudou = JSON.stringify(cfg) !== JSON.stringify(salvo);
    const salvar = async () => {
        setSalvando(true); setMsg(null);
        try { await salvarInicioConfig(cfg); setSalvo(cfg); setMsg({ erro: false, texto: `Salvo. A página inicial está na versão ${cfg.versao} para todos os clientes.` }); }
        catch (e) { setMsg({ erro: true, texto: (e as Error).message }); }
        setSalvando(false);
    };
    const chave = (k: 'vitrine' | 'movimento' | 'impulso', titulo: string, texto: string) => (
        <label className={`flex items-center justify-between gap-3 rounded-lg bg-gray-900/60 p-3 ${cfg.versao === 'A' ? 'opacity-40' : ''}`}>
            <span className="min-w-0"><b className="block text-sm text-white">{titulo}</b><span className="text-xs text-gray-400">{texto}</span></span>
            <input type="checkbox" className="h-5 w-5 shrink-0 accent-orange-500" checked={cfg[k]} disabled={cfg.versao === 'A'} onChange={e => setCfg({ ...cfg, [k]: e.target.checked })} />
        </label>
    );

    return (
        <div className="rounded-xl border border-gray-700 bg-gray-800 p-4 space-y-4">
            <div>
                <h2 className="text-lg font-bold text-white">Página inicial</h2>
                <p className="text-xs text-gray-400">Vale na hora para todos os clientes, sem build. Desenho aprovado em 01/12/2026.</p>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
                {(['A', 'B'] as const).map(v => (
                    <label key={v} className={`cursor-pointer rounded-lg border-2 p-3 ${cfg.versao === v ? 'border-orange-500 bg-orange-500/10' : 'border-gray-700'}`}>
                        <span className="flex items-center gap-2">
                            <input type="radio" name="versao-inicio" className="accent-orange-500" checked={cfg.versao === v} onChange={() => setCfg({ ...cfg, versao: v })} />
                            <b className="text-white">{v === 'A' ? 'A · Como era' : 'B · Faixa no topo + vitrine'}</b>
                        </span>
                        <span className="mt-1 block text-xs text-gray-400">
                            {v === 'A' ? 'Cidade e Pede Aki no topo, "O que você quer hoje?", cartões grandes e lojas fechadas.' : 'Faixa curta no topo, categorias, busca, vitrine de produtos com foto e só as lojas abertas, em linhas compactas.'}
                        </span>
                    </label>
                ))}
            </div>
            <div className="space-y-2">
                {chave('vitrine', 'Vitrine de produtos', 'Produtos com foto das lojas abertas, uma loja de cada vez, troca a cada 4 segundos.')}
                <div className={`rounded-lg bg-gray-900/60 p-3 ${cfg.versao === 'A' || !cfg.vitrine ? 'opacity-40' : ''}`}>
                    <b className="block text-sm text-white">Formato da vitrine</b>
                    <div className="mt-2 grid gap-2 sm:grid-cols-2">
                        {([['faixa', '1 faixa larga', 'Um produto por vez, largo. Foto quadrada sai bem cortada.'], ['dois', '2 quadros', 'Dois produtos lado a lado, em pé, trocando um de cada vez. Corta um pouco as laterais da foto.']] as const).map(([v, t, d]) => (
                            <label key={v} className={`cursor-pointer rounded-lg border-2 p-2.5 ${cfg.formato === v ? 'border-orange-500 bg-orange-500/10' : 'border-gray-700'}`}>
                                <span className="flex items-center gap-2">
                                    <input type="radio" name="formato-vitrine" className="accent-orange-500" checked={cfg.formato === v} disabled={cfg.versao === 'A' || !cfg.vitrine} onChange={() => setCfg({ ...cfg, formato: v })} />
                                    <b className="text-sm text-white">{t}</b>
                                </span>
                                <span className="mt-1 block text-xs text-gray-400">{d}</span>
                            </label>
                        ))}
                    </div>
                </div>
                <div className={`rounded-lg bg-gray-900/60 p-3 ${cfg.versao === 'A' || !cfg.vitrine ? 'opacity-40' : ''}`}>
                    <b className="block text-sm text-white">Quais fotos rodam</b>
                    <div className="mt-2 grid gap-2 sm:grid-cols-2">
                        {([[true, 'Só as que eu escolher', 'Nada entra sem você. Escolha no quadro Fotos da vitrine, logo abaixo.'], [false, 'Todas com foto', 'Automático: toda foto de produto de loja aberta entra.']] as const).map(([v, t, d]) => (
                            <label key={String(v)} className={`cursor-pointer rounded-lg border-2 p-2.5 ${cfg.curadoria === v ? 'border-orange-500 bg-orange-500/10' : 'border-gray-700'}`}>
                                <span className="flex items-center gap-2">
                                    <input type="radio" name="curadoria-vitrine" className="accent-orange-500" checked={cfg.curadoria === v} disabled={cfg.versao === 'A' || !cfg.vitrine} onChange={() => setCfg({ ...cfg, curadoria: v })} />
                                    <b className="text-sm text-white">{t}</b>
                                </span>
                                <span className="mt-1 block text-xs text-gray-400">{d}</span>
                            </label>
                        ))}
                    </div>
                </div>
                {chave('movimento', 'Movimento nas fotos', 'Zoom lento na foto, que dá a sensação de vídeo. Vale até chegar o vídeo do lojista.')}
                {chave('impulso', 'Impulso no topo dos Abertos agora', 'Loja com impulso ativo sobe para o topo da lista, com o selo Destaque.')}
                <label className={`flex items-center justify-between gap-3 rounded-lg bg-gray-900/60 p-3 ${cfg.versao === 'A' || !cfg.impulso ? 'opacity-40' : ''}`}>
                    <span className="min-w-0"><b className="block text-sm text-white">Vagas no topo</b><span className="text-xs text-gray-400">Quantas lojas com impulso ficam em cima. As outras seguem na ordem normal.</span></span>
                    <input type="number" min={0} max={10} className="w-20 rounded-lg border border-gray-600 bg-gray-700 p-2 text-right text-white" value={cfg.vagas}
                        disabled={cfg.versao === 'A' || !cfg.impulso} onChange={e => setCfg({ ...cfg, vagas: Math.max(0, Math.min(10, Math.round(Number(e.target.value) || 0))) })} />
                </label>
            </div>
            {msg && <p className={`rounded-lg p-3 text-sm font-bold ${msg.erro ? 'bg-red-900/50 text-red-200' : 'bg-green-900/50 text-green-200'}`}>{msg.texto}</p>}
            <div className="flex flex-wrap items-center gap-3">
                <button onClick={salvar} disabled={!mudou || salvando} className="rounded-lg bg-orange-600 px-5 py-2.5 font-bold text-white hover:bg-orange-500 disabled:opacity-50">{salvando ? 'Salvando...' : 'Salvar'}</button>
                <a href="/" target="_blank" rel="noreferrer" className="text-sm text-blue-400 hover:text-blue-300">ver a página inicial</a>
            </div>
        </div>
    );
};
