/**
 * Mensagens que chegam no WhatsApp do Pede Aki (webhook do BTZap): confirma o telefone do cliente (SQL 37).
 *
 * O endereço é registrado pelo próprio banco quando o Super Admin salva a configuração: /api/whatsapp?s=SEGREDO.
 * Quem confere o segredo é o banco (whatsapp_receber), então aqui não há chave nem número guardado.
 */
export function lerMensagem(corpo) {
    const b = corpo || {};
    const m = b.message || b.data?.message || b.data || b;
    const chave = m.key || b.data?.key || {};
    const deMim = !!(m.fromMe ?? chave.fromMe ?? b.fromMe);
    const jid = m.sender_pn || m.chatid || chave.remoteJid || b.from || '';
    const grupo = !!(m.isGroup ?? String(m.chatid || chave.remoteJid || '').includes('@g.us'));
    const conteudo = typeof m.content === 'string' ? m.content : m.content?.text;
    const texto = m.text || conteudo || m.conversation || m.message?.conversation || m.extendedTextMessage?.text || m.message?.extendedTextMessage?.text || '';
    // "@lid" é um apelido interno do WhatsApp, não é o telefone
    const remetente = String(jid).includes('@lid') ? '' : String(jid).split('@')[0].replace(/\D/g, '');
    return { deMim, grupo, remetente, texto: String(texto).slice(0, 500) };
}

export async function tratar({ segredo, corpo, env, buscar }) {
    if (!segredo) return { status: 401, corpo: { erro: 'negado' } };
    const { deMim, grupo, remetente, texto } = lerMensagem(corpo);
    if (deMim || grupo || !remetente) return { status: 200, corpo: { ignorada: true } };
    const base = env.SUPABASE_URL || env.VITE_SUPABASE_URL;
    const chave = env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY;
    const r = await buscar(`${base}/rest/v1/rpc/whatsapp_receber`, {
        method: 'POST',
        headers: { apikey: chave, Authorization: `Bearer ${chave}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_segredo: segredo, p_remetente: remetente, p_texto: texto }),
    });
    if (!r.ok) return { status: r.status === 400 ? 401 : 502, corpo: { erro: 'não aceito' } };
    return { status: 200, corpo: await r.json() };
}

export default async function handler(req, res) {
    if (req.method !== 'POST') return res.status(200).send('Pede Aki');
    let corpo = req.body;
    if (typeof corpo === 'string') { try { corpo = JSON.parse(corpo); } catch (_) { corpo = null; } }
    try {
        const r = await tratar({ segredo: String(req.query?.s || ''), corpo, env: process.env, buscar: fetch });
        return res.status(r.status).json(r.corpo);
    } catch (e) {
        console.error('whatsapp', e.message);
        return res.status(500).json({ erro: 'falha' });
    }
}
