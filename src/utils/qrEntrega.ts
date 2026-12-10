// QR da retirada (cupom), da entrega (celular do cliente) e link de quem vai receber (SQL 33).
import QRCode from 'qrcode';

const SITE = 'https://pedeaki.tecx.pro';
export const linkRetirada = (t: string) => `${SITE}/r/${t}`;
export const linkEntrega = (t: string) => `${SITE}/e/${t}`;
export const linkRecebedor = (t: string) => `${SITE}/receber/${t}`;

/** O que o leitor do motoboy aceita: só QR de retirada ou de entrega do Pede Aki. */
export function lerLink(texto: string): { tipo: 'retirada' | 'entrega'; token: string } | null {
    const m = /\/(r|e)\/([a-f0-9]{24})(?:[?#].*)?$/.exec(texto.trim());
    return m ? { tipo: m[1] === 'r' ? 'retirada' : 'entrega', token: m[2] } : null;
}

/** Onde o motoboy estava ao ler. Só registra: sem permissão ou sem sinal, segue sem. */
export const posicaoAtual = (): Promise<string | null> => new Promise(resolve => {
    if (!navigator.geolocation) return resolve(null);
    const limite = setTimeout(() => resolve(null), 4000);
    navigator.geolocation.getCurrentPosition(
        p => { clearTimeout(limite); resolve(`${p.coords.latitude.toFixed(6)},${p.coords.longitude.toFixed(6)},${Math.round(p.coords.accuracy)}`); },
        () => { clearTimeout(limite); resolve(null); },
        { enableHighAccuracy: true, timeout: 4000, maximumAge: 60000 });
});

/** QR como imagem para impressora térmica (ESC/POS "GS v 0"), centralizado. Cada caractere é um byte. */
export function qrEscPos(texto: string, papel: '58mm' | '80mm' = '58mm'): string {
    const { modules } = QRCode.create(texto, { errorCorrectionLevel: 'M' });
    const borda = 2;
    const total = modules.size + 2 * borda;
    const largura = papel === '80mm' ? 576 : 384;
    const escala = Math.min(6, Math.floor(largura / total));
    const lado = total * escala;
    const margem = Math.floor((largura / 8 - Math.ceil(lado / 8)) / 2);
    const colunas = margem + Math.ceil(lado / 8);
    let s = '\x1dv0\x00' + String.fromCharCode(colunas & 255, colunas >> 8, lado & 255, lado >> 8);
    for (let y = 0; y < lado; y++) {
        const linha = new Array<number>(colunas).fill(0);
        const my = Math.floor(y / escala) - borda;
        for (let x = 0; x < lado; x++) {
            const mx = Math.floor(x / escala) - borda;
            if (mx >= 0 && my >= 0 && mx < modules.size && my < modules.size && modules.get(my, mx)) linha[margem + (x >> 3)] |= 0x80 >> (x & 7);
        }
        s += String.fromCharCode(...linha);
    }
    return s;
}
