/**
 * Chave secreta deste celular (SQL 35). Ela é registrada nos pedidos feitos aqui e é o que prova que o dono do telefone
 * pode criar o PIN: o número do pedido não serve, porque quem digita o telefone de outra pessoa consegue vê-lo.
 */
const NOME = 'pedeaki_chave';

export const chaveDoAparelho = (): string => {
    try {
        const guardada = localStorage.getItem(NOME);
        if (guardada && guardada.length >= 32) return guardada;
        const bytes = crypto.getRandomValues(new Uint8Array(32));
        const nova = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
        localStorage.setItem(NOME, nova);
        return nova;
    } catch {
        return ''; // navegador sem armazenamento: não cria PIN neste aparelho
    }
};
