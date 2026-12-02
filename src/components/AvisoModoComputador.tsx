import React, { useEffect, useState } from 'react';

/**
 * Aviso discreto quando o celular está com "Site para computador" ligado sem querer: o navegador monta a página numa
 * tela larga (uns 980 px) e o app aparece pequeno numa coluna só (visto em 02/12/2026 num celular do Ikarus, inclusive
 * no app instalado, que herda a escolha do navegador). O site não consegue desligar esse modo sozinho; o botão mostra
 * o passo a passo. Fica no topo da página, sem cobrir nada, e dá para fechar (lembra até fechar o navegador).
 */
export const detectarModoComputador = (w: { innerWidth: number; screenWidth: number; toques: number }): boolean =>
    w.toques > 0 && w.screenWidth > 0 && w.screenWidth <= 600 && w.innerWidth > w.screenWidth * 1.4;

const CHAVE_FECHADO = 'pedeaki_aviso_computador_fechado';
const lerFechado = () => { try { return sessionStorage.getItem(CHAVE_FECHADO) === '1'; } catch { return false; } };

export const AvisoModoComputador: React.FC = () => {
    // fator de escala: no modo computador tudo aparece ~2,4x menor; o aviso se aumenta na mesma medida para ficar legível
    const [escala, setEscala] = useState(0);
    const [fechado, setFechado] = useState(lerFechado);
    const [passos, setPassos] = useState(false);

    useEffect(() => {
        const medir = () => {
            const d = { innerWidth: window.innerWidth, screenWidth: window.screen?.width || 0, toques: navigator.maxTouchPoints || 0 };
            setEscala(detectarModoComputador(d) ? d.innerWidth / d.screenWidth : 0);
        };
        medir();
        window.addEventListener('resize', medir);
        return () => window.removeEventListener('resize', medir);
    }, []);

    if (!escala || fechado) return null;
    const px = (n: number) => `${(n * escala).toFixed(1)}px`;
    const fechar = () => { setFechado(true); try { sessionStorage.setItem(CHAVE_FECHADO, '1'); } catch { /* tudo bem */ } };
    return (
        <div role="status" style={{ background: '#241F2B', color: '#F7EFE4', borderBottom: '1px solid #FF6A1A', padding: `${px(5)} ${px(10)}`, fontSize: px(12), lineHeight: 1.3, fontFamily: '"Space Grotesk", system-ui, sans-serif' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: px(8) }}>
                <span style={{ flex: 1 }}>O navegador está no modo computador, por isso o app aparece pequeno.</span>
                <button type="button" onClick={() => setPassos(p => !p)} style={{ background: '#FF6A1A', color: '#000', border: 0, fontWeight: 700, fontSize: px(11), padding: `${px(4)} ${px(8)}`, whiteSpace: 'nowrap' }}>
                    {passos ? 'Ocultar' : 'Voltar ao normal'}
                </button>
                <button type="button" onClick={fechar} aria-label="Fechar aviso" style={{ background: 'transparent', color: '#CFC7D6', border: 0, fontSize: px(16), lineHeight: 1, padding: `0 ${px(2)}` }}>×</button>
            </div>
            {passos && (
                <div style={{ marginTop: px(5), color: '#CFC7D6' }}>
                    <div>Chrome (Android): toque nos três pontinhos e desmarque "Site para computador".</div>
                    <div>iPhone (Safari): toque em "aA" ao lado do endereço e escolha "Ver site para dispositivos móveis".</div>
                </div>
            )}
        </div>
    );
};
