/**
 * Importar cardápio com IA (Super Admin). Duas ações, só para o administrador da plataforma:
 *  - 'ler': manda fotos, PDF ou texto para o Gemini e devolve categorias e produtos (nome, descrição, preço).
 *           NÃO grava nada: a tela mostra para o Ikarus revisar.
 *  - 'importar': grava o que foi revisado nas categorias e nos produtos da loja escolhida.
 *
 * Variáveis na Vercel: GEMINI_API_KEY (Google AI Studio, plano grátis); opcional GEMINI_MODELO.
 */
import { criarClientes } from './_asaas.js';

const enc = encodeURIComponent;
const MODELOS_PADRAO = ['gemini-2.5-flash', 'gemini-flash-latest'];
const TIPOS = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
const LIMITE_BYTES = 4 * 1024 * 1024; // corpo da Vercel aceita ~4,5 MB

const INSTRUCAO = `Você recebe o cardápio de um restaurante ou lanchonete brasileiro (foto, PDF ou texto).
Extraia TODOS os produtos à venda, agrupados nas categorias do próprio cardápio.
Regras:
- nome: como está no cardápio, com a primeira letra maiúscula. Sem o preço no nome.
- descricao: ingredientes ou detalhes que aparecem junto do produto; vazio se não houver. Não invente.
- preco: número em reais (ex.: 25.9). Se não der para ler com certeza, use null.
- Produto com vários tamanhos ou versões com preços diferentes (P/M/G, 300 ml/500 ml, simples/duplo):
  crie um produto para cada um, com o tamanho no fim do nome, ex.: "Pizza Calabresa (G)".
- Se o cardápio não tiver categorias, agrupe por tipo (Lanches, Bebidas, Porções...).
- Ignore telefone, endereço, horário, taxa de entrega e textos de propaganda.
- Adicionais ou complementos vendidos à parte (ex.: "Adicional bacon R$ 4"): coloque numa categoria "Adicionais".`;

const ESQUEMA = {
    type: 'OBJECT',
    properties: {
        categorias: {
            type: 'ARRAY',
            items: {
                type: 'OBJECT',
                properties: {
                    nome: { type: 'STRING' },
                    itens: {
                        type: 'ARRAY',
                        items: {
                            type: 'OBJECT',
                            properties: { nome: { type: 'STRING' }, descricao: { type: 'STRING' }, preco: { type: 'NUMBER', nullable: true } },
                            required: ['nome', 'preco'],
                        },
                    },
                },
                required: ['nome', 'itens'],
            },
        },
    },
    required: ['categorias'],
};

const limpa = (s, max) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const preco = (v) => {
    if (v === null || v === undefined || v === '') return null;
    const n = typeof v === 'number' ? v : Number(String(v).replace(/[^\d,.-]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'));
    return Number.isFinite(n) && n >= 0 && n < 100000 ? Math.round(n * 100) / 100 : null;
};

/** Arruma o que veio da IA: tira vazios, junta categorias de mesmo nome, limita tamanhos. */
export function normalizar(bruto) {
    const mapa = new Map();
    for (const c of (bruto && Array.isArray(bruto.categorias) ? bruto.categorias : [])) {
        const nome = limpa(c && c.nome, 60) || 'Outros';
        const chave = nome.toLowerCase();
        if (!mapa.has(chave)) mapa.set(chave, { nome, itens: [] });
        for (const i of (c && Array.isArray(c.itens) ? c.itens : [])) {
            const n = limpa(i && i.nome, 120);
            if (!n) continue;
            mapa.get(chave).itens.push({ nome: n, descricao: limpa(i.descricao, 500), preco: preco(i.preco) });
        }
    }
    return [...mapa.values()].filter(c => c.itens.length > 0);
}

async function admin({ authorization, env, buscar }) {
    if (!/^Bearer .{20,}/.test(authorization || '')) return false;
    const base = env.SUPABASE_URL || env.VITE_SUPABASE_URL;
    const anon = env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY;
    const r = await buscar(`${base}/rest/v1/rpc/carteira_sou_admin`, { method: 'POST', headers: { apikey: anon, Authorization: authorization, 'Content-Type': 'application/json' }, body: '{}' });
    return r.ok && (await r.json().catch(() => false)) === true;
}

async function ler(corpo, { env, buscar }) {
    if (!env.GEMINI_API_KEY) return { status: 500, corpo: { erro: 'Falta a GEMINI_API_KEY na Vercel.' } };
    const arquivos = Array.isArray(corpo.arquivos) ? corpo.arquivos : [];
    const texto = limpa(corpo.texto, 30000);
    if (!arquivos.length && !texto) return { status: 400, corpo: { erro: 'Mande uma foto, um PDF ou cole o texto do cardápio.' } };
    if (arquivos.length > 8) return { status: 400, corpo: { erro: 'No máximo 8 arquivos por vez.' } };
    let total = 0;
    const partes = [{ text: INSTRUCAO }];
    for (const a of arquivos) {
        if (!a || !TIPOS.includes(a.tipo) || typeof a.base64 !== 'string') return { status: 400, corpo: { erro: 'Arquivo não aceito. Use foto (JPG, PNG) ou PDF.' } };
        total += a.base64.length * 0.75;
        partes.push({ inline_data: { mime_type: a.tipo, data: a.base64 } });
    }
    if (total > LIMITE_BYTES) return { status: 400, corpo: { erro: 'Arquivos grandes demais. Mande menos páginas por vez (ou PDF menor que 3 MB).' } };
    if (texto) partes.push({ text: `Cardápio em texto:\n${texto}` });

    const pedido = { contents: [{ role: 'user', parts: partes }], generationConfig: { temperature: 0.1, responseMimeType: 'application/json', responseSchema: ESQUEMA } };
    const modelos = env.GEMINI_MODELO ? [env.GEMINI_MODELO, ...MODELOS_PADRAO] : MODELOS_PADRAO;
    let ultimo = '';
    for (const modelo of modelos) {
        const r = await buscar(`https://generativelanguage.googleapis.com/v1beta/models/${enc(modelo)}:generateContent`, {
            method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY }, body: JSON.stringify(pedido),
        });
        const j = await r.json().catch(() => ({}));
        if (r.status === 404) { ultimo = `modelo ${modelo} não existe`; continue; }
        if (r.status === 429) return { status: 429, corpo: { erro: 'O limite grátis do Gemini foi atingido. Espere 1 minuto e tente de novo.' } };
        if (r.status === 400 || r.status === 403) {
            const m = (j.error && j.error.message) || '';
            return { status: 400, corpo: { erro: /api key/i.test(m) ? 'A GEMINI_API_KEY da Vercel não foi aceita pelo Google.' : `O Gemini recusou: ${m.slice(0, 200)}` } };
        }
        if (!r.ok) { ultimo = `Gemini ${r.status}`; continue; }
        const txt = (((j.candidates || [])[0] || {}).content || {}).parts?.map(p => p.text || '').join('') || '';
        let dados;
        try { dados = JSON.parse(txt); } catch { return { status: 502, corpo: { erro: 'A IA não conseguiu ler este cardápio. Tente uma foto mais nítida ou cole o texto.' } }; }
        const categorias = normalizar(dados);
        if (!categorias.length) return { status: 422, corpo: { erro: 'Não achei produtos nesse arquivo. Confira se é o cardápio e se a foto está nítida.' } };
        return { status: 200, corpo: { categorias, modelo } };
    }
    return { status: 502, corpo: { erro: `Não foi possível falar com o Gemini agora (${ultimo}). Tente de novo.` } };
}

async function importar(corpo, { sup }) {
    const storeId = corpo.store_id;
    if (typeof storeId !== 'string' || !/^[0-9a-f-]{36}$/i.test(storeId)) return { status: 400, corpo: { erro: 'Escolha a loja.' } };
    const [loja] = await sup(`/rest/v1/stores?id=eq.${enc(storeId)}&select=id`);
    if (!loja) return { status: 404, corpo: { erro: 'Loja não encontrada.' } };

    const categorias = normalizar({ categorias: corpo.categorias }).map(c => ({ ...c, itens: c.itens.filter(i => i.preco !== null) }))
        .filter(c => c.itens.length);
    const qtd = categorias.reduce((s, c) => s + c.itens.length, 0);
    if (!qtd) return { status: 400, corpo: { erro: 'Nada para importar (produto sem preço não entra).' } };
    if (qtd > 600) return { status: 400, corpo: { erro: 'Muitos produtos de uma vez (máximo 600).' } };

    const existentes = await sup(`/rest/v1/categories?store_id=eq.${enc(storeId)}&select=id,name`);
    const porNome = new Map((existentes || []).map(c => [String(c.name).trim().toLowerCase(), c.id]));
    let criadas = 0;
    const linhas = [];
    for (const c of categorias) {
        let id = porNome.get(c.nome.toLowerCase());
        if (!id) {
            const [nova] = await sup('/rest/v1/categories', { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ name: c.nome, store_id: storeId }) });
            id = nova.id; porNome.set(c.nome.toLowerCase(), id); criadas++;
        }
        for (const i of c.itens) {
            linhas.push({ store_id: storeId, category_id: id, name: i.nome, description: i.descricao || '', price: i.preco, is_available: true, eligible_for_combo: false, is_combo: false, selected_addons: [] });
        }
    }
    await sup('/rest/v1/menu_items', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(linhas) });
    return { status: 200, corpo: { ok: true, categorias_novas: criadas, produtos: linhas.length } };
}

export async function tratar({ authorization, corpo, env, buscar }) {
    corpo = corpo || {};
    if (corpo.acao !== 'ler' && corpo.acao !== 'importar') return { status: 400, corpo: { erro: 'acao invalida' } };
    if (!(await admin({ authorization, env, buscar }))) return { status: 401, corpo: { erro: 'Só o administrador do Pede Aki. Entre de novo.' } };
    const ctx = { env, buscar, ...criarClientes(env, buscar) };
    return corpo.acao === 'ler' ? ler(corpo, ctx) : importar(corpo, ctx);
}

export default async function handler(req, res) {
    if (req.method !== 'POST') { res.status(405).json({ erro: 'metodo' }); return; }
    try {
        const r = await tratar({ authorization: req.headers.authorization, corpo: typeof req.body === 'string' ? JSON.parse(req.body) : req.body, env: process.env, buscar: fetch });
        res.status(r.status).json(r.corpo);
    } catch (e) {
        console.error('cardapio-ia', e.message);
        res.status(502).json({ erro: 'Não foi possível concluir agora. Tente de novo.' });
    }
}
