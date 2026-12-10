import { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { assinarVersaoNova } from '../pwa';

const PARADO = 10 * 60 * 1000;

/** Faixa do painel quando há versão nova. Atualiza no toque, ou sozinho depois de 10 minutos sem ninguém mexer. */
export const AvisoVersaoNova = ({ ocupado }: { ocupado?: () => boolean }) => {
    const [aplicar, setAplicar] = useState<(() => void) | null>(null);
    useEffect(() => assinarVersaoNova(a => setAplicar(() => a)), []);

    useEffect(() => {
        if (!aplicar) return;
        let ultimoToque = Date.now();
        const tocou = () => { ultimoToque = Date.now(); };
        window.addEventListener('pointerdown', tocou);
        window.addEventListener('keydown', tocou);
        const relogio = setInterval(() => {
            if (Date.now() - ultimoToque > PARADO && !ocupado?.()) aplicar();
        }, 60000);
        return () => {
            clearInterval(relogio);
            window.removeEventListener('pointerdown', tocou);
            window.removeEventListener('keydown', tocou);
        };
    }, [aplicar]);

    if (!aplicar) return null;
    return (
        <button
            type="button"
            onClick={aplicar}
            className="fixed bottom-3 left-1/2 -translate-x-1/2 z-[90] flex items-center gap-2 rounded-full bg-gray-900 text-white text-sm font-bold px-4 py-2 shadow-xl border border-white/20"
        >
            <RefreshCw size={14} /> Versão nova disponível. Toque para atualizar
        </button>
    );
};
