/** Sessão do cliente neste aparelho (SQL 37): vai no cabeçalho das consultas por telefone. */
const CHAVE = 'pedeaki_cliente_sessao';
export const lerSessaoCliente = (): string => { try { return localStorage.getItem(CHAVE) || ''; } catch { return ''; } };
export const guardarSessaoCliente = (t: string): void => { try { t ? localStorage.setItem(CHAVE, t) : localStorage.removeItem(CHAVE); } catch { /* sem armazenamento: entra de novo na próxima */ } };

const CONSULTAS = /\/rest\/v1\/rpc\/(login_situacao|cliente_por_telefone|ultimo_pedido_por_telefone|selos_do_cliente|pontos_saldo|meu_codigo_indicacao)(\?|$)/;

/** fetch do Supabase: acrescenta a sessão só nas consultas que o banco trava. */
export const fetchComSessao = (entrada: RequestInfo | URL, opcoes?: RequestInit): Promise<Response> => {
    const url = typeof entrada === 'string' ? entrada : entrada instanceof URL ? entrada.href : entrada.url;
    const token = CONSULTAS.test(url) ? lerSessaoCliente() : '';
    if (!token) return fetch(entrada, opcoes);
    const headers = new Headers(opcoes?.headers);
    headers.set('x-pedeaki-sessao', token);
    return fetch(entrada, { ...opcoes, headers });
};
