import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigationType } from 'react-router-dom';
import {
    MapPin, Search, UtensilsCrossed, Leaf, Pill, Tractor, Gift, PartyPopper,
    Plus, Home, ShoppingCart, User, ArrowRight, Megaphone,
} from 'lucide-react';
import { fetchLojasShopping, fetchInfoLojasShopping, impulsoAtivo, type LojaShopping } from '../services/supabaseService';
import { fetchImpulsoVagas, type ImpulsoVagas } from '../services/impulso';
import { statusDaLoja, type InfoLojaShopping } from '../utils/lojaAberta';
import { InstalarApp } from '../components/InstalarApp';
import { VitrineProdutos } from '../components/VitrineProdutos';
import { fetchInicioConfig, inicioGuardado, fetchProdutosVitrine, sequenciaDaVitrine, type InicioConfig, type ProdutoVitrine } from '../services/paginaInicial';

// Nova home do shopping (desenho aprovado na rodada 4). Rota /vitrine, separada da /shopping atual.
// Só mostra o que existe no banco: nome, logo, categoria e cidade da loja. Dono, tempo, taxa e
// patrocínio ainda não existem como dado, por isso não aparecem aqui (nada de preço inventado).

const CIDADE_FIXA = 'Tocantins, MG'; // até a cidade automática por localização existir

// Guardados na memória e no aparelho: ao voltar de uma loja (botão voltar do celular) a lista aparece na hora e
// na mesma posição, sem tela de carregando.
let cacheLojas: LojaShopping[] | null = null;
let cacheInfos: Record<string, InfoLojaShopping> = {};
const CHAVE_ROLAGEM = 'pedeaki_vitrine_rolagem';

const semAcento = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

const corte = (px: number): React.CSSProperties => ({
    clipPath: `polygon(${px}px 0%, calc(100% - ${px}px) 0%, 100% ${px}px, 100% calc(100% - ${px}px), calc(100% - ${px}px) 100%, ${px}px 100%, 0% calc(100% - ${px}px), 0% ${px}px)`,
});

const CATEGORIAS = [
    { nome: 'Comer', cor: '#FF6A1A', Icone: UtensilsCrossed },
    { nome: 'Hortifruti', cor: '#5FD068', Icone: Leaf },
    { nome: 'Farmácia', cor: '#2FC4B2', Icone: Pill },
    { nome: 'Agro', cor: '#A3D133', Icone: Tractor },
    { nome: 'Presentes', cor: '#F0649C', Icone: Gift },
    { nome: 'Eventos', cor: '#FF7A59', Icone: PartyPopper },
];

/** Categoria do cadastro da loja (lista detalhada do Super Admin) -> grupo da vitrine. Sem categoria ou "Outros" cai em Comer. */
const grupoDaCategoria = (cat?: string | null): string => {
    const c = semAcento(cat || '');
    if (c.includes('hortifruti')) return 'Hortifruti';
    if (c.includes('farmacia')) return 'Farmácia';
    if (c.includes('agro')) return 'Agro';
    if (c.includes('present') || c.includes('flor')) return 'Presentes';
    if (c.includes('evento')) return 'Eventos';
    return 'Comer';
};

const Imagem: React.FC<{ loja: LojaShopping; className?: string }> = ({ loja, className = '' }) => {
    const [falhou, setFalhou] = useState(false);
    if (loja.logo_url && !falhou) {
        return <img src={loja.logo_url} alt="" loading="lazy" decoding="async" onError={() => setFalhou(true)} className={`w-full h-full object-cover ${className}`} />;
    }
    return (
        <div className="w-full h-full flex items-center justify-center font-black text-3xl text-black bg-gradient-to-br from-[#FF6A1A] to-[#FF9A5A]">
            {loja.name.trim().charAt(0).toUpperCase()}
        </div>
    );
};

const VitrinePage: React.FC = () => {
    const [lojas, setLojas] = useState<LojaShopping[] | null>(cacheLojas);
    const tipoDeNavegacao = useNavigationType();
    const [texto, setTexto] = useState('');
    const [infos, setInfos] = useState<Record<string, InfoLojaShopping>>(cacheInfos);
    const campo = useRef<HTMLInputElement>(null);
    const lista = useRef<HTMLElement>(null);
    const [vagasInfo, setVagasInfo] = useState<ImpulsoVagas | null>(null);
    // Versão da página (Super Admin > Shopping, SQL 26). Abre com a última vista no aparelho e confere no banco.
    const [cfg, setCfg] = useState<InicioConfig>(inicioGuardado);
    const B = cfg.versao === 'B';
    useEffect(() => { fetchInicioConfig().then(setCfg).catch(() => { /* fica a guardada */ }); }, []);
    // Categoria marcada. Versão A: começa em Comer. Versão B: começa sem nenhuma (mistura de todas as abertas).
    // Tocar de novo na marcada mostra tudo.
    const [grupo, setGrupo] = useState<string | null>(() => (inicioGuardado().versao === 'B' ? null : 'Comer'));
    const versaoInicial = useRef(cfg.versao);
    useEffect(() => { if (cfg.versao !== versaoInicial.current) { versaoInicial.current = cfg.versao; setGrupo(cfg.versao === 'B' ? null : 'Comer'); } }, [cfg.versao]);
    const [vitrine, setVitrine] = useState<ProdutoVitrine[]>([]);

    // Fontes só desta página
    useEffect(() => {
        const l = document.createElement('link');
        l.rel = 'stylesheet';
        l.href = 'https://fonts.googleapis.com/css2?family=Anton&family=Space+Grotesk:wght@400;500;600;700&display=swap';
        document.head.appendChild(l);
        return () => { document.head.removeChild(l); };
    }, []);

    useEffect(() => { fetchLojasShopping().then(l => { cacheLojas = l; setLojas(l); }).catch(() => setLojas(atual => atual ?? [])); }, []);
    useEffect(() => { fetchImpulsoVagas().then(setVagasInfo).catch(() => setVagasInfo(null)); }, []);
    useEffect(() => {
        fetchInfoLojasShopping().then(lista => { const mapa = Object.fromEntries(lista.map(i => [i.store_id, i])); cacheInfos = mapa; setInfos(mapa); }).catch(() => { /* sem info: a vitrine mostra so o basico */ });
    }, []);

    const termo = semAcento(texto.trim());
    // Busca por texto procura em todas as categorias; sem texto, vale a categoria marcada.
    const visiveis = useMemo(
        () => (lojas || []).filter(l => termo ? semAcento(`${l.name} ${l.categoria || ''}`).includes(termo) : (!grupo || grupoDaCategoria(l.categoria) === grupo)),
        [lojas, termo, grupo],
    );
    const contagem = useMemo(() => {
        const m: Record<string, number> = {};
        (lojas || []).forEach(l => { const g = grupoDaCategoria(l.categoria); m[g] = (m[g] || 0) + 1; });
        return m;
    }, [lojas]);
    const { abertas, fechadas } = useMemo(() => {
        const comStatus = visiveis.map(l => ({ l, st: statusDaLoja(infos[l.id]), info: infos[l.id] }));
        return { abertas: comStatus.filter(x => x.st.aberta !== false), fechadas: comStatus.filter(x => x.st.aberta === false) };
    }, [visiveis, infos]);
    // So aparece como patrocinada a loja que pagou (ou que o Super Admin marcou) e cujo prazo nao venceu.
    const patrocinadas = useMemo(() => (lojas || []).filter(l => impulsoAtivo(l) !== null), [lojas]);
    // Vagas vazias viram convite para o lojista impulsionar (so com o SQL 20 rodado e o impulso ligado).
    const vazias = vagasInfo && vagasInfo.ativo ? Math.max(0, vagasInfo.vagas - patrocinadas.length) : 0;

    // Versão B: lojas abertas (todas as categorias) alimentam a vitrine de produtos com foto.
    const lojasPorId = useMemo(() => Object.fromEntries((lojas || []).map(l => [l.id, l])), [lojas]);
    const idsAbertas = useMemo(
        () => (lojas || []).filter(l => statusDaLoja(infos[l.id]).aberta !== false).map(l => l.id).sort().join(','),
        [lojas, infos],
    );
    useEffect(() => {
        if (!B || !cfg.vitrine || !idsAbertas) { setVitrine([]); return; }
        let vivo = true;
        fetchProdutosVitrine(idsAbertas.split(','), cfg.curadoria).then(p => { if (vivo) setVitrine(sequenciaDaVitrine(p, 24)); });
        return () => { vivo = false; };
    }, [B, cfg.vitrine, cfg.curadoria, idsAbertas]);
    // Versão B: quem tem impulso ativo sobe para o topo dos abertos, até o limite de vagas.
    const abertasB = useMemo(() => {
        if (!cfg.impulso) return abertas.map(x => ({ ...x, destaque: false }));
        const pagos = abertas.filter(x => impulsoAtivo(x.l) !== null).slice(0, Math.max(0, cfg.vagas));
        return [...pagos.map(x => ({ ...x, destaque: true })), ...abertas.filter(x => !pagos.includes(x)).map(x => ({ ...x, destaque: false }))];
    }, [abertas, cfg.impulso, cfg.vagas]);

    // Volta (POP) para a vitrine: devolve a rolagem de onde a pessoa saiu.
    const rolagemRestaurada = useRef(false);
    useEffect(() => {
        if (lojas === null || rolagemRestaurada.current) return;
        rolagemRestaurada.current = true;
        if (tipoDeNavegacao !== 'POP') return;
        try {
            const y = Number(sessionStorage.getItem(CHAVE_ROLAGEM) || 0);
            if (y > 0) requestAnimationFrame(() => window.scrollTo(0, y));
        } catch { /* sem armazenamento: fica no topo */ }
    }, [lojas, tipoDeNavegacao]);
    const guardarRolagem = () => { try { sessionStorage.setItem(CHAVE_ROLAGEM, String(window.scrollY)); } catch { /* tudo bem */ } };

    const irParaLojas = () => lista.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    const irParaBusca = () => { window.scrollTo({ top: 0, behavior: 'smooth' }); campo.current?.focus(); };

    const titulo = (t: string) => (
        <div className="flex items-center gap-2 px-4">
            <span className="w-2.5 h-2.5 bg-[#FF6A1A] rotate-45 shadow-[0_0_6px_#FF6A1A]" />
            <h2 style={{ fontFamily: 'Anton, sans-serif' }} className="text-[26px] tracking-wide uppercase leading-none">{t}</h2>
        </div>
    );

    const cartao = (l: LojaShopping, st: ReturnType<typeof statusDaLoja>, info: InfoLojaShopping | undefined, fechada: boolean) => (
        <Link key={l.id} to={`/${l.slug}`} style={corte(14)} className={`bg-[#F7EFE4] text-[#15121A] p-3 flex gap-3 border-2 border-[#F7EFE4] active:scale-[0.99] ${fechada ? 'opacity-70' : ''}`}>
            <div style={corte(10)} className="relative w-24 h-24 shrink-0 overflow-hidden bg-black">
                <Imagem loja={l} />
                <div className={`absolute bottom-0 left-0 right-0 h-1 ${fechada ? 'bg-[#8A8294]' : 'bg-[#FF6A1A]'}`} />
            </div>
            <div className="min-w-0 flex-1 flex flex-col justify-between">
                <div>
                    <h3 style={{ fontFamily: 'Anton, sans-serif' }} className="text-[22px] tracking-wide uppercase leading-none">{l.name}</h3>
                    <p className="text-[12px] text-[#55565B] mt-1">{[l.categoria, l.cidade].filter(Boolean).join(' • ')}</p>
                    {(st.aberta !== null || (info?.tempo_tipico_min ?? 0) > 0) && (
                        <p className="text-[10px] font-bold uppercase tracking-wide text-[#6B6C72] mt-1.5 flex flex-wrap items-center gap-x-2">
                            {st.aberta === true && <span style={corte(4)} className="px-1.5 py-0.5 bg-[#FF6A1A] text-black">Aberto agora</span>}
                            {st.aberta === false && <span style={corte(4)} className="px-1.5 py-0.5 bg-[#8A8294] text-white">Fechada</span>}
                            {st.detalhe && <span>{st.detalhe}</span>}
                            {(info?.tempo_tipico_min ?? 0) > 0 && <span>• cerca de {info!.tempo_tipico_min} min</span>}
                        </p>
                    )}
                </div>
                <span style={{ ...corte(8), fontFamily: 'Anton, sans-serif' }} className="self-start px-3 py-1.5 bg-[#FF6A1A] text-black text-[13px] tracking-wider uppercase flex items-center gap-1">Ver cardápio <ArrowRight size={14} /></span>
            </div>
        </Link>
    );

    const botoesCategorias = (
        <div className="grid grid-cols-6 gap-1.5 px-4">
            {CATEGORIAS.map(({ nome, cor, Icone }) => {
                const qtd = contagem[nome] || 0;
                const marcada = grupo === nome;
                if (qtd === 0) return (
                    <div key={nome} style={{ ...corte(8), borderColor: `${cor}73` }}
                        className={`bg-[#2A2430] ${B ? 'py-1 gap-0.5' : 'py-2 gap-1'} px-0.5 border flex flex-col items-center`}>
                        <Icone size={B ? 15 : 18} style={{ color: cor }} />
                        <span style={{ fontFamily: 'Anton, sans-serif' }} className="text-[10px] tracking-normal uppercase leading-none">{nome}</span>
                        <span className="text-[7px] font-bold uppercase tracking-wide text-[#C9C1D1]">Em breve</span>
                    </div>
                );
                // Versão B sem categoria marcada: todas acesas (a lista mostra a mistura de tudo que está aberto)
                const apagada = B ? (grupo ? 'opacity-60' : '') : 'opacity-80';
                return (
                    <button key={nome} onClick={() => { setGrupo(marcada ? null : nome); setTexto(''); irParaLojas(); }}
                        aria-pressed={marcada}
                        style={{ ...corte(8), borderColor: cor, ...(marcada ? { backgroundColor: cor, boxShadow: `0 0 14px -2px ${cor}` } : {}) }}
                        className={`${B ? 'py-1 gap-0.5' : 'py-2 gap-1'} px-0.5 border-2 flex flex-col items-center active:scale-[0.97] ${marcada ? 'text-black' : `bg-[#1A171F] text-[#F7EFE4] ${apagada}`}`}>
                        <Icone size={B ? 15 : 18} style={marcada ? undefined : { color: cor }} />
                        <span style={{ fontFamily: 'Anton, sans-serif' }} className="text-[10px] tracking-normal uppercase leading-none">{nome}</span>
                        <span className={`text-[7px] font-bold uppercase tracking-wide ${marcada ? 'text-black' : ''}`} style={marcada ? undefined : { color: cor }}>{qtd} {qtd === 1 ? 'loja' : 'lojas'}</span>
                    </button>
                );
            })}
        </div>
    );

    const campoBusca = (
        <label style={corte(6)} className="flex items-center bg-[#3E3647] border border-[#5A506A] focus-within:border-[#FF6A1A]">
            <Search size={18} className="ml-3 shrink-0" />
            <input
                ref={campo}
                value={texto}
                onChange={e => setTexto(e.target.value)}
                type="search"
                placeholder={B ? 'Buscar loja...' : 'Buscar loja no shopping...'}
                className="w-full bg-transparent py-2 px-2.5 text-[13px] placeholder:text-[#CFC7D6] border-none outline-none focus:ring-0"
            />
        </label>
    );

    const navegacao = (
        <nav className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-[390px] z-50 bg-[#15121A] border-t border-[#241F2B] px-2 py-1 flex items-center justify-around" style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}>
            <button onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })} className="flex flex-col items-center py-1 text-[#FF6A1A] font-bold"><Home size={20} /><span className="text-[10px] tracking-wider mt-0.5">Início</span></button>
            <button onClick={irParaBusca} className="flex flex-col items-center py-1 text-[#B9B0C2] font-medium"><Search size={20} /><span className="text-[10px] tracking-wider mt-0.5">Busca</span></button>
            <span className="flex flex-col items-center py-1 text-[#B9B0C2]/40 font-medium" title="O carrinho do shopping vem depois"><ShoppingCart size={20} /><span className="text-[10px] tracking-wider mt-0.5">Carrinho</span></span>
            <Link to="/perfil" className="flex flex-col items-center py-1 text-[#B9B0C2] font-medium"><User size={20} /><span className="text-[10px] tracking-wider mt-0.5">Perfil</span></Link>
        </nav>
    );

    // Cartão compacto da versão B: uma linha com logo, nome, categoria e horário.
    const cartaoB = (l: LojaShopping, st: ReturnType<typeof statusDaLoja>, info: InfoLojaShopping | undefined, destaque: boolean) => (
        <Link key={l.id} to={`/${l.slug}`} style={{ ...corte(10), ...(destaque ? { boxShadow: 'inset 0 0 0 2px #FF6A1A' } : {}) }}
            className="bg-[#F7EFE4] text-[#15121A] py-1.5 pl-1.5 pr-2 flex items-center gap-2.5 active:scale-[0.99]">
            <div style={corte(6)} className="w-10 h-10 shrink-0 overflow-hidden bg-black"><Imagem loja={l} /></div>
            <div className="min-w-0 flex-1">
                <h3 style={{ fontFamily: 'Anton, sans-serif' }} className="text-[15px] tracking-wide uppercase leading-none truncate">
                    {l.name}
                    {destaque && <span style={{ ...corte(3), fontFamily: '"Space Grotesk", sans-serif' }} className="ml-1.5 align-[2px] px-1.5 py-0.5 bg-[#FF6A1A] text-black text-[8.5px] font-bold tracking-wider">DESTAQUE</span>}
                </h3>
                <p className="text-[10.5px] text-[#55565B] mt-[3px] truncate">
                    {[l.categoria, st.detalhe || (st.aberta === true ? 'aberto agora' : ''), (info?.tempo_tipico_min ?? 0) > 0 ? `cerca de ${info!.tempo_tipico_min} min` : ''].filter(Boolean).join(' • ')}
                </p>
            </div>
            <span style={corte(6)} className="shrink-0 w-[26px] h-[26px] bg-[#FF6A1A] text-black flex items-center justify-center" aria-hidden="true"><ArrowRight size={14} /></span>
        </Link>
    );

    if (B) return (
        <div onClickCapture={guardarRolagem} className="min-h-screen flex justify-center bg-[#0B0910]" style={{ fontFamily: '"Space Grotesk", sans-serif' }}>
            <div className="w-full max-w-[390px] min-h-screen bg-[#110E15] text-[#F7EFE4] border-x border-[#241F2B] flex flex-col pb-24">

                {/* Topo curto: frase do app, marca e cidade (versão B) */}
                <div className="px-4 pt-2.5 pb-1">
                    <div style={corte(9)} className="border border-[#3A3140] bg-[linear-gradient(105deg,#FF6A1A_0%,#D9541A_30%,#5A2E1F_62%,#241F2B_100%)] pl-3 pr-2.5 py-2 grid gap-[5px]">
                        <div className="flex items-center justify-between gap-2 min-w-0">
                            <p style={{ fontFamily: 'Anton, sans-serif', textShadow: '0 1px 2px rgba(0,0,0,.35)' }} className="text-[15px] tracking-wide uppercase leading-none truncate">Peça das lojas da sua cidade</p>
                            <div className="flex items-center gap-[5px] shrink-0">
                                <div className="w-[5px] h-[13px] bg-[#FF6A1A] shadow-[0_0_8px_#FF6A1A]" />
                                <span style={{ fontFamily: 'Anton, sans-serif', textShadow: '0 0 12px rgba(255,106,26,.8)' }} className="text-[18px] tracking-wider uppercase leading-none">PEDE AKI</span>
                            </div>
                        </div>
                        <div className="flex items-center justify-between gap-2 min-w-0">
                            <p style={{ textShadow: '0 1px 2px rgba(0,0,0,.35)' }} className="text-[10.5px] font-bold leading-tight truncate">Comida, farmácia, agro e outros no app.</p>
                            <span style={corte(3)} className="shrink-0 inline-flex items-center gap-0.5 bg-black/55 text-[8.5px] font-bold pl-[3px] pr-[5px] py-0.5">
                                <MapPin size={9} className="text-[#FF6A1A]" />{CIDADE_FIXA}
                            </span>
                        </div>
                    </div>
                </div>

                <main className="flex flex-col gap-3 pt-1.5">
                    <InstalarApp escuro />

                    {botoesCategorias}

                    {/* Busca embaixo das categorias; fica presa no topo ao rolar */}
                    <div className="sticky top-0 z-40 bg-[#110E15]/95 backdrop-blur-md px-4 py-1.5 -my-1.5">{campoBusca}</div>

                    {cfg.vitrine && !termo && <VitrineProdutos itens={vitrine} lojas={lojasPorId} movimento={cfg.movimento} formato={cfg.formato} />}

                    {/* Só as lojas abertas; quem tem impulso fica em cima */}
                    <section ref={lista} className="flex flex-col gap-2.5 scroll-mt-16">
                        <div className="relative flex items-center justify-center px-4">
                            <h2 style={{ fontFamily: 'Anton, sans-serif' }} className="text-[22px] tracking-wide uppercase leading-none text-center">
                                {termo ? 'Resultado' : grupo ? `${grupo} · abertos agora` : 'Abertos agora'}
                            </h2>
                            {grupo && !termo && <button onClick={() => setGrupo(null)} className="absolute right-4 text-[10px] font-bold uppercase tracking-wider text-[#FF6A1A]">ver todas</button>}
                        </div>
                        <div className="flex flex-col gap-1.5 px-4">
                            {lojas === null && <p className="text-[13px] text-[#CFC7D6] text-center">Carregando as lojas da cidade...</p>}
                            {lojas !== null && abertasB.length === 0 && (
                                <p className="text-[13px] text-[#CFC7D6] text-center">
                                    {termo ? 'Nenhuma loja aberta com esse nome.' : visiveis.length ? 'Nenhuma loja aberta agora. Volte mais tarde.' : 'Ainda não chegamos aqui. Em breve as primeiras lojas.'}
                                </p>
                            )}
                            {abertasB.map(({ l, st, info, destaque }) => cartaoB(l, st, info, destaque))}
                        </div>
                    </section>

                    {/* Convite ao lojista */}
                    <section className="px-4 pt-2">
                        <div style={corte(10)} className="bg-[#1A171F] border border-[#322C3A] p-4 flex flex-col gap-2.5">
                            <div className="flex items-center gap-2 text-[#FF6A1A]">
                                <Megaphone size={18} />
                                <span className="text-[11px] font-bold uppercase tracking-widest">Comércio de {CIDADE_FIXA}</span>
                            </div>
                            <h4 style={{ fontFamily: 'Anton, sans-serif' }} className="text-[22px] tracking-wide uppercase leading-tight">QUER VER SUA LOJA AQUI?</h4>
                            <p className="text-[12px] text-[#B9B0C2] leading-relaxed">Coloque sua vitrine digital no ar sem burocracia e atenda os clientes da nossa cidade.</p>
                            <Link to="/cadastro" style={corte(8)} className="mt-1 py-2 px-3 bg-[#1D1923] border border-[#FF6A1A]/50 text-center font-bold text-[12px] tracking-wider uppercase">Cadastrar meu negócio</Link>
                        </div>
                    </section>
                </main>

                {navegacao}
            </div>
        </div>
    );

    return (
        <div onClickCapture={guardarRolagem} className="min-h-screen flex justify-center bg-[#0B0910]" style={{ fontFamily: '"Space Grotesk", sans-serif' }}>
            <div className="w-full max-w-[390px] min-h-screen bg-[#110E15] text-[#F7EFE4] border-x border-[#241F2B] flex flex-col pb-24 overflow-x-hidden">

                {/* Topo */}
                <header className="sticky top-0 z-40 bg-[#110E15]/95 backdrop-blur-md px-4 pt-3 pb-3 border-b border-[#241F2B]">
                    <div className="flex items-center justify-between gap-2 mb-3">
                        <div style={corte(6)} className="flex items-center gap-1.5 py-1 px-2.5 bg-[#1A171F] border border-[#322C3A]">
                            <MapPin size={16} className="text-[#FF6A1A]" />
                            <span className="text-[13px] font-bold">{CIDADE_FIXA}</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                            <div className="w-1.5 h-4 bg-[#FF6A1A] shadow-[0_0_8px_#FF6A1A]" />
                            <span style={{ fontFamily: 'Anton, sans-serif', textShadow: '0 0 12px rgba(255,106,26,.7)' }} className="text-[24px] tracking-wider uppercase">PEDE AKI</span>
                        </div>
                    </div>
                    {campoBusca}
                </header>

                <main className="flex flex-col gap-4 pt-3">

                    <InstalarApp escuro />

                    {/* Categorias */}
                    <section className="flex flex-col gap-2.5">
                        {titulo('O QUE VOCÊ QUER HOJE?')}
                        {botoesCategorias}
                        <Link to="/cadastro" className="self-start px-4 text-[11px] font-bold uppercase tracking-wider text-[#C9C1D1] flex items-center gap-1">
                            <Plus size={14} className="text-[#FF6A1A]" />Falta uma categoria? Indique uma loja
                        </Link>
                    </section>

                    {/* Lojas patrocinadas: vagas pagas pelo lojista; vaga livre vira convite */}
                    {(patrocinadas.length > 0 || vazias > 0) && !termo && (
                        <section className="flex flex-col gap-2">
                            <span className="px-4 text-[10px] font-bold uppercase tracking-widest text-[#CFC7D6]">Lojas patrocinadas</span>
                            <div className="flex gap-2.5 overflow-x-auto px-4 pb-1" style={{ scrollbarWidth: 'none' }}>
                                {patrocinadas.map(l => (
                                    <Link key={l.id} to={`/${l.slug}`} className="shrink-0 w-[62px] flex flex-col items-center gap-1 active:scale-[0.97]">
                                        <span style={corte(10)} className="block bg-[#FF6A1A] p-[2px]">
                                            <span style={corte(8)} className="block w-[58px] h-[58px] overflow-hidden bg-black"><Imagem loja={l} /></span>
                                        </span>
                                        <span className="text-[10px] font-bold leading-tight text-center line-clamp-2">{l.name}</span>
                                    </Link>
                                ))}
                                {Array.from({ length: vazias }).map((_, i) => (
                                    <Link key={`v${i}`} to="/impulsionar" className="shrink-0 w-[62px] flex flex-col items-center gap-1 active:scale-[0.97]">
                                        <span style={corte(10)} className="flex items-center justify-center w-[62px] h-[62px] border border-dashed border-[#FF6A1A]/70 text-[#FF6A1A] bg-[#1A171F]"><Plus size={22} /></span>
                                        <span className="text-[9px] font-bold leading-tight text-center text-[#CFC7D6]">Impulsione sua loja</span>
                                    </Link>
                                ))}
                            </div>
                        </section>
                    )}

                    {/* Faixa do proprio app (baixa, para nao empurrar as lojas). Aqui entra depois o carrossel de propaganda. */}
                    {!termo && (
                        <section className="px-4">
                            <div style={corte(10)} className="bg-gradient-to-r from-[#FF6A1A] to-[#FF9A5A] text-black px-4 py-3 flex items-center justify-between gap-3">
                                <div className="min-w-0">
                                    <p style={{ fontFamily: 'Anton, sans-serif' }} className="text-[18px] tracking-wide uppercase leading-none">Peça das lojas da sua cidade</p>
                                    <p className="text-[11px] font-bold mt-1 leading-tight">Comida, farmácia, agro e mais, na sua porta.</p>
                                </div>
                                <MapPin size={26} className="shrink-0" />
                            </div>
                        </section>
                    )}

                    {/* Lojas abertas */}
                    <section ref={lista} className="flex flex-col gap-3.5 scroll-mt-28">
                        {titulo(termo ? 'RESULTADO' : grupo ? `${grupo} · abertos agora` : 'ABERTOS AGORA')}
                        <div className="flex flex-col gap-3.5 px-4">
                            {lojas === null && <p className="text-[13px] text-[#CFC7D6]">Carregando as lojas da cidade...</p>}
                            {lojas !== null && visiveis.length === 0 && (
                                <p className="text-[13px] text-[#CFC7D6]">{termo ? 'Nenhuma loja com esse nome.' : 'Ainda não chegamos aqui. Em breve as primeiras lojas.'}</p>
                            )}
                            {lojas !== null && visiveis.length > 0 && abertas.length === 0 && (
                                <p className="text-[13px] text-[#CFC7D6]">Nenhuma loja aberta agora. Veja abaixo quando elas abrem.</p>
                            )}
                            {abertas.map(({ l, st, info }) => cartao(l, st, info, false))}
                        </div>
                    </section>

                    {fechadas.length > 0 && (
                        <section className="flex flex-col gap-3.5">
                            {titulo('FECHADAS NO MOMENTO')}
                            <div className="flex flex-col gap-3.5 px-4">
                                {fechadas.map(({ l, st, info }) => cartao(l, st, info, true))}
                            </div>
                        </section>
                    )}

                    {/* Convite ao lojista */}
                    <section className="px-4">
                        <div style={corte(10)} className="bg-[#1A171F] border border-[#322C3A] p-4 flex flex-col gap-2.5">
                            <div className="flex items-center gap-2 text-[#FF6A1A]">
                                <Megaphone size={18} />
                                <span className="text-[11px] font-bold uppercase tracking-widest">Comércio de {CIDADE_FIXA}</span>
                            </div>
                            <h4 style={{ fontFamily: 'Anton, sans-serif' }} className="text-[22px] tracking-wide uppercase leading-tight">QUER VER SUA LOJA AQUI?</h4>
                            <p className="text-[12px] text-[#B9B0C2] leading-relaxed">Coloque sua vitrine digital no ar sem burocracia e atenda os clientes da nossa cidade.</p>
                            <Link to="/cadastro" style={corte(8)} className="mt-1 py-2 px-3 bg-[#1D1923] border border-[#FF6A1A]/50 text-center font-bold text-[12px] tracking-wider uppercase">Cadastrar meu negócio</Link>
                        </div>
                    </section>
                </main>

                {/* Navegação */}
                {navegacao}
            </div>
        </div>
    );
};

export default VitrinePage;
