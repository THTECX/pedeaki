/** "Manter a tela ligada" do motoboy (Wake Lock). Escolha guardada no aparelho; vale enquanto ele está na área dele. */
const CHAVE = 'pedeaki_motoboy_tela';

export const telaLigadaSuportada = () => typeof navigator !== 'undefined' && 'wakeLock' in navigator;
export const querTelaLigada = () => { try { return localStorage.getItem(CHAVE) === '1'; } catch { return false; } };

let trava: any = null;
export const aplicarTelaLigada = async () => {
    try {
        if (!querTelaLigada()) { await trava?.release(); trava = null; return; }
        if (!telaLigadaSuportada() || document.visibilityState !== 'visible' || (trava && !trava.released)) return;
        trava = await (navigator as any).wakeLock.request('screen');
    } catch { trava = null; /* economia de bateria pode recusar */ }
};

export const definirTelaLigada = (ligar: boolean) => {
    try { localStorage.setItem(CHAVE, ligar ? '1' : '0'); } catch { /* sem armazenamento */ }
    void aplicarTelaLigada();
};
