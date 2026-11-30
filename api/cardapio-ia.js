/**
 * Importar cardápio com IA (Super Admin). Duas ações, só para o administrador da plataforma:
 *  - 'ler': manda fotos, PDF ou texto para o Gemini e devolve categorias e produtos (nome, descrição, preço).
 *           NÃO grava nada: a tela mostra para o Ikarus revisar.
 *  - 'importar': grava o que foi revisado nas categorias e nos produtos da loja escolhida.
 *
 *  - 'juntar': junta produtos separados por tamanho ("Especial (4 fatias)", "(8 fatias)") num produto só, com
 *           o grupo de variação. Fica o primeiro; os outros saem do cardápio.
 *  - 'pdf_enviar': PDF grande (até 50 MB) não cabe no corpo da Vercel (~4,5 MB). A tela pede aqui um endereço de
 *           envio assinado e sobe o PDF direto no Storage do Supabase (balde privado 'cardapio-ia'); o 'ler' busca
 *           de lá, manda para a API de arquivos do Gemini e apaga o PDF do Storage no fim.
 *  - 'chave_ver' / 'chave_salvar': a chave do Gemini colada pelo Ikarus no próprio Super Admin (fica em
 *           plataforma_segredos, nome 'gemini', que só a chave de serviço lê). Nunca volta para a tela.
 *
 * Chave: a do painel vale primeiro; sem ela, usa GEMINI_API_KEY da Vercel. Opcional GEMINI_MODELO.
 */
import crypto from 'node:crypto';
import { criarClientes } from './_asaas.js';

const enc = encodeURIComponent;
const MODELOS_PADRAO = ['gemini-2.5-flash', 'gemini-flash-latest'];
const TIPOS = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
const LIMITE_BYTES = 4 * 1024 * 1024; // corpo da Vercel aceita ~4,5 MB
const BALDE = 'cardapio-ia';
const PDF_MAX = 50 * 1024 * 1024; // máximo do Supabase grátis por arquivo
const CAMINHO_PDF = /^[0-9a-f]{32}\.pdf$/;

const INSTRUCAO = `Você recebe o cardápio de um restaurante ou lanchonete brasileiro (foto, PDF ou texto).
Extraia TODOS os produtos à venda, agrupados nas categorias do próprio cardápio.
Regras:
- nome: como está no cardápio, com a primeira letra maiúscula. Sem o preço no nome.
- descricao: ingredientes ou detalhes que aparecem junto do produto; vazio se não houver. Não invente.
- preco: número em reais (ex.: 25.9). Se não der para ler com certeza, use null.
- Produto com vários tamanhos ou versões com preços diferentes (P/M/G, 4/8/10 fatias, 20/30/35 cm, 300 ml/500 ml,
  simples/duplo, numeração): crie UM produto só, com a lista "tamanhos" (nome e preço de cada um, na ordem do cardápio)
  e em "grupo" o nome da medida (Tamanho, Fatias, Volume, Numeração). Escreva o nome de cada tamanho EXATAMENTE como
  o cardápio escreve ("8 fatias", "30 cm", "G", "500 ml"). Não troque fatias por P/M/G nem o contrário. Nesse caso,
  "preco" é o menor preço da lista.
- Se o tamanho tiver duas medidas no cardápio (ex.: "4 FATIAS" e embaixo "20cm"), use as duas: "4 fatias (20 cm)".
- Pizzaria costuma pôr UMA tabela de tamanhos e preços no topo da categoria (ex.: "4 fatias R$ 27, 8 fatias R$ 35,
  10 fatias R$ 60") e depois só a lista de sabores sem preço. Nesse caso, cada sabor da categoria é um produto com
  esses mesmos tamanhos e preços. Vale também para sabores que estão em OUTRA foto ou página com o mesmo título de
  categoria (ex.: duas páginas "Pizzas Tradicionais", só uma com a tabela de preços).
- Todo sabor ou produto tem nome (o título em destaque, ex.: "4 Queijos", "Frango com Cheddar"); os ingredientes
  embaixo vão em descricao, nunca no nome.
- Bordas, adicionais ou complementos com preço por tamanho (ex.: "Borda de Catupiry 20cm R$ 5, 30cm R$ 8"): coloque na
  categoria "Adicionais", um produto por borda, com os tamanhos.
- Produto de preço único: "tamanhos" vazio.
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
                            properties: {
                                nome: { type: 'STRING' }, descricao: { type: 'STRING' }, preco: { type: 'NUMBER', nullable: true },
                                grupo: { type: 'STRING', nullable: true },
                                tamanhos: { type: 'ARRAY', items: { type: 'OBJECT', properties: { nome: { type: 'STRING' }, preco: { type: 'NUMBER', nullable: true } }, required: ['nome', 'preco'] } },
                            },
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

/** Lista de tamanhos limpa: sem nome vazio nem repetido, no máximo 15. */
function tamanhosDe(lista) {
    const vistos = new Set();
    const saida = [];
    for (const t of Array.isArray(lista) ? lista : []) {
        const nome = limpa(t && t.nome, 40);
        const k = nome.toLowerCase();
        if (!nome || vistos.has(k)) continue;
        vistos.add(k);
        saida.push({ nome, preco: preco(t.preco) });
    }
    return saida.slice(0, 15);
}
const menorPreco = (ts) => { const ps = ts.map(t => t.preco).filter(p => p !== null); return ps.length ? Math.min(...ps) : null; };
const idCurto = () => crypto.randomUUID().replace(/-/g, '').slice(0, 8);
/** Grupo de variação no formato do app (src/utils/variacoes.ts). */
const grupoVariacao = (nome, tamanhos) => [{ id: idCurto(), nome: nome || 'Tamanho', modo: 'define', opcoes: tamanhos.map(t => ({ id: idCurto(), nome: t.nome, preco: t.preco, maxSabores: 1 })) }];
const itemValido = (i) => (i.tamanhos && i.tamanhos.length >= 2 ? i.tamanhos.every(t => t.preco !== null && t.preco > 0) : i.preco !== null);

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
            const tamanhos = tamanhosDe(i.tamanhos);
            const p = tamanhos.length >= 2 ? menorPreco(tamanhos) : preco(i.preco);
            mapa.get(chave).itens.push({ nome: n, descricao: limpa(i.descricao, 500), preco: p, grupo: tamanhos.length >= 2 ? (limpa(i.grupo, 40) || 'Tamanho') : null, tamanhos: tamanhos.length >= 2 ? tamanhos : [] });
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

async function chaveDoPainel(sup) {
    try { const [l] = await sup('/rest/v1/plataforma_segredos?nome=eq.gemini&select=valor'); return (l && l.valor) || ''; } catch { return ''; }
}

async function chaveVer({ env, sup }) {
    const painel = await chaveDoPainel(sup);
    return { status: 200, corpo: { configurada: !!(painel || env.GEMINI_API_KEY), origem: painel ? 'painel' : env.GEMINI_API_KEY ? 'vercel' : null } };
}

async function chaveSalvar(corpo, { buscar, sup }) {
    const chave = String(corpo.chave || '').trim();
    if (chave.length < 20 || chave.length > 200 || /\s/.test(chave)) return { status: 400, corpo: { erro: 'Essa chave não parece certa. Copie de novo no Google AI Studio.' } };
    // Testa no Google antes de guardar: chave errada não chega a ser salva.
    const r = await buscar('https://generativelanguage.googleapis.com/v1beta/models?pageSize=1', { headers: { 'x-goog-api-key': chave } });
    if (r.status === 400 || r.status === 401 || r.status === 403) return { status: 400, corpo: { erro: 'O Google não aceitou essa chave. Confira se copiou inteira.' } };
    await sup('/rest/v1/plataforma_segredos?on_conflict=nome', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ nome: 'gemini', valor: chave }) });
    return { status: 200, corpo: { ok: true } };
}

/** Endereço assinado para a tela subir o PDF direto no Storage. Cria o balde privado na primeira vez. */
async function pdfEnviar({ env, buscar }) {
    const base = env.SUPABASE_URL || env.VITE_SUPABASE_URL;
    const k = env.SUPABASE_SERVICE_ROLE_KEY;
    const h = { apikey: k, Authorization: `Bearer ${k}`, 'Content-Type': 'application/json' };
    const caminho = `${crypto.randomUUID().replace(/-/g, '')}.pdf`;
    const assinar = () => buscar(`${base}/storage/v1/object/upload/sign/${BALDE}/${caminho}`, { method: 'POST', headers: h, body: '{}' });
    let r = await assinar();
    if (!r.ok) {
        // balde ainda não existe: cria (privado, só PDF, até 50 MB) e tenta de novo
        await buscar(`${base}/storage/v1/bucket`, { method: 'POST', headers: h, body: JSON.stringify({ id: BALDE, name: BALDE, public: false, file_size_limit: PDF_MAX, allowed_mime_types: ['application/pdf'] }) });
        r = await assinar();
    }
    const j = await r.json().catch(() => ({}));
    const token = j.url && new URL(j.url, 'http://x').searchParams.get('token');
    if (!r.ok || !token) return { status: 502, corpo: { erro: 'Não consegui preparar o envio do PDF. Tente de novo.' } };
    return { status: 200, corpo: { balde: BALDE, caminho, token } };
}

/**
 * Busca o PDF que a tela subiu no Storage, manda para a API de arquivos do Gemini e devolve a parte do pedido.
 * O PDF sai do Storage logo depois (o Gemini apaga o dele sozinho em 48 h).
 */
async function pdfDoStorage(caminho, chave, { env, buscar }) {
    const base = env.SUPABASE_URL || env.VITE_SUPABASE_URL;
    const k = env.SUPABASE_SERVICE_ROLE_KEY;
    const h = { apikey: k, Authorization: `Bearer ${k}` };
    const url = `${base}/storage/v1/object/${BALDE}/${caminho}`;
    try {
        const r = await buscar(url, { headers: h });
        if (!r.ok) throw new Error('O PDF não chegou. Escolha o arquivo de novo.');
        const bytes = Buffer.from(await r.arrayBuffer());
        if (!bytes.length || bytes.length > PDF_MAX) throw new Error('PDF maior que 50 MB.');
        // envio em duas etapas da API de arquivos do Gemini
        const ini = await buscar('https://generativelanguage.googleapis.com/upload/v1beta/files', {
            method: 'POST',
            headers: { 'x-goog-api-key': chave, 'X-Goog-Upload-Protocol': 'resumable', 'X-Goog-Upload-Command': 'start', 'X-Goog-Upload-Header-Content-Length': String(bytes.length), 'X-Goog-Upload-Header-Content-Type': 'application/pdf', 'Content-Type': 'application/json' },
            body: JSON.stringify({ file: { display_name: 'cardapio.pdf' } }),
        });
        const destino = ini.headers.get('x-goog-upload-url');
        if (!ini.ok || !destino) throw new Error(ini.status === 429 ? 'O limite grátis do Gemini foi atingido. Espere 1 minuto e tente de novo.' : `O Gemini não aceitou o PDF (${ini.status}).`);
        const up = await buscar(destino, { method: 'POST', headers: { 'Content-Length': String(bytes.length), 'X-Goog-Upload-Offset': '0', 'X-Goog-Upload-Command': 'upload, finalize' }, body: bytes });
        const j = await up.json().catch(() => ({}));
        let arq = j.file;
        if (!up.ok || !arq || !arq.uri) throw new Error(`O Gemini não aceitou o PDF (${up.status}).`);
        // PDF grande pode ficar alguns segundos "processando"
        for (let t = 0; arq.state === 'PROCESSING' && t < 15; t++) {
            await new Promise(ok => setTimeout(ok, 2000));
            const g = await buscar(`https://generativelanguage.googleapis.com/v1beta/${arq.name}`, { headers: { 'x-goog-api-key': chave } });
            arq = (await g.json().catch(() => null)) || arq;
        }
        if (arq.state === 'FAILED') throw new Error('O Gemini não conseguiu abrir esse PDF. Tente exportar de novo ou mande fotos.');
        return { file_data: { mime_type: 'application/pdf', file_uri: arq.uri } };
    } finally {
        await buscar(url, { method: 'DELETE', headers: h }).catch(() => {});
    }
}

async function ler(corpo, { env, buscar, sup }) {
    const chave = (await chaveDoPainel(sup)) || env.GEMINI_API_KEY;
    if (!chave) return { status: 500, corpo: { erro: 'Falta a chave do Gemini. Cole a chave aqui no Super Admin.' } };
    const arquivos = Array.isArray(corpo.arquivos) ? corpo.arquivos : [];
    const texto = limpa(corpo.texto, 30000);
    if (!arquivos.length && !texto) return { status: 400, corpo: { erro: 'Mande uma foto, um PDF ou cole o texto do cardápio.' } };
    if (arquivos.length > 8) return { status: 400, corpo: { erro: 'No máximo 8 arquivos por vez.' } };
    let total = 0;
    const partes = [{ text: INSTRUCAO }];
    for (const a of arquivos) {
        if (a && a.tipo === 'application/pdf' && typeof a.caminho === 'string') {
            if (!CAMINHO_PDF.test(a.caminho)) return { status: 400, corpo: { erro: 'Arquivo não aceito.' } };
            try { partes.push(await pdfDoStorage(a.caminho, chave, { env, buscar })); }
            catch (e) { return { status: 400, corpo: { erro: e.message } }; }
            continue;
        }
        if (!a || !TIPOS.includes(a.tipo) || typeof a.base64 !== 'string') return { status: 400, corpo: { erro: 'Arquivo não aceito. Use foto (JPG, PNG) ou PDF.' } };
        total += a.base64.length * 0.75;
        partes.push({ inline_data: { mime_type: a.tipo, data: a.base64 } });
    }
    if (total > LIMITE_BYTES) return { status: 400, corpo: { erro: 'Arquivos grandes demais. Mande menos fotos por vez.' } };
    if (texto) partes.push({ text: `Cardápio em texto:\n${texto}` });

    const pedido = { contents: [{ role: 'user', parts: partes }], generationConfig: { temperature: 0.1, responseMimeType: 'application/json', responseSchema: ESQUEMA } };
    const modelos = env.GEMINI_MODELO ? [env.GEMINI_MODELO, ...MODELOS_PADRAO] : MODELOS_PADRAO;
    let ultimo = '';
    for (const modelo of modelos) {
        const r = await buscar(`https://generativelanguage.googleapis.com/v1beta/models/${enc(modelo)}:generateContent`, {
            method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': chave }, body: JSON.stringify(pedido),
        });
        const j = await r.json().catch(() => ({}));
        if (r.status === 404) { ultimo = `modelo ${modelo} não existe`; continue; }
        if (r.status === 429) return { status: 429, corpo: { erro: 'O limite grátis do Gemini foi atingido. Espere 1 minuto e tente de novo.' } };
        if (r.status === 400 || r.status === 403) {
            const m = (j.error && j.error.message) || '';
            return { status: 400, corpo: { erro: /api key/i.test(m) ? 'A chave do Gemini não foi aceita pelo Google. Cole uma chave nova.' : `O Gemini recusou: ${m.slice(0, 200)}` } };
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

    const categorias = normalizar({ categorias: corpo.categorias }).map(c => ({ ...c, itens: c.itens.filter(itemValido) }))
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
            const comTamanho = i.tamanhos && i.tamanhos.length >= 2;
            linhas.push({ store_id: storeId, category_id: id, name: i.nome, description: i.descricao || '', price: comTamanho ? menorPreco(i.tamanhos) : i.preco, is_available: true, eligible_for_combo: false, is_combo: false, selected_addons: [],
                variacoes: comTamanho ? grupoVariacao(i.grupo, i.tamanhos) : null });
        }
    }
    await sup('/rest/v1/menu_items', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(linhas) });
    return { status: 200, corpo: { ok: true, categorias_novas: criadas, produtos: linhas.length } };
}

/**
 * Juntar produtos separados por tamanho num só. Cada grupo: { ids: [produto de cada opção, na ordem], nome (do
 * produto final), grupo (Tamanho, Fatias...), opcoes: [{ nome, preco }] na mesma ordem dos ids }.
 * Fica o PRIMEIRO id (com a foto e a descrição dele); os outros são apagados. Se o banco não deixar apagar algum
 * (ligado a outra tabela), ele só sai do cardápio (indisponível).
 */
async function juntar(corpo, { sup }) {
    const storeId = corpo.store_id;
    if (typeof storeId !== 'string' || !/^[0-9a-f-]{36}$/i.test(storeId)) return { status: 400, corpo: { erro: 'Escolha a loja.' } };
    const grupos = Array.isArray(corpo.grupos) ? corpo.grupos.slice(0, 100) : [];
    if (!grupos.length) return { status: 400, corpo: { erro: 'Nada para juntar.' } };
    const todosIds = grupos.flatMap(g => (Array.isArray(g.ids) ? g.ids : [])).map(Number);
    if (todosIds.some(n => !Number.isInteger(n) || n <= 0) || new Set(todosIds).size !== todosIds.length) return { status: 400, corpo: { erro: 'Produtos repetidos ou inválidos.' } };
    const produtos = await sup(`/rest/v1/menu_items?store_id=eq.${enc(storeId)}&id=in.(${todosIds.join(',')})&select=id,category_id,variacoes`);
    const porId = new Map((produtos || []).map(p => [Number(p.id), p]));
    // confere tudo antes de mexer em qualquer coisa
    for (const g of grupos) {
        const ids = g.ids.map(Number);
        const opcoes = tamanhosDe(g.opcoes);
        if (ids.length < 2 || opcoes.length !== ids.length) return { status: 400, corpo: { erro: 'Cada grupo precisa de 2 ou mais produtos, um por tamanho, com nomes diferentes.' } };
        if (opcoes.some(o => o.preco === null || o.preco <= 0)) return { status: 400, corpo: { erro: `Falta preço em "${limpa(g.nome, 60)}".` } };
        if (!limpa(g.nome, 120)) return { status: 400, corpo: { erro: 'Dê o nome do produto final.' } };
        const ps = ids.map(id => porId.get(id));
        if (ps.some(p => !p)) return { status: 400, corpo: { erro: 'Algum produto não é desta loja ou já foi apagado. Abra de novo.' } };
        if (new Set(ps.map(p => p.category_id)).size !== 1) return { status: 400, corpo: { erro: `Os produtos de "${limpa(g.nome, 60)}" estão em categorias diferentes.` } };
        if (ps.some(p => Array.isArray(p.variacoes) && p.variacoes.length)) return { status: 400, corpo: { erro: `Algum produto de "${limpa(g.nome, 60)}" já tem variação.` } };
    }
    let juntados = 0, apagados = 0, escondidos = 0;
    for (const g of grupos) {
        const ids = g.ids.map(Number);
        const opcoes = tamanhosDe(g.opcoes);
        await sup(`/rest/v1/menu_items?id=eq.${ids[0]}&store_id=eq.${enc(storeId)}`, {
            method: 'PATCH', headers: { Prefer: 'return=minimal' },
            body: JSON.stringify({ name: limpa(g.nome, 120), price: menorPreco(opcoes), variacoes: grupoVariacao(limpa(g.grupo, 40), opcoes), is_available: true }),
        });
        for (const id of ids.slice(1)) {
            try { await sup(`/rest/v1/menu_items?id=eq.${id}&store_id=eq.${enc(storeId)}`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } }); apagados++; }
            catch { await sup(`/rest/v1/menu_items?id=eq.${id}&store_id=eq.${enc(storeId)}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ is_available: false }) }); escondidos++; }
        }
        juntados++;
    }
    return { status: 200, corpo: { ok: true, juntados, apagados, escondidos } };
}

export async function tratar({ authorization, corpo, env, buscar }) {
    corpo = corpo || {};
    if (!['ler', 'importar', 'juntar', 'pdf_enviar', 'chave_ver', 'chave_salvar'].includes(corpo.acao)) return { status: 400, corpo: { erro: 'acao invalida' } };
    if (!(await admin({ authorization, env, buscar }))) return { status: 401, corpo: { erro: 'Só o administrador do Pede Aki. Entre de novo.' } };
    const ctx = { env, buscar, ...criarClientes(env, buscar) };
    if (corpo.acao === 'chave_ver') return chaveVer(ctx);
    if (corpo.acao === 'chave_salvar') return chaveSalvar(corpo, ctx);
    if (corpo.acao === 'juntar') return juntar(corpo, ctx);
    if (corpo.acao === 'pdf_enviar') return pdfEnviar(ctx);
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
