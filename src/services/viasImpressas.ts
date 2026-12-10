// Lembra, por pedido, quais vias já saíram numa tentativa que falhou em parte (ex.: cliente saiu, cozinha não).
// Sem isto a nova tentativa reimprimiria o cupom do cliente a cada 30 segundos. Também guarda o job_id de cada via:
// se a resposta se perder no caminho, a Impressora Pede Aki reconhece o mesmo id e não imprime de novo.
// Quando todas as vias saem, o pedido é esquecido (um item novo igual ao anterior volta a imprimir normalmente).

interface Via { job: string; saiu?: boolean }
type Registro = Record<string, { em: number; vias: Record<string, Via> }>;

const CHAVE = 'pedeaki_vias_impressas';
const VALIDADE = 12 * 3600 * 1000;
let reserva: Registro = {};

const ler = (): Registro => {
    try { return JSON.parse(localStorage.getItem(CHAVE) || '{}'); } catch { return reserva; }
};
const gravar = (r: Registro) => {
    reserva = r;
    try { localStorage.setItem(CHAVE, JSON.stringify(r)); } catch { /* fica só na memória */ }
};

const resumo = (s: string) => {
    let h = 5381;
    for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
    return (h >>> 0).toString(36);
};
const novoId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

export function memoriaDasVias(pedidoId: string | undefined, reimpressaoManual: boolean) {
    const id = pedidoId || novoId();
    const todos = ler();
    for (const k of Object.keys(todos)) if (Date.now() - todos[k].em > VALIDADE) delete todos[k];
    if (reimpressaoManual) delete todos[id];
    gravar(todos);

    return {
        preparar(via: string, conteudo: string) {
            const chave = `${via}:${resumo(conteudo)}`;
            const r = ler();
            const pedido = r[id] || (r[id] = { em: Date.now(), vias: {} });
            const v = pedido.vias[chave] || (pedido.vias[chave] = { job: novoId() });
            gravar(r);
            return {
                jaSaiu: !!v.saiu,
                jobId: v.job,
                saiu() {
                    const agora = ler();
                    const x = agora[id]?.vias[chave];
                    if (x) { x.saiu = true; gravar(agora); }
                },
            };
        },
        concluir() {
            const r = ler();
            delete r[id];
            gravar(r);
        },
    };
}
