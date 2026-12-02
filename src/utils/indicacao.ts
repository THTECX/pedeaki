/**
 * Indicação por código de motoboy (02/12/2026). O link do motoboy é https://site/?ref=CODIGO.
 * 1) Ao abrir o app com ?ref=, o código fica guardado no aparelho por 30 dias (capturarRefDaUrl, chamado no começo).
 * 2) Quando o cliente faz o pedido, o app avisa o banco (registrarIndicacaoSeHouver, em supabaseService). O banco só aceita cliente
 *    novo, telefone diferente do motoboy e uma indicação por telefone. Por enquanto só conta; bônus vem depois.
 */
const CHAVE = 'pedeaki_ref';
const VALIDADE_MS = 30 * 24 * 60 * 60 * 1000;
const FORMATO = /^[A-Z0-9]{3,12}$/;

export const capturarRefDaUrl = (): void => {
    try {
        // O link de cadastro de motoboy (/motoboy/cadastro?ref=) é de motoboy chamando motoboy: a página de cadastro lê sozinha.
        if (/^\/motoboy(\/|$)/.test(window.location.pathname || '')) return;
        const ref = new URLSearchParams(window.location.search).get('ref');
        const cod = (ref || '').trim().toUpperCase();
        if (FORMATO.test(cod)) localStorage.setItem(CHAVE, JSON.stringify({ cod, em: Date.now() }));
    } catch { /* sem armazenamento: a indicação não é guardada, o app segue normal */ }
};

export const refGuardado = (): string | null => {
    try {
        const j = JSON.parse(localStorage.getItem(CHAVE) || 'null');
        if (j && FORMATO.test(j.cod) && Date.now() - Number(j.em) < VALIDADE_MS) return j.cod;
        if (j) localStorage.removeItem(CHAVE);
    } catch { /* tudo bem */ }
    return null;
};

/** O app já avisou o banco (aceitou ou recusou): o código não precisa mais ficar guardado. */
export const limparRef = (): void => { try { localStorage.removeItem(CHAVE); } catch { /* tudo bem */ } };

export const linkDeIndicacao = (codigo: string): string => `${window.location.origin}/?ref=${encodeURIComponent(codigo)}`;

export const mensagemDeIndicacao = (codigo: string, nome?: string): string =>
    `Oi! Já conhece o Pede Aki? É o app das lojas de Tocantins: comida, agro e mais, entregue na sua porta. ` +
    `Peça por este link e me ajuda a trabalhar${nome ? ` (${nome.split(' ')[0]})` : ''}: ${linkDeIndicacao(codigo)}`;
