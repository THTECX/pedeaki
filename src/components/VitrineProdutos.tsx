import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import type { ProdutoVitrine } from '../services/paginaInicial';
import type { LojaShopping } from '../services/supabaseService';

/**
 * Vitrine da página inicial (versão B): produtos com foto das lojas abertas, um por vez, estilo stories.
 * Troca a cada 4 s; toque nas laterais passa, arrastar passa, segurar pausa. "Pedir" abre a loja.
 */
const DURACAO = 4000;
const corte = (px: number): React.CSSProperties => ({
    clipPath: `polygon(${px}px 0%, calc(100% - ${px}px) 0%, 100% ${px}px, 100% calc(100% - ${px}px), calc(100% - ${px}px) 100%, ${px}px 100%, 0% calc(100% - ${px}px), 0% ${px}px)`,
});
const reais = (n: number) => `R$ ${n.toFixed(2).replace('.', ',')}`;

type Props = { itens: ProdutoVitrine[]; lojas: Record<string, LojaShopping>; movimento: boolean };

/**
 * Fotos empilhadas com troca animada: a nova entra por cima da anterior, e o efeito muda a cada troca (corte diagonal
 * com faixa de luz, abertura em círculo, cortina de baixo para cima, aproximação). Todas ficam carregadas.
 */
const EFEITOS = ['diagonal', 'circulo', 'cortina', 'mergulho'] as const;
const Fotos: React.FC<{ itens: ProdutoVitrine[]; atual: number; movimento: boolean; rodando: boolean; defasagem?: number; comNome?: boolean; onFalha: (id: string | number) => void }> = ({ itens, atual, movimento, rodando, defasagem = 0, comNome, onFalha }) => {
    const [par, setPar] = useState({ atual, anterior: -1, vez: 0 });
    if (par.atual !== atual) setPar({ atual, anterior: par.atual, vez: par.vez + 1 });
    const semMovimento = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const anima = movimento && !semMovimento;
    const efeito = EFEITOS[(par.vez + defasagem) % EFEITOS.length];
    const trocando = anima && par.vez > 0;
    return (
        <>
            {itens.map((q, i) => (
                <div key={q.id} data-camada={i === atual ? 'atual' : i === par.anterior ? 'anterior' : 'oculta'}
                    className="absolute inset-0 overflow-hidden"
                    style={i === atual ? { zIndex: 2, animation: trocando ? `vitrine-${efeito} 900ms cubic-bezier(.7,0,.2,1) both` : undefined }
                        : i === par.anterior ? { zIndex: 1, animation: trocando ? 'vitrine-sai 900ms ease-in both' : undefined, opacity: trocando ? undefined : 0 }
                            : { opacity: 0 }}>
                    <img src={q.image} alt={comNome ? q.name : ''} loading={i < 2 ? 'eager' : 'lazy'} decoding="async" onError={() => onFalha(q.id)}
                        className="w-full h-full object-cover"
                        style={(i === atual || i === par.anterior) && anima ? { animation: `vitrine-zoom ${DURACAO}ms ease-out forwards`, animationPlayState: rodando ? 'running' : 'paused' } : undefined} />
                </div>
            ))}
            {trocando && efeito === 'diagonal' && <span key={par.vez} aria-hidden className="vitrine-luz absolute inset-y-[-20%] w-[18%] z-[3] pointer-events-none" />}
        </>
    );
};

const Cabecalho = () => (
    <div className="flex items-baseline justify-between px-4">
        <span className="text-[10px] font-bold uppercase tracking-[.14em] text-[#CFC7D6]">Agora nas lojas da cidade</span>
        <span className="text-[10px] font-bold uppercase tracking-[.1em] text-[#FF6A1A] flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-[#3BD16F] shadow-[0_0_6px_#3BD16F]" />ao vivo
        </span>
    </div>
);

/** Formato escolhido no Super Admin: 'faixa' (um quadro largo) ou 'dois' (dois quadros em pé lado a lado). */
export const VitrineProdutos: React.FC<Props & { formato: 'faixa' | 'dois' }> = ({ formato, ...p }) =>
    formato === 'dois' && p.itens.length >= 2 ? <VitrineDupla {...p} /> : <VitrineFaixa {...p} />;

const VitrineFaixa: React.FC<Props> = ({ itens, lojas, movimento }) => {
    const [atual, setAtual] = useState(0);
    const [pausado, setPausado] = useState(false);
    const [falhas, setFalhas] = useState<Set<string>>(new Set());
    const toqueX = useRef<number | null>(null);
    const lista = itens.filter(p => !falhas.has(String(p.id)));
    const total = lista.length;

    const ir = useCallback((i: number) => setAtual(total ? (i + total) % total : 0), [total]);
    useEffect(() => { if (atual >= total && total) setAtual(0); }, [atual, total]);
    // tempo que falta no quadro atual: segurar o dedo pausa e soltar continua de onde parou
    const resto = useRef(DURACAO);
    useEffect(() => { resto.current = DURACAO; }, [atual]);
    useEffect(() => {
        if (pausado || total < 2) return;
        const ini = performance.now();
        const t = setTimeout(() => ir(atual + 1), resto.current);
        return () => { clearTimeout(t); resto.current = Math.max(200, resto.current - (performance.now() - ini)); };
    }, [atual, pausado, total, ir]);

    if (!total) return null;
    const p = lista[Math.min(atual, total - 1)];
    const loja = lojas[p.store_id];

    return (
        <section className="flex flex-col gap-2">
            <Cabecalho />
            <div
                style={corte(14)}
                className="relative mx-4 h-[140px] bg-black overflow-hidden select-none touch-pan-y"
                onPointerDown={e => { if (!(e.target as HTMLElement).closest('a')) setPausado(true); }}
                onPointerUp={() => setPausado(false)} onPointerLeave={() => setPausado(false)} onPointerCancel={() => setPausado(false)}
                onTouchStart={e => { toqueX.current = e.touches[0].clientX; }}
                onTouchEnd={e => {
                    if (toqueX.current === null) return;
                    const dx = e.changedTouches[0].clientX - toqueX.current; toqueX.current = null;
                    if (Math.abs(dx) > 40) ir(atual + (dx < 0 ? 1 : -1));
                }}
            >
                <Fotos itens={lista} atual={atual} movimento={movimento} rodando={!pausado} comNome onFalha={id => setFalhas(f => new Set(f).add(String(id)))} />
                <div className="absolute inset-0 z-[4] bg-[linear-gradient(180deg,rgba(0,0,0,.55)_0%,rgba(0,0,0,0)_32%,rgba(0,0,0,0)_48%,rgba(0,0,0,.88)_100%)]" />
                {total > 1 && (
                    <div className="absolute top-[7px] left-2.5 right-2.5 flex gap-1 z-10">
                        {(total > 8 ? [p] : lista).map((q, j) => { const i = total > 8 ? atual : j; return (
                            <i key={q.id} className="flex-1 h-[3px] bg-white/30 overflow-hidden">
                                <b key={`${atual}-${i}`} className="block h-full bg-[#FF6A1A] shadow-[0_0_6px_#FF6A1A]"
                                    style={i < atual ? { width: '100%' } : i === atual ? { width: '100%', animation: `vitrine-barra ${DURACAO}ms linear`, animationPlayState: pausado ? 'paused' : 'running' } : { width: 0 }} />
                            </i>
                        ); })}
                    </div>
                )}
                {loja && (
                    <div className="absolute top-4 left-2.5 right-2.5 flex items-center gap-[7px] z-10 text-[#F7EFE4]">
                        <span style={corte(6)} className="w-[26px] h-[26px] shrink-0 overflow-hidden bg-black flex items-center justify-center text-[13px] font-black">
                            {loja.logo_url ? <img src={loja.logo_url} alt="" className="w-full h-full object-cover" /> : loja.name.charAt(0).toUpperCase()}
                        </span>
                        <div className="min-w-0">
                            <b className="block text-[11.5px] leading-tight truncate">{loja.name}</b>
                            {loja.categoria && <span className="block text-[10px] text-[#CFC7D6] truncate">{loja.categoria}</span>}
                        </div>
                    </div>
                )}
                {/* toque nas laterais: volta / passa */}
                <button type="button" aria-label="Produto anterior" onClick={() => ir(atual - 1)} className="absolute top-[46px] bottom-[44px] left-0 w-[35%] z-10" />
                <button type="button" aria-label="Próximo produto" onClick={() => ir(atual + 1)} className="absolute top-[46px] bottom-[44px] right-0 w-[35%] z-10" />
                <div className="absolute left-2.5 right-2 bottom-2 z-20 flex items-end justify-between gap-2.5 text-[#F7EFE4]">
                    <div key={p.id} className="vitrine-texto min-w-0">
                        <h4 style={{ fontFamily: 'Anton, sans-serif' }} className="text-[16px] tracking-wide uppercase leading-none truncate">{p.name}</h4>
                        <p style={{ fontFamily: 'Anton, sans-serif', textShadow: '0 0 10px rgba(255,106,26,.5)' }} className="text-[15px] text-[#FF6A1A] mt-1 leading-none">
                            {p.aPartirDe && <span className="text-[10px] mr-1 align-middle">a partir de</span>}{reais(p.preco)}
                        </p>
                    </div>
                    {loja && (
                        <Link to={`/${loja.slug}`} style={{ ...corte(8), fontFamily: 'Anton, sans-serif' }}
                            className="shrink-0 px-2.5 py-1.5 bg-[#FF6A1A] text-black text-[12px] tracking-wider uppercase flex items-center gap-1">
                            Pedir <ArrowRight size={13} />
                        </Link>
                    )}
                </div>
            </div>
            <Animacoes />
        </section>
    );
};

const Animacoes = () => <style>{`
@keyframes vitrine-zoom{from{transform:scale(1.03)}to{transform:scale(1.18) translate(-3%,-2%)}}
@keyframes vitrine-barra{from{width:0}to{width:100%}}
@keyframes vitrine-diagonal{from{clip-path:polygon(100% 0,100% 0,100% 100%,100% 100%)}to{clip-path:polygon(-40% 0,100% 0,100% 100%,-10% 100%)}}
@keyframes vitrine-circulo{from{clip-path:circle(0% at 72% 62%)}to{clip-path:circle(150% at 72% 62%)}}
@keyframes vitrine-cortina{from{clip-path:inset(100% 0 0 0);transform:translateY(12%)}to{clip-path:inset(0 0 0 0);transform:none}}
@keyframes vitrine-mergulho{from{opacity:0;transform:scale(1.55);filter:blur(14px) brightness(1.7)}to{opacity:1;transform:none;filter:none}}
@keyframes vitrine-sai{to{transform:scale(.9);filter:brightness(.35)}}
@keyframes vitrine-luz{from{left:105%}to{left:-45%}}
.vitrine-luz{background:linear-gradient(90deg,transparent,rgba(255,106,26,.85),transparent);transform:skewX(-14deg);mix-blend-mode:screen;animation:vitrine-luz 900ms cubic-bezier(.7,0,.2,1) both}
@keyframes vitrine-texto{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:none}}
.vitrine-texto{animation:vitrine-texto 500ms 350ms ease-out both}
@media (prefers-reduced-motion:reduce){.vitrine-texto{animation:none}}
`}</style>;

/**
 * Dois quadros em pé lado a lado. Cada lado tem a sua fila (produtos alternados da sequência, que já vem
 * uma loja por vez, então os dois lados mostram lojas diferentes). O lado esquerdo troca, 2 s depois o direito.
 * Tocar no quadro abre a loja; arrastar passa aquele lado; segurar pausa os dois.
 */
const VitrineDupla: React.FC<Props> = ({ itens, lojas, movimento }) => {
    const [falhas, setFalhas] = useState<Set<string>>(new Set());
    const [pausado, setPausado] = useState(false);
    const lista = itens.filter(p => !falhas.has(String(p.id)));
    // Os dois lados andam na mesma sequência de 2 em 2: o esquerdo nas posições 0, 2, 4..., o direito em 1, 3, 5...
    // Como a sequência já vem uma loja por vez, os lados mostram lojas diferentes; com total ímpar eles se alternam
    // sem nunca mostrar o mesmo produto. Com 2 fotos cada quadro fica com a sua; só com 1 usa o quadro largo.
    const passo = lista.length > 2 ? 2 : 0;
    const falhou = useCallback((id: string | number) => setFalhas(f => new Set(f).add(String(id))), []);
    if (lista.length < 2) return <VitrineFaixa itens={lista} lojas={lojas} movimento={movimento} />;
    return (
        <section className="flex flex-col gap-2">
            <Cabecalho />
            <div className="grid grid-cols-2 gap-2 px-4"
                onPointerDown={() => setPausado(true)} onPointerUp={() => setPausado(false)} onPointerLeave={() => setPausado(false)} onPointerCancel={() => setPausado(false)}>
                {[0, 1].map(i => <QuadroLado key={i} itens={lista} inicio={i} passo={passo} lojas={lojas} movimento={movimento} atraso={i * (DURACAO / 2)} pausado={pausado} onFalha={falhou} />)}
            </div>
            <Animacoes />
        </section>
    );
};

const QuadroLado: React.FC<Props & { inicio: number; passo: number; atraso: number; pausado: boolean; onFalha: (id: string | number) => void }> = ({ itens, inicio, passo, lojas, movimento, atraso, pausado, onFalha }) => {
    const [atual, setAtual] = useState(inicio);
    const [comecou, setComecou] = useState(atraso === 0);
    const total = itens.length;
    const toqueX = useRef<number | null>(null);
    const arrastou = useRef(false);
    const ir = useCallback((i: number) => setAtual(total ? (i + total) % total : 0), [total]);
    useEffect(() => { if (atual >= total && total) setAtual(0); }, [atual, total]);
    // o lado direito espera meio ciclo antes de começar a trocar
    useEffect(() => { if (comecou) return; const t = setTimeout(() => setComecou(true), atraso); return () => clearTimeout(t); }, [comecou, atraso]);
    const resto = useRef(DURACAO);
    useEffect(() => { resto.current = DURACAO; }, [atual]);
    useEffect(() => {
        if (!comecou || pausado || !passo) return;
        const ini = performance.now();
        const t = setTimeout(() => ir(atual + passo), resto.current);
        return () => { clearTimeout(t); resto.current = Math.max(200, resto.current - (performance.now() - ini)); };
    }, [atual, pausado, passo, ir, comecou]);
    if (!total) return null;
    const p = itens[Math.min(atual, total - 1)];
    const loja = lojas[p.store_id];
    const rodando = comecou && !pausado;
    return (
        <Link to={loja ? `/${loja.slug}` : '#'} style={corte(12)} aria-label={`${p.name}${loja ? ` na ${loja.name}` : ''}`}
            className="relative block aspect-[3/4] bg-black overflow-hidden select-none touch-pan-y"
            onClick={e => { if (arrastou.current) { e.preventDefault(); arrastou.current = false; } }}
            onTouchStart={e => { toqueX.current = e.touches[0].clientX; arrastou.current = false; }}
            onTouchEnd={e => {
                if (toqueX.current === null) return;
                const dx = e.changedTouches[0].clientX - toqueX.current; toqueX.current = null;
                if (Math.abs(dx) > 30 && passo) { arrastou.current = true; ir(atual + (dx < 0 ? passo : -passo)); }
            }}>
            <Fotos itens={itens} atual={atual} movimento={movimento} rodando={rodando} defasagem={inicio * 2} onFalha={onFalha} />
            <div className="absolute inset-0 z-[4] bg-[linear-gradient(180deg,rgba(0,0,0,.5)_0%,rgba(0,0,0,0)_28%,rgba(0,0,0,0)_45%,rgba(0,0,0,.9)_100%)]" />
            {passo > 0 && (
                <i className="absolute top-1.5 left-2 right-2 h-[2px] bg-white/30 overflow-hidden z-10">
                    <b key={`${atual}-${comecou}`} className="block h-full bg-[#FF6A1A]"
                        style={comecou ? { width: '100%', animation: `vitrine-barra ${DURACAO}ms linear`, animationPlayState: rodando ? 'running' : 'paused' } : { width: 0 }} />
                </i>
            )}
            {loja && (
                <span className="absolute top-3.5 left-2 right-2 z-10 flex items-center gap-1.5 text-[#F7EFE4]">
                    <span style={corte(5)} className="w-[22px] h-[22px] shrink-0 overflow-hidden bg-black flex items-center justify-center text-[11px] font-black">
                        {loja.logo_url ? <img src={loja.logo_url} alt="" className="w-full h-full object-cover" /> : loja.name.charAt(0).toUpperCase()}
                    </span>
                    <b className="text-[10.5px] leading-tight truncate">{loja.name}</b>
                </span>
            )}
            <span key={p.id} className="vitrine-texto absolute left-2 right-2 bottom-2 z-10 text-[#F7EFE4]">
                <span style={{ fontFamily: 'Anton, sans-serif' }} className="block text-[14px] tracking-wide uppercase leading-[1.05] line-clamp-2">{p.name}</span>
                <span className="mt-1 flex items-center justify-between gap-1">
                    <span style={{ fontFamily: 'Anton, sans-serif', textShadow: '0 0 10px rgba(255,106,26,.5)' }} className="text-[13px] text-[#FF6A1A] leading-none truncate">
                        {p.aPartirDe && <span className="text-[9px] mr-0.5">a partir de</span>}{reais(p.preco)}
                    </span>
                    <span style={corte(5)} className="shrink-0 w-[22px] h-[22px] bg-[#FF6A1A] text-black flex items-center justify-center"><ArrowRight size={13} /></span>
                </span>
            </span>
        </Link>
    );
};
