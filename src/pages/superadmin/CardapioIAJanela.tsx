import React, { useEffect, useMemo, useState } from 'react';
import { supabase } from '../../services/supabaseService';
import { Janela, BotaoCancelar } from './Janela';
import { JuntarProdutos } from './JuntarProdutos';

/**
 * Importar cardápio com IA (Gemini). Fotos (câmera ou galeria), PDF ou texto colado -> a IA devolve categorias e
 * produtos -> o Ikarus revisa tudo aqui -> só então grava na loja. Nada entra sem passar pela revisão.
 */
interface ItemIA { nome: string; descricao: string; preco: number | null; grupo?: string | null; tamanhos?: { nome: string; preco: number | null }[] }
interface CategoriaIA { nome: string; itens: ItemIA[] }
interface TamanhoTela { nome: string; preco: string }
interface ItemTela { nome: string; descricao: string; preco: string; marcado: boolean; jaExiste: boolean; grupo: string; tamanhos: TamanhoTela[] }
interface CategoriaTela { nome: string; itens: ItemTela[] }
/** PDF pequeno vai em base64; PDF grande sobe antes no Storage e vai só o caminho. */
interface Arquivo { nome: string; tipo: string; base64?: string; caminho?: string; tamanho: number }

// caixa: sem largura (para w-24/w-28 valerem; com w-full junto o w-full ganha e espreme o nome no celular)
const caixa = 'min-w-0 rounded-lg border border-gray-600 bg-gray-700 p-2 text-white placeholder:text-gray-400 focus:ring-2 focus:ring-blue-500';
const campo = `w-full ${caixa}`;
const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const lerPreco = (s: string) => { const n = Number(String(s).replace(/[^\d,.]/g, '').replace(',', '.')); return s.trim() !== '' && Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null; };
const precoTexto = (n: number | null) => (n === null ? '' : n.toFixed(2).replace('.', ','));
/** Produto pronto para entrar: com tamanhos (2 ou mais, todos com preço) ou com preço único. */
const itemOk = (i: ItemTela) => !!i.nome.trim() && (i.tamanhos.length >= 2 ? i.tamanhos.every(t => t.nome.trim() && (lerPreco(t.preco) || 0) > 0) : lerPreco(i.preco) !== null);

/** Foto do celular (3 a 8 MB) vira um JPEG de até 1600 px (uns 300 KB): cabe no envio e a IA lê igual. */
async function comprimirFoto(f: File): Promise<Arquivo> {
    const bmp = await createImageBitmap(f);
    const escala = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * escala); c.height = Math.round(bmp.height * escala);
    c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
    const url = c.toDataURL('image/jpeg', 0.82);
    const base64 = url.split(',')[1];
    return { nome: f.name, tipo: 'image/jpeg', base64, tamanho: Math.round(base64.length * 0.75) };
}
function lerBase64(f: File): Promise<string> {
    return new Promise((ok, falha) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.onerror = falha; r.readAsDataURL(f); });
}

export const CardapioIAJanela: React.FC<{ loja: { id: string; name: string }; onFechar: () => void }> = ({ loja, onFechar }) => {
    const [arquivos, setArquivos] = useState<Arquivo[]>([]);
    const [texto, setTexto] = useState('');
    const [ocupado, setOcupado] = useState('');
    const [erro, setErro] = useState('');
    const [cats, setCats] = useState<CategoriaTela[] | null>(null);
    const [existentes, setExistentes] = useState<Set<string>>(new Set());
    const [pronto, setPronto] = useState('');
    // Chave do Gemini: null = ainda vendo; a tela mostra o campo quando não há chave ou quando o Ikarus quer trocar.
    const [temChave, setTemChave] = useState<boolean | null>(null);
    const [trocarChave, setTrocarChave] = useState(false);
    const [chave, setChave] = useState('');
    const [modoJuntar, setModoJuntar] = useState(false);

    useEffect(() => {
        supabase.from('menu_items').select('name').eq('store_id', loja.id).limit(5000)
            .then(({ data }) => setExistentes(new Set((data || []).map((d: { name: string }) => norm(d.name)))));
    }, [loja.id]);

    const chamar = async (corpo: object) => {
        const { data } = await supabase.auth.getSession();
        const token = data.session?.access_token;
        if (!token) throw new Error('Sessão expirada. Entre de novo.');
        const r = await fetch('/api/cardapio-ia', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(corpo) });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.erro || (r.status === 413 ? 'Arquivos grandes demais. Mande menos fotos por vez.' : 'Não foi possível concluir agora.'));
        return j;
    };

    useEffect(() => {
        chamar({ acao: 'chave_ver' }).then(j => setTemChave(!!j.configurada)).catch(() => setTemChave(true));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const salvarChave = async () => {
        setErro(''); setOcupado('Conferindo a chave no Google...');
        try { await chamar({ acao: 'chave_salvar', chave }); setTemChave(true); setTrocarChave(false); setChave(''); }
        catch (e) { setErro((e as Error).message); }
        setOcupado('');
    };

    const escolher = async (lista: FileList | null) => {
        if (!lista) return;
        setErro(''); setOcupado('Preparando os arquivos...');
        try {
            const novos: Arquivo[] = [];
            for (const f of Array.from(lista)) {
                if (f.type === 'application/pdf') {
                    if (f.size > 50 * 1024 * 1024) { setErro(`${f.name}: PDF maior que 50 MB. Divida em partes ou mande as páginas como foto.`); continue; }
                    if (f.size <= 3 * 1024 * 1024) { novos.push({ nome: f.name, tipo: f.type, base64: await lerBase64(f), tamanho: f.size }); continue; }
                    // PDF grande: sobe direto no Storage (não passa pelo limite de 4,5 MB da Vercel)
                    setOcupado(`Enviando ${f.name} (${(f.size / 1024 / 1024).toFixed(1)} MB)...`);
                    const env = await chamar({ acao: 'pdf_enviar' });
                    const { error } = await supabase.storage.from(env.balde).uploadToSignedUrl(env.caminho, env.token, f, { contentType: 'application/pdf' });
                    if (error) { setErro(`${f.name}: não consegui enviar (${error.message}). Tente de novo.`); continue; }
                    novos.push({ nome: f.name, tipo: f.type, caminho: env.caminho, tamanho: f.size });
                } else if (f.type.startsWith('image/')) {
                    novos.push(await comprimirFoto(f));
                } else setErro(`${f.name}: use foto ou PDF.`);
            }
            setArquivos(a => [...a, ...novos].slice(0, 8));
        } catch (e) { setErro((e as Error).message || 'Não consegui abrir esse arquivo. Tente tirar a foto de novo.'); }
        setOcupado('');
    };

    const lerComIA = async () => {
        setErro(''); setOcupado('A IA está lendo o cardápio. Pode levar até 1 minuto...');
        try {
            const j = await chamar({ acao: 'ler', arquivos: arquivos.map(a => (a.caminho ? { tipo: a.tipo, caminho: a.caminho } : { tipo: a.tipo, base64: a.base64 })), texto });
            setCats((j.categorias as CategoriaIA[]).map(c => ({
                nome: c.nome,
                itens: c.itens.map(i => {
                    const jaExiste = existentes.has(norm(i.nome));
                    const tamanhos = (i.tamanhos || []).map(t => ({ nome: t.nome, preco: precoTexto(t.preco) }));
                    return { nome: i.nome, descricao: i.descricao || '', preco: precoTexto(i.preco), marcado: !jaExiste, jaExiste, grupo: i.grupo || 'Tamanho', tamanhos: tamanhos.length >= 2 ? tamanhos : [] };
                }),
            })));
        } catch (e) { setErro((e as Error).message); }
        setOcupado('');
    };

    const total = useMemo(() => (cats || []).reduce((s, c) => s + c.itens.filter(i => i.marcado && itemOk(i)).length, 0), [cats]);
    const semPreco = useMemo(() => (cats || []).reduce((s, c) => s + c.itens.filter(i => i.marcado && !itemOk(i)).length, 0), [cats]);

    const mudaItem = (ci: number, ii: number, m: Partial<ItemTela>) => setCats(cs => cs!.map((c, x) => x !== ci ? c : { ...c, itens: c.itens.map((i, y) => y !== ii ? i : { ...i, ...m }) }));
    const mudaCat = (ci: number, m: Partial<CategoriaTela>) => setCats(cs => cs!.map((c, x) => x !== ci ? c : { ...c, ...m }));

    const importar = async () => {
        if (!cats || !total) return;
        if (!window.confirm(`Importar ${total} produto(s) para ${loja.name}?`)) return;
        setErro(''); setOcupado('Gravando no cardápio da loja...');
        try {
            const categorias = cats.map(c => ({
                nome: c.nome.trim() || 'Outros',
                itens: c.itens.filter(i => i.marcado && itemOk(i)).map(i => i.tamanhos.length >= 2
                    ? { nome: i.nome.trim(), descricao: i.descricao.trim(), preco: null, grupo: i.grupo.trim() || 'Tamanho', tamanhos: i.tamanhos.map(t => ({ nome: t.nome.trim(), preco: lerPreco(t.preco) })) }
                    : { nome: i.nome.trim(), descricao: i.descricao.trim(), preco: lerPreco(i.preco) }),
            })).filter(c => c.itens.length);
            const j = await chamar({ acao: 'importar', store_id: loja.id, categorias });
            setPronto(`${j.produtos} produto(s) importado(s)${j.categorias_novas ? ` e ${j.categorias_novas} categoria(s) nova(s)` : ''}. Agora é só conferir no painel da loja e pôr as fotos.`);
        } catch (e) { setErro((e as Error).message); }
        setOcupado('');
    };

    const mudaTam = (ci: number, ii: number, ti: number, m: Partial<TamanhoTela>) =>
        mudaItem(ci, ii, { tamanhos: cats![ci].itens[ii].tamanhos.map((t, z) => (z === ti ? { ...t, ...m } : t)) });

    const rodape = modoJuntar ? <BotaoCancelar onClick={onFechar} rotulo="Fechar" /> : pronto
        ? <BotaoCancelar onClick={onFechar} rotulo="Fechar" />
        : cats
            ? <>
                <BotaoCancelar onClick={() => setCats(null)} rotulo="Voltar" />
                <button onClick={importar} disabled={!!ocupado || !total} className="rounded-lg bg-blue-600 px-5 py-2.5 font-bold text-white disabled:opacity-50">Importar {total}</button>
            </>
            : <>
                <BotaoCancelar onClick={onFechar} />
                <button onClick={lerComIA} disabled={!!ocupado || !temChave || (!arquivos.length && !texto.trim())} className="rounded-lg bg-blue-600 px-5 py-2.5 font-bold text-white disabled:opacity-50">Ler com IA</button>
            </>;

    return (
        <Janela titulo={`Cardápio com IA: ${loja.name}`} onFechar={onFechar} rodape={rodape} larga>
            <div className="space-y-4 text-gray-200">
                {erro && <p className="rounded-lg bg-red-900/50 p-3 text-sm font-bold text-red-200">{erro}</p>}
                {ocupado && <p className="rounded-lg bg-blue-900/40 p-3 text-sm text-blue-100">{ocupado}</p>}
                {pronto && <p className="rounded-lg bg-green-900/50 p-4 text-base font-bold text-green-200">{pronto}</p>}

                {modoJuntar && <JuntarProdutos loja={loja} chamar={chamar} onVoltar={() => setModoJuntar(false)} />}

                {!modoJuntar && (temChave === false || trocarChave) && !pronto && (
                    <section className="space-y-2 rounded-xl border border-amber-500/60 bg-amber-900/20 p-3">
                        <p className="text-sm font-bold text-amber-200">{temChave ? 'Trocar a chave do Gemini' : 'Falta a chave do Gemini'}</p>
                        <p className="text-xs text-gray-300">Pegue em aistudio.google.com, em Get API key. É grátis. A chave fica guardada no servidor e não aparece mais na tela.</p>
                        <input className={campo} value={chave} onChange={e => setChave(e.target.value)} placeholder="Cole a chave aqui" autoComplete="off" spellCheck={false} />
                        <div className="flex gap-2">
                            <button onClick={salvarChave} disabled={!!ocupado || chave.trim().length < 20} className="rounded-lg bg-amber-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">Salvar chave</button>
                            {trocarChave && <button onClick={() => { setTrocarChave(false); setChave(''); }} className="rounded-lg bg-gray-700 px-4 py-2 text-sm">Cancelar</button>}
                        </div>
                    </section>
                )}

                {!modoJuntar && !cats && !pronto && temChave !== false && (
                    <>
                        <button onClick={() => setModoJuntar(true)} className="w-full rounded-lg border border-gray-600 p-3 text-left text-sm text-gray-200 hover:bg-gray-700">
                            <b className="block">Juntar produtos separados por tamanho</b>
                            <span className="text-xs text-gray-400">Ex.: "Especial (4 fatias)" e "Especial (8 fatias)" viram um produto com o grupo Fatias.</span>
                        </button>
                        <p className="text-sm text-gray-400">Tire foto do cardápio (uma por página), escolha da galeria, mande o PDF ou cole o texto. A IA separa categorias, nomes, descrições e preços. Você revisa antes de gravar.</p>
                        <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-gray-500 p-6 text-center hover:border-blue-400">
                            <span className="text-lg font-bold text-white">Foto ou PDF do cardápio</span>
                            <span className="text-sm text-gray-400">câmera, galeria ou arquivo (até 8)</span>
                            <input type="file" accept="image/*,application/pdf" multiple className="hidden" onChange={e => { void escolher(e.target.files); e.target.value = ''; }} />
                        </label>
                        {arquivos.length > 0 && (
                            <ul className="space-y-1 text-sm">
                                {arquivos.map((a, i) => (
                                    <li key={i} className="flex items-center gap-2 rounded bg-gray-700 px-3 py-2">
                                        <span className="flex-1 truncate">{a.tipo === 'application/pdf' ? 'PDF' : 'Foto'} {i + 1}: {a.nome}</span>
                                        <span className="text-gray-400">{Math.round(a.tamanho / 1024)} KB</span>
                                        <button onClick={() => setArquivos(l => l.filter((_, x) => x !== i))} className="text-red-300">tirar</button>
                                    </li>
                                ))}
                            </ul>
                        )}
                        <div>
                            <label className="mb-1 block text-sm font-bold">Ou cole o texto do cardápio</label>
                            <textarea className={`${campo} h-32`} value={texto} onChange={e => setTexto(e.target.value)} placeholder={'X-Burguer - pão, carne, queijo ... R$ 18,00\nCoca-Cola lata ... R$ 6,00'} />
                        </div>
                        {temChave && !trocarChave && <button onClick={() => setTrocarChave(true)} className="text-xs text-gray-400 underline">Trocar a chave do Gemini</button>}
                    </>
                )}

                {!modoJuntar && cats && !pronto && (
                    <>
                        <p className="text-sm text-gray-400">
                            Confira e corrija o que precisar. Produto que já existe na loja vem desmarcado. Sem preço não entra.
                            {semPreco > 0 && <span className="font-bold text-amber-300"> {semPreco} marcado(s) sem preço.</span>}
                        </p>
                        {cats.map((c, ci) => (
                            <section key={ci} className="space-y-2 rounded-xl border border-gray-700 p-3">
                                <div className="flex items-center gap-2">
                                    <input className={`${campo} font-bold`} value={c.nome} onChange={e => mudaCat(ci, { nome: e.target.value })} aria-label="Nome da categoria" />
                                    <button onClick={() => mudaCat(ci, { itens: c.itens.map(i => ({ ...i, marcado: !c.itens.every(x => x.marcado) })) })} className="shrink-0 rounded bg-gray-700 px-2 py-2 text-xs">todos</button>
                                </div>
                                {c.itens.map((i, ii) => {
                                    const faltaPreco = !itemOk(i);
                                    return (
                                        <div key={ii} className={`rounded-lg p-2 ${i.marcado ? 'bg-gray-700/60' : 'bg-gray-900/40 opacity-60'}`}>
                                            <div className="flex items-center gap-2">
                                                <input type="checkbox" className="h-5 w-5 shrink-0" checked={i.marcado} onChange={e => mudaItem(ci, ii, { marcado: e.target.checked })} aria-label="Importar este produto" />
                                                <input className={campo} value={i.nome} onChange={e => mudaItem(ci, ii, { nome: e.target.value })} aria-label="Nome" />
                                                {i.tamanhos.length >= 2
                                                    ? <input className={`${caixa} w-28 shrink-0`} value={i.grupo} onChange={e => mudaItem(ci, ii, { grupo: e.target.value })} aria-label="Nome do grupo" title="Nome do grupo (Tamanho, Fatias...)" />
                                                    : <input className={`${caixa} w-24 shrink-0 text-right ${faltaPreco ? 'border-red-400' : ''}`} inputMode="decimal" value={i.preco} onChange={e => mudaItem(ci, ii, { preco: e.target.value })} placeholder="preço" aria-label="Preço" />}
                                            </div>
                                            {i.tamanhos.length >= 2 && (
                                                <div className="mt-1 space-y-1 pl-7">
                                                    {i.tamanhos.map((t, ti) => (
                                                        <div key={ti} className="flex items-center gap-2">
                                                            <input className={`${campo} text-sm`} value={t.nome} onChange={e => mudaTam(ci, ii, ti, { nome: e.target.value })} aria-label="Tamanho" />
                                                            <input className={`${caixa} w-24 shrink-0 text-right text-sm ${(lerPreco(t.preco) || 0) > 0 ? '' : 'border-red-400'}`} inputMode="decimal" value={t.preco} onChange={e => mudaTam(ci, ii, ti, { preco: e.target.value })} placeholder="preço" aria-label="Preço do tamanho" />
                                                            <button onClick={() => { const resto = i.tamanhos.filter((_, z) => z !== ti); mudaItem(ci, ii, resto.length >= 2 ? { tamanhos: resto } : { tamanhos: [], preco: resto[0]?.preco ?? i.preco }); }} className="text-xs text-red-300" aria-label="Tirar tamanho">tirar</button>
                                                        </div>
                                                    ))}
                                                </div>
                                            )}
                                            <input className={`${campo} mt-1 text-sm`} value={i.descricao} onChange={e => mudaItem(ci, ii, { descricao: e.target.value })} placeholder="descrição (opcional)" aria-label="Descrição" />
                                            {i.jaExiste && <p className="mt-1 text-xs text-amber-300">Já existe um produto com esse nome na loja.</p>}
                                        </div>
                                    );
                                })}
                            </section>
                        ))}
                    </>
                )}
            </div>
        </Janela>
    );
};
