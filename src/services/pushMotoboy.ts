/**
 * Aviso de "coleta disponível" com o celular bloqueado (Web Push), lado do aparelho do motoboy.
 * Registra o aparelho no banco (função motoboy_push_registrar, pelo token do motoboy) para o servidor avisar a cada coleta.
 * No iPhone só funciona com o app instalado na tela inicial (iOS 16.4 ou mais novo).
 */
import { supabase } from './supabaseService';

const CHAVE_PUBLICA = ((import.meta as any).env?.VITE_VAPID_PUBLIC_KEY || '') as string;

export type ResultadoPush = { ok: true } | { ok: false; motivo: string };

const suportado = (): boolean =>
    typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && !!CHAVE_PUBLICA && location.protocol.startsWith('http');

const paraBytes = (b64: string): Uint8Array => {
    const pad = '='.repeat((4 - (b64.length % 4)) % 4);
    const bin = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
    return Uint8Array.from(bin, c => c.charCodeAt(0));
};

const iosNaoInstalado = (): boolean => {
    const ios = /iPad|iPhone|iPod/.test(navigator.userAgent);
    const instalado = window.matchMedia?.('(display-mode: standalone)').matches || (navigator as any).standalone === true;
    return ios && !instalado;
};

const registroDoSW = async (): Promise<ServiceWorkerRegistration | null> =>
    Promise.race([navigator.serviceWorker.ready, new Promise<null>(r => setTimeout(() => r(null), 8000))]);

async function gravar(token: string, sub: PushSubscription): Promise<void> {
    const j = sub.toJSON();
    if (!j.endpoint || !j.keys?.p256dh || !j.keys?.auth) throw new Error('assinatura incompleta');
    const { data, error } = await supabase.rpc('motoboy_push_registrar', { p_token: token, p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth });
    if (error) throw error;
    if (!data?.ok) throw new Error(data?.erro || 'não foi possível registrar');
}

/** Pede permissão, assina o aviso neste aparelho e registra no banco. Chamar a partir de um toque do motoboy. */
export async function ativarPushMotoboy(token: string): Promise<ResultadoPush> {
    if (iosNaoInstalado()) return { ok: false, motivo: 'No iPhone, instale o app na tela inicial (Compartilhar, Adicionar à Tela de Início) e abra por ele.' };
    if (!suportado()) return { ok: false, motivo: 'Este navegador ou aparelho não recebe avisos com a tela bloqueada.' };
    try {
        const permissao = await Notification.requestPermission();
        if (permissao !== 'granted') return { ok: false, motivo: 'As notificações estão bloqueadas. Libere nas configurações do navegador para este site.' };
        const reg = await registroDoSW();
        if (!reg) return { ok: false, motivo: 'O aplicativo ainda está carregando. Tente de novo em instantes.' };
        let sub = await reg.pushManager.getSubscription();
        if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: paraBytes(CHAVE_PUBLICA) as BufferSource });
        await gravar(token, sub);
        return { ok: true };
    } catch (e: any) {
        return { ok: false, motivo: `Não foi possível ligar o aviso: ${e?.message || e}` };
    }
}

/** Se o aviso já estava ligado neste aparelho, renova o registro em silêncio. */
export async function renovarPushMotoboySeAtivo(token: string): Promise<boolean> {
    try {
        if (!suportado() || Notification.permission !== 'granted') return false;
        const reg = await registroDoSW();
        const sub = await reg?.pushManager.getSubscription();
        if (!sub) return false;
        await gravar(token, sub);
        return true;
    } catch { return false; }
}

/** Manda um aviso de teste para os aparelhos deste motoboy (botão "Testar aviso"). */
export async function testarAvisoMotoboy(token: string): Promise<ResultadoPush> {
    try {
        const r = await fetch('/api/push-motoboy', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ teste: true, token }) });
        const d = await r.json().catch(() => null);
        if (r.ok && d?.enviados > 0) return { ok: true };
        return { ok: false, motivo: d?.motivo === 'sem_aparelho' ? 'Este celular ainda não está registrado para receber avisos.' : 'Não foi possível enviar o teste agora.' };
    } catch {
        return { ok: false, motivo: 'Sem conexão. Tente de novo.' };
    }
}
