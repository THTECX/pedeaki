import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { useStore } from '../contexts/StoreContext';
import { fetchMinhaLoja } from '../services/supabaseService';
import { lerTokenMotoboy } from '../utils/motoboySessao';

const CHAVE = 'pedeaki_porta_aberta';
const instalado = () => {
    try { return window.matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone === true; } catch { return false; }
};

/**
 * Um app só (decisão de 14/12/2026): o Pede Aki instalado serve cliente, motoboy e lojista. Ao abrir o app instalado na página
 * inicial, quem já entrou como lojista vai para o painel da loja e quem entrou como motoboy vai para a Central. O cliente
 * (e quem ainda não entrou) fica na vitrine. Vale só uma vez por abertura do app, então voltar à vitrine depois é livre.
 */
export const PortaDoAppInstalado = () => {
    const { pathname } = useLocation();
    const navigate = useNavigate();
    const { session, loading } = useAuth();
    const { currentStore, loading: carregandoLoja } = useStore();

    useEffect(() => {
        if (pathname !== '/' || loading || carregandoLoja || currentStore || !instalado()) return;
        try { if (sessionStorage.getItem(CHAVE)) return; sessionStorage.setItem(CHAVE, '1'); } catch { /* sem armazenamento: tenta mesmo assim */ }
        let vivo = true;
        (async () => {
            if (session) {
                try {
                    const loja = await fetchMinhaLoja(session.user.id);
                    if (vivo && loja) { navigate(`/${loja.slug}/admin`, { replace: true }); return; }
                } catch { /* sem internet: segue para as outras opções */ }
            }
            if (vivo && lerTokenMotoboy()) navigate('/motoboy', { replace: true });
        })();
        return () => { vivo = false; };
    }, [pathname, loading, carregandoLoja, currentStore, session, navigate]);

    return null;
};
