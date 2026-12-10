import { useEffect, useRef, useState } from 'react';
import {
    atualizarVigiaSeNecessario, consultarVigia, pedirAoVigia, podeTerVigia,
    type EstadoVigia, type StatusVigia,
} from '../services/agenteImpressao';
import { avisarSuperAdmin } from '../services/vigiaRemoto';

/**
 * Acompanha o vigia de impressão deste computador enquanto o painel está aberto: confere a cada 30 s,
 * vincula à loja, atualiza o vigia quando há versão nova e diz se este computador pode imprimir sozinho.
 */
export function useVigiaImpressao(loja: { id: string; name: string } | null | undefined, aoLigar?: () => void) {
    const [estado, setEstado] = useState<EstadoVigia>({ situacao: podeTerVigia() ? 'verificando' : 'desligado' });
    const ligadoRef = useRef(false);
    const aoLigarRef = useRef(aoLigar);
    aoLigarRef.current = aoLigar;

    const ehExe = typeof window !== 'undefined' && !!(window as any).electron;

    useEffect(() => {
        if (ehExe || !loja?.id || !podeTerVigia()) return;
        let ativo = true;
        let ocupado = false;
        let tentouAtualizar = '';

        const conferir = async () => {
            if (ocupado) return;
            ocupado = true;
            try {
                const novo = await consultarVigia();
                if (!ativo) return;
                const acabouDeLigar = novo.situacao === 'ligado' && !ligadoRef.current;
                ligadoRef.current = novo.situacao === 'ligado';
                setEstado(novo);
                if (acabouDeLigar) aoLigarRef.current?.();
                if (novo.situacao !== 'ligado' || !novo.ehVigia) {
                    // vigia parado também aparece no Super Admin (o servidor do exe antigo não conta como vigia)
                    if (novo.situacao !== 'ligado') await avisarSuperAdmin(loja.id, novo, null);
                    return;
                }

                const status = await pedirAoVigia<StatusVigia>('/status');
                if (status.loja_id !== loja.id || status.loja_nome !== loja.name) await pedirAoVigia('/vincular', { loja_id: loja.id, loja_nome: loja.name });
                await avisarSuperAdmin(loja.id, novo, status);
                if (novo.version && tentouAtualizar !== novo.version) {
                    tentouAtualizar = novo.version;
                    const enviada = await atualizarVigiaSeNecessario(novo);
                    if (enviada) console.log(`[Impressao] Atualizando a Impressora Pede Aki para ${enviada}`);
                }
            } catch (e) {
                console.warn('[Impressao] conferindo o vigia:', e);
            } finally {
                ocupado = false;
            }
        };

        conferir();
        const relogio = setInterval(conferir, 30000);
        const agora = () => { conferir(); };
        window.addEventListener('pedeaki-conferir-vigia', agora);
        return () => {
            ativo = false;
            ligadoRef.current = false;
            clearInterval(relogio);
            window.removeEventListener('pedeaki-conferir-vigia', agora);
        };
    }, [loja?.id, loja?.name]);

    /** Imprime sozinho: o exe antigo sempre; no navegador, só onde o vigia está ligado. */
    const podeImprimirSozinho = () => ehExe || ligadoRef.current;

    return { estado, podeImprimirSozinho };
}
