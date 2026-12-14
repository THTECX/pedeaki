import { useEffect } from 'react';

// PAINEL COMO APP (PWA) POR LOJA
// O manifesto padrão do site é o do cliente (abre "/", em retrato). Com o painel de uma loja aberto no navegador,
// trocamos o manifesto pelo do painel DAQUELA loja: "Instalar" cria um app separado que abre direto em
// /<loja>/admin, em tela cheia. Cada loja tem id próprio, então dois painéis convivem no mesmo PC.
// No exe (Electron) não faz nada.

interface LojaDoPainel { name?: string; slug: string }

export function manifestoDoPainel(origem: string, loja: LojaDoPainel) {
    const inicio = `${origem}/${loja.slug}/admin`;
    const nome = (loja.name || loja.slug).trim();
    return {
        id: inicio,
        name: `Painel Pede Aki - ${nome}`,
        short_name: `Painel ${nome}`.slice(0, 30),
        description: `Pedidos, cozinha e configurações - ${nome}`,
        start_url: inicio,
        scope: `${origem}/${loja.slug}`,
        display: 'standalone',
        orientation: 'any',
        theme_color: '#ea580c',
        background_color: '#111827',
        icons: [
            { src: `${origem}/pwa-192x192.png`, sizes: '192x192', type: 'image/png' },
            { src: `${origem}/pwa-512x512.png`, sizes: '512x512', type: 'image/png' },
            { src: `${origem}/pwa-512x512.png`, sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
        ],
    };
}

// Decisao de 14/12/2026: um app so (o Pede Aki). O painel nao instala mais um app separado por loja; quem abre o app
// instalado ja logado como lojista e levado ao painel (PortaDoAppInstalado, em App.tsx). Mude para true para voltar ao app por loja.
const PAINEL_COM_APP_PROPRIO = false;

const ehExe = () => !!(window as any).electron || window.location.protocol === 'file:';
let enderecoAtual = '';
let manifestoOriginal: string | null = null;

export function aplicarManifestoDoPainel(loja: LojaDoPainel) {
    if (ehExe() || !PAINEL_COM_APP_PROPRIO) return;
    let link = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
    if (!link) {
        link = document.createElement('link');
        link.rel = 'manifest';
        document.head.appendChild(link);
    }
    const atual = link.getAttribute('href');
    if (atual && !atual.startsWith('blob:')) manifestoOriginal = atual;
    const url = URL.createObjectURL(new Blob([JSON.stringify(manifestoDoPainel(window.location.origin, loja))], { type: 'application/manifest+json' }));
    link.setAttribute('href', url);
    if (enderecoAtual) URL.revokeObjectURL(enderecoAtual);
    enderecoAtual = url;
}

export function restaurarManifesto() {
    const link = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
    if (link && manifestoOriginal) link.setAttribute('href', manifestoOriginal);
}

/** Endereço do painel aberto direto (ex.: o app instalado): troca antes de o React montar. */
export function aplicarManifestoPeloEndereco() {
    const achado = window.location.pathname.match(/^\/([^/]+)\/admin\/?$/);
    if (achado) aplicarManifestoDoPainel({ slug: achado[1] });
}

export function useAdminManifest(loja: { name: string; slug: string } | null | undefined) {
    useEffect(() => {
        if (!loja) return;
        // um convite de instalação guardado antes da troca instalaria o app do cliente, não o painel
        if (!window.location.pathname.endsWith('/admin')) (window as any).deferredPrompt = null;
        aplicarManifestoDoPainel(loja);
        return restaurarManifesto;
    }, [loja?.slug, loja?.name]);
}
