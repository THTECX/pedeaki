// Conversa do painel (PWA) com a Impressora Pede Aki, o vigia de impressão que roda no PC da loja
// (fonte em impressora/). Ele usa a porta 5055. O servidor de impressão do exe antigo usa a 5050 e responde nas
// mesmas rotas básicas (/health, /printers, /print): o painel procura o vigia primeiro e depois o antigo.
//
// O vigia não fala com o banco nem guarda chave: quem faz isso é o painel, que já está logado.

const URL_VIGIA = 'http://127.0.0.1:5055';
const URL_ANTIGO = 'http://127.0.0.1:5050';
let urlEmUso = URL_VIGIA;
const noExe = () => typeof window !== 'undefined' && !!(window as any).electron;
/** Onde está quem imprime neste computador (o que respondeu na última conferência). */
export const urlDeImpressao = () => (noExe() ? URL_ANTIGO : urlEmUso);

export interface ImpressoraVigia { Name: string; IsDefault: boolean; Offline?: boolean; Extra?: boolean }

export interface StatusVigia {
    version: string;
    variante: 'win7' | 'win10';
    pc: string;
    windows: string;
    loja_id: string;
    loja_nome: string;
    confirmar: boolean;
    espera: number;
    impressos: number;
    inicia_com_windows: boolean;
    erros: string[];
    impressoras: ImpressoraVigia[];
}

/** 'bloqueado' = o Chrome está com a permissão de acesso ao computador negada para este site. */
export type SituacaoVigia = 'verificando' | 'ligado' | 'desligado' | 'bloqueado';

export interface EstadoVigia {
    situacao: SituacaoVigia;
    version?: string;
    variante?: 'win7' | 'win10';
    /** true quando quem responde é o vigia novo (o exe antigo não tem /status, /comando...). */
    ehVigia?: boolean;
}

/** O vigia só existe para Windows: celular e tablet não ficam procurando (nem pedindo permissão). */
export const podeTerVigia = () => typeof navigator !== 'undefined' && /Windows NT/.test(navigator.userAgent);

export const arquivoDoVigia = () =>
    /Windows NT 6\.[01]/.test(navigator.userAgent) ? '/agente-impressora/ImpressoraPedeaki-Win7.exe' : '/agente-impressora/ImpressoraPedeaki.exe';

/** Chrome 142+ pede permissão para um site falar com o próprio computador. Navegadores antigos: 'sem-suporte'. */
export async function permissaoDoComputador(): Promise<'granted' | 'denied' | 'prompt' | 'sem-suporte'> {
    const permissoes = (navigator as any).permissions;
    if (!permissoes?.query) return 'sem-suporte';
    for (const name of ['loopback-network', 'local-network-access']) {
        try {
            return (await permissoes.query({ name })).state;
        } catch { /* este navegador não conhece o nome: tenta o próximo */ }
    }
    return 'sem-suporte';
}

async function chamar(caminho: string, corpo?: unknown, limiteMs = 5000, base = urlDeImpressao()): Promise<Response> {
    const controle = new AbortController();
    const t = setTimeout(() => controle.abort(), limiteMs);
    try {
        return await fetch(base + caminho, {
            signal: controle.signal,
            ...(corpo === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) }),
        });
    } finally {
        clearTimeout(t);
    }
}

/** Chama o vigia e devolve o JSON; erro vem com a mensagem que ele mandou. */
export async function pedirAoVigia<T = any>(caminho: string, corpo?: unknown, limiteMs = 15000): Promise<T> {
    let resposta: Response;
    try {
        resposta = await chamar(caminho, corpo, limiteMs);
    } catch {
        throw new Error('A Impressora Pede Aki não respondeu neste computador.');
    }
    const json: any = await resposta.json().catch(() => ({}));
    if (!resposta.ok) throw new Error(json?.message || `A Impressora Pede Aki recusou (${resposta.status}).`);
    return json as T;
}

export async function consultarVigia(): Promise<EstadoVigia> {
    const permissao = await permissaoDoComputador();
    if (permissao === 'denied') return { situacao: 'bloqueado' };
    for (const base of noExe() ? [URL_ANTIGO] : [URL_VIGIA, URL_ANTIGO]) {
        try {
            // Enquanto o Chrome está perguntando "permitir?", o pedido fica parado: dá tempo de a pessoa responder.
            const r = await chamar('/health', undefined, permissao === 'prompt' ? 60000 : 3000, base);
            if (!r.ok) continue;
            const j: any = await r.json().catch(() => ({}));
            urlEmUso = base;
            return { situacao: 'ligado', version: j.version, variante: j.variante, ehVigia: j.agent === 'impressora-pedeaki' };
        } catch { /* ninguém nesta porta */ }
    }
    return { situacao: (await permissaoDoComputador()) === 'denied' ? 'bloqueado' : 'desligado' };
}

const maiorQue = (a: string, b: string) => {
    const x = a.split('.').map(Number), y = b.split('.').map(Number);
    for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
    return false;
};

const emBase64 = (dados: ArrayBuffer) => {
    const b = new Uint8Array(dados);
    let s = '';
    for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, Array.from(b.subarray(i, i + 0x8000)));
    return btoa(s);
};

/**
 * Atualiza o vigia sozinho quando o site publica uma versão maior. O vigia confere a assinatura e,
 * se a versão nova não ligar, volta para a anterior. Devolve a versão enviada, ou null se não precisava.
 */
export async function atualizarVigiaSeNecessario(estado: EstadoVigia): Promise<string | null> {
    if (!estado.ehVigia || !estado.version || !estado.variante) return null;
    const r = await fetch('/agente-impressora/versao.json', { cache: 'no-store' });
    if (!r.ok) return null;
    const publicado: any = await r.json();
    const alvo = publicado?.[estado.variante];
    if (!alvo || !maiorQue(publicado.versao, estado.version)) return null;
    const exe = await fetch(`${alvo.arquivo}?v=${publicado.versao}`, { cache: 'no-store' });
    if (!exe.ok) return null;
    await pedirAoVigia('/atualizar', { content_b64: emBase64(await exe.arrayBuffer()), assinatura_b64: alvo.assinatura }, 60000);
    return publicado.versao;
}
