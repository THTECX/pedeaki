/**
 * Dados da empresa que aparecem nos Termos de Uso e na Política de Privacidade.
 * Preencha quando o CNPJ e o e-mail de contato estiverem definidos: o que ficar vazio simplesmente não aparece no texto.
 * Ao mudar o conteúdo dos textos de forma relevante, mude também a VERSAO_TERMOS: todo cliente volta a ver o aceite.
 */
export const EMPRESA = {
    nome: 'TECX SISTEMAS',
    razaoSocial: '',   // ex.: 'TECX SISTEMAS LTDA'
    cnpj: '39.748.426/0001-63',
    email: 'pedeakiofc@gmail.com', // e-mail de contato e do encarregado de dados (LGPD)
    cidade: 'Ubá',
    uf: 'MG',
};

export const PRODUTO = 'Pede Aki';
export const SITE = 'pedeaki.tecx.pro';

/** Versão dos textos. Guardada no aparelho do cliente e nos dados da conta do lojista ao aceitar. */
export const VERSAO_TERMOS = '2026-12-10';
export const DATA_TERMOS = '10 de dezembro de 2026';

export const identificacaoDaEmpresa = (): string => {
    const nome = EMPRESA.razaoSocial || EMPRESA.nome;
    const partes = [nome];
    if (EMPRESA.cnpj) partes.push(`CNPJ ${EMPRESA.cnpj}`);
    if (EMPRESA.cidade) partes.push(`${EMPRESA.cidade}/${EMPRESA.uf}`);
    return partes.join(', ');
};

export const foro = (): string => EMPRESA.cidade ? `foro da comarca de ${EMPRESA.cidade}, ${EMPRESA.uf}` : `foro da comarca da sede da ${EMPRESA.nome}`;
