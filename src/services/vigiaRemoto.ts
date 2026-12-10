// Ponte do painel com o Super Admin (SQL 31): o painel conta ao banco como está a impressora deste computador e
// executa os comandos que o Super Admin deixou (só teste e limpar fila). O vigia não fala com o banco.
import { supabase } from './supabaseService';
import { pedirAoVigia, type EstadoVigia, type StatusVigia } from './agenteImpressao';

const CHAVE_PC = 'pedeaki_vigia_pc';
let semTabela = false; // SQL 31 ainda não rodado: não insiste

const lerPc = () => { try { return localStorage.getItem(CHAVE_PC) || ''; } catch { return ''; } };

export async function avisarSuperAdmin(lojaId: string, estado: EstadoVigia, status: StatusVigia | null) {
    if (semTabela) return;
    if (status?.pc) { try { localStorage.setItem(CHAVE_PC, status.pc); } catch { /* sem armazenamento */ } }
    const pc = status?.pc || lerPc();
    // computador que nunca teve o vigia (o PC de casa do lojista, por exemplo) não entra na lista
    if (!pc) return;

    const { data, error } = await supabase.rpc('vigia_sinal', {
        p_store: lojaId,
        p_pc: pc,
        p_dados: {
            situacao: status ? 'ligado' : estado.situacao,
            versao: status?.version,
            variante: status?.variante,
            painel_versao: __APP_VERSION__,
            impressos: status?.impressos ?? 0,
            ...(status ? {
                impressoras: status.impressoras.slice(0, 20).map(p => ({ Name: p.Name, IsDefault: p.IsDefault, Offline: !!p.Offline, Extra: !!p.Extra })),
                erros: status.erros.slice(-5),
            } : {}),
        },
    });
    if (error) {
        if (error.code === 'PGRST202' || /vigia_sinal/.test(error.message || '')) semTabela = true;
        return;
    }

    for (const c of (Array.isArray(data) ? data : []) as { id: string; tipo: string; impressora: string }[]) {
        let ok = true, resultado = '';
        try {
            const r: any = await pedirAoVigia('/comando', { tipo: c.tipo, impressora: c.impressora }, 60000);
            resultado = c.tipo === 'limpar_fila' ? `Fila limpa (${r?.apagados ?? 0} cupom)` : `Teste enviado para ${r?.impressora || c.impressora}`;
        } catch (e: any) { ok = false; resultado = e.message; }
        await supabase.rpc('vigia_comando_feito', { p_id: c.id, p_ok: ok, p_resultado: resultado });
    }
}
