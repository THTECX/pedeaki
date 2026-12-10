import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Bike, Wallet, User, Settings } from 'lucide-react';
import { liberarSom, tocarSom } from '../utils/somDoMotoboy';
import { aplicarTelaLigada } from '../utils/telaLigada';

const ITENS = [
    { id: 'entregas', nome: 'Entregas', para: '/motoboy', Icone: Bike },
    { id: 'ganhos', nome: 'Ganhos', para: '/motoboy/perfil?aba=historico', Icone: Wallet },
    { id: 'perfil', nome: 'Perfil', para: '/motoboy/perfil', Icone: User },
    { id: 'ajustes', nome: 'Ajustes', para: '/motoboy/ajustes', Icone: Settings },
] as const;

/**
 * Barra de baixo da área do motoboy. Como está em todas as telas dele, também cuida do que vale em todas: tocar o som
 * quando o aviso chega com o app aberto ou minimizado (mensagem do push-sw.js) e manter a tela ligada.
 */
export const BarraDoMotoboy = ({ ativo }: { ativo: (typeof ITENS)[number]['id'] }) => {
    useEffect(() => {
        const aoAvisar = (e: MessageEvent) => { if (e.data?.tipo === 'pedeaki-aviso-motoboy') tocarSom(); };
        const aoVoltar = () => { void aplicarTelaLigada(); };
        navigator.serviceWorker?.addEventListener('message', aoAvisar);
        document.addEventListener('visibilitychange', aoVoltar);
        document.addEventListener('pointerdown', liberarSom);
        void aplicarTelaLigada();
        return () => {
            navigator.serviceWorker?.removeEventListener('message', aoAvisar);
            document.removeEventListener('visibilitychange', aoVoltar);
            document.removeEventListener('pointerdown', liberarSom);
        };
    }, []);

    return (
        <nav aria-label="Menu do motoboy" className="fixed inset-x-0 bottom-0 z-20 border-t border-gray-300 bg-white" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
            <div className="mx-auto grid max-w-md grid-cols-4">
                {ITENS.map(({ id, nome, para, Icone }) => (
                    <Link key={id} to={para} aria-current={ativo === id ? 'page' : undefined}
                        className={`flex flex-col items-center gap-0.5 py-2 text-[11px] font-bold ${ativo === id ? 'text-[#D1560F]' : 'text-gray-500'}`}>
                        <Icone size={22} />{nome}
                    </Link>
                ))}
            </div>
        </nav>
    );
};
