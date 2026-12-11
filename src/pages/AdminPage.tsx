import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { Notification, NotificationType } from '../components/Notification';
import {
    ShoppingBag,
    UtensilsCrossed,
    Settings,
    Plus,
    Edit,
    Trash2,
    DollarSign,
    Percent,
    LogOut,
    ExternalLink,
    Sun,
    Moon,
    Monitor,
    MessageSquare,
    Gift,
    Bike,
    Eye,
    EyeOff,
    Image as ImageIcon,
    History,
    Menu,
    X as LucideX,
    Search,
    MapPin,
    Keyboard,
    RefreshCw,
    Megaphone,
    Wallet,
    FileText as FileTextIcon
} from 'lucide-react';
import { normalizeString } from '../utils/searchUtils';
import CounterTab from '../components/CounterTab';
import RaffleTab from '../components/RaffleTab';
import { AdsTab } from '../components/AdsTab';
import { ReviewsTab } from '../components/ReviewsTab';
import { DeliveryZonesManager } from '../components/DeliveryZonesManager';
import ComandosTab from '../components/ComandosTab';
import FidelidadeTab from '../components/FidelidadeTab';
import FiscalTab from '../components/FiscalTab';
import { reservarImpressao, liberarImpressao, liberarTodasAsVias } from '../services/impressaoLockService';
import { tocarSirene, type TipoSirene } from '../services/sireneService';
import { estacaoDeveTocar, estacaoDeveImprimir, estacaoAtiva, estacaoMostraJanela, classificarTipoPedido } from '../services/estacaoService';
import { mesmaMesa, nomeDaComanda } from '../utils/mesaUtils';
import { calcularValorCarrinho } from '../utils/orderUtils';
import { planejarFechamentoMesa } from '../utils/fechamentoMesa';
import {
    fetchMenuForAdmin,
    createCategory,
    updateCategory,
    deleteCategory,
    createMenuItem,
    updateMenuItem,
    deleteMenuItem,
    fetchActiveOrders,
    updateOrderStatus,
    fetchSettings,
    updateSettings,
    fetchAllPromotions,
    createPromotion,
    updatePromotion,
    deletePromotion,

    updateOrder,
    createOrder,
    supabase,

    fetchEligibleCustomersForRaffle,
    markOrderItemsAsPrinted,
    deleteOrder,
    createAddon,
    updateAddon,
    deleteAddon,
    mapOrderFromDB,
    fetchAllOpenOrdersForTable,
    clearTablePayments,
    fetchOrderById
} from '../services/supabaseService';
import OrderCard from '../components/OrderCard';
import TableGroupCard from '../components/TableGroupCard';
import { printOrder } from '../services/printerService';
// Balcão V2 OFFLINE (15/10/2026) -- ver DESIGN-BALCAO-OFFLINE.md
import { definirContextoBalcao, usandoComandaLocal } from '../services/comandaBackend';
import {
    carregarArmazem, assinarArmazem, offlineDisponivel, pedidosAbertosLocais, pedidosAbertosDaComanda,
    criarPedidoLocal, atualizarPedidoLocal, fecharComandaLocal, erroDeDisco,
} from '../offline/armazemBalcao';
import { iniciarSincronizador, dispararEnvio } from '../offline/sincronizadorBalcao';
import { AvisoConexaoBalcao } from '../components/AvisoConexaoBalcao';
import { abaLiberada, temRecurso, tipoDaLoja } from '../services/recursos';
import { PedidosCelular, type PedidoExtra } from '../components/PedidosCelular';
import { registrarMotivoCancelamento } from '../services/supabaseService';
import { supabase as clienteSupabase, dispararEmissaoNotaFiscal } from '../services/supabaseService';
import { ensureScaleAutoConnect, stopScaleAutoConnect } from '../services/scaleService';
import type { Category, MenuItem, Order, Settings as SettingsType, Promotion, Addon, OrderStatus } from '../types';
import { useNavigate } from 'react-router-dom';
import { useStore } from '../contexts/StoreContext';
import { CategoryModal as CategoryModalComponent } from '../components/CategoryModal';
import { MenuItemModal as MenuItemModalComponent } from '../components/MenuItemModal';
import { AddonModal as AddonModalComponent } from '../components/AddonModal';
import { CheckoutModal, PaymentDetails } from '../components/CheckoutModal';
import { SplitBillModal } from '../components/SplitBillModal';
import { EditOrderModal as EditOrderModalComponent } from '../components/EditOrderModal';
import SalesHistory from '../components/SalesHistory';


import { SettingsTab } from '../components/SettingsTab';
import { PromotionTab } from '../components/PromotionTab';
import { AvailabilityReminderModal } from '../components/AvailabilityReminderModal';
import { PrintStatusSplash } from '../components/PrintStatusSplash';
import { WhatsAppBotTab } from '../components/WhatsAppBotTab';









import CashFlowTab from '../components/CashFlowTab';
import { UpdateNotification } from '../components/UpdateNotification';
import { CouriersTab } from '../components/CouriersTab';
import { useAdminManifest } from '../utils/adminManifest';
import { useVigiaImpressao } from '../hooks/useVigiaImpressao';
import { AvisoVersaoNova } from '../components/AvisoVersaoNova';
import { liberarSom, somLiberado } from '../services/sireneService';



const AdminPage = () => {
    const navigate = useNavigate();
    const { currentStore, loading: storeLoading } = useStore();

    // Painel como app instalado: manifesto da loja, título com loja e versão, e o vigia de impressão deste PC.
    useAdminManifest(currentStore);
    useEffect(() => {
        const anterior = document.title;
        document.title = `Pede Aki${currentStore?.name ? ` · ${currentStore.name}` : ''} · v${__APP_VERSION__}`;
        return () => { document.title = anterior; };
    }, [currentStore?.name]);
    const atualizarPedidosRef = useRef<() => void>(() => {});
    const { estado: vigia, podeImprimirSozinho } = useVigiaImpressao(currentStore);
    // pedidos cuja impressão automática falhou (fica na tela até sair)
    const [naoImpressos, setNaoImpressos] = useState<Record<string, string>>({});
    // o navegador só toca som depois do primeiro toque na página
    const [semSom, setSemSom] = useState(false);
    useEffect(() => {
        if ((window as any).electron) return;
        setSemSom(!somLiberado());
        const liberar = () => { liberarSom().then(ok => { if (ok) setSemSom(false); }); };
        window.addEventListener('pointerdown', liberar);
        window.addEventListener('keydown', liberar);
        return () => { window.removeEventListener('pointerdown', liberar); window.removeEventListener('keydown', liberar); };
    }, []);

    // Notification State
    const [notification, setNotification] = useState<{ show: boolean; message: string; type: NotificationType }>({
        show: false,
        message: '',
        type: 'success'
    });

    const showNotify = (message: string, type: NotificationType = 'success') => {
        setNotification({ show: true, message, type });
    };
    const [activeTab, setActiveTab] = useState<'orders' | 'kitchen' | 'menu' | 'settings' | 'promotions' | 'cash' | 'addons' | 'counter' | 'raffle' | 'ads' | 'reviews' | 'history' | 'couriers' | 'whatsapp-bot' | 'delivery-zones' | 'comandos' | 'fidelidade' | 'fiscal'>('orders');
    /** Muda a cada F3, pedindo ao CounterTab para focar a busca de produto. */
    const [focusSearchSignal, setFocusSearchSignal] = useState(0);
    // F7 dentro do Balcão V2 fechou uma comanda via checkout -- avisa o
    // CounterTab fechar a tela da comanda sozinho (ela já virou pedido pago).
    const [fecharComandaSignal, setFecharComandaSignal] = useState(0);
    // Muda a cada gravação do armazém do Balcão V2 offline (comandas no disco do PC):
    // faz o Balcão e o F8 enxergarem a comanda local na hora.
    const [versaoArmazem, setVersaoArmazem] = useState(0);
    // F8 dentro do Balcão V2: número da mesa/comanda sendo dividida agora
    // (null = modal fechado). Trazido do Papaleguas, pedido do Ikarus
    // 01/10/2026.
    const [splitBillTable, setSplitBillTable] = useState<number | null>(null);
    const [menuSubTab, setMenuSubTab] = useState<'items' | 'addons'>('items');
    const [isSidebarOpen, setIsSidebarOpen] = useState(false);
    // Largura do menu ARRASTÁVEL em DESKTOP (Electron) -- pedido do Ikarus
    // 02/10/2026: "ao invés de encolher, vamos estreitar... ou deixamos livre
    // pra ajustes arrastar a coluna também pode ser uma boa". Persistida no
    // localStorage pra lembrar entre sessões. Limites: 180px (ainda dá pra
    // ler os rótulos) a 320px (não precisa ficar maior que isso).
    const SIDEBAR_MIN = 180;
    const SIDEBAR_MAX = 320;
    const [sidebarWidth, setSidebarWidth] = useState(() => {
        try {
            const salva = parseInt(localStorage.getItem('sidebarWidth') || '', 10);
            if (!isNaN(salva)) return Math.min(SIDEBAR_MAX, Math.max(SIDEBAR_MIN, salva));
        } catch (_) {}
        return 256; // mesmo valor de hoje (w-64 = 16rem = 256px)
    });
    const arrastandoSidebarRef = useRef(false);
    useEffect(() => {
        const aoMover = (e: MouseEvent) => {
            if (!arrastandoSidebarRef.current) return;
            const nova = Math.min(SIDEBAR_MAX, Math.max(SIDEBAR_MIN, e.clientX));
            setSidebarWidth(nova);
        };
        const aoSoltar = () => {
            if (!arrastandoSidebarRef.current) return;
            arrastandoSidebarRef.current = false;
            document.body.style.cursor = '';
            document.body.style.userSelect = '';
            setSidebarWidth(atual => {
                try { localStorage.setItem('sidebarWidth', String(atual)); } catch (_) {}
                return atual;
            });
        };
        window.addEventListener('mousemove', aoMover);
        window.addEventListener('mouseup', aoSoltar);
        return () => {
            window.removeEventListener('mousemove', aoMover);
            window.removeEventListener('mouseup', aoSoltar);
        };
    }, []);
    const [showUtilityMenu, setShowUtilityMenu] = useState(false);
    const [orders, setOrders] = useState<Order[]>([]);
    const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
    const [categories, setCategories] = useState<Category[]>([]);
    const [addons, setAddons] = useState<Addon[]>([]);
    const [settings, setSettings] = useState<SettingsType | null>(null);
    const settingsRef = useRef<SettingsType | null>(null);

    useEffect(() => {
        settingsRef.current = settings;
    }, [settings]);

    // ── BALCÃO V2 OFFLINE (15/10/2026, DESIGN-BALCAO-OFFLINE.md) ──────────────
    // O despachante (comandaBackend) precisa saber, já neste render, se a loja é V2.
    definirContextoBalcao(!!settings?.balcaoV2);
    // Carrega o arquivo de comandas/vendas do PC e re-renderiza a cada gravação.
    useEffect(() => {
        if (!offlineDisponivel()) return;
        const sair = assinarArmazem(() => setVersaoArmazem(v => v + 1));
        carregarArmazem().then(() => setVersaoArmazem(v => v + 1));
        return sair;
    }, []);
    // Sobe as vendas fechadas (e manda o sinal de vida). Roda em qualquer PC com o app,
    // mesmo com o modo offline desligado: venda que ficou na fila precisa subir de qualquer jeito.
    useEffect(() => {
        if (!offlineDisponivel() || !currentStore?.id) return;
        let parar: (() => void) | null = null;
        let cancelado = false;
        (async () => {
            await carregarArmazem();
            let versaoApp: string | undefined;
            try { versaoApp = await (window as any).electron?.getAppVersion?.(); } catch (_) { /* opcional */ }
            if (cancelado) return;
            parar = iniciarSincronizador({
                supabase: clienteSupabase,
                storeId: currentStore.id,
                versaoApp,
                emitirNota: (pedido: any, storeId: string) => dispararEmissaoNotaFiscal(pedido, storeId),
            });
        })();
        return () => { cancelado = true; parar?.(); };
    }, [currentStore?.id]);

    // Balança: a reconexão automática começa NO BOOT do Admin (antes só rodava com
    // a aba Balcão aberta) e acompanha a configuração. Ver scaleService.ts.
    useEffect(() => {
        if (settings?.isScaleEnabled) {
            ensureScaleAutoConnect(settings.scaleBaudRate || 9600);
        } else if (settings) {
            stopScaleAutoConnect();
        }
    }, [settings?.isScaleEnabled, settings?.scaleBaudRate]);



    // Trava o scroll da PAGINA enquanto o painel admin esta aberto.
    // O painel e h-screen: tudo que precisa rolar rola DENTRO dele. Sem esta
    // trava, qualquer conteudo que exceda a tela faz o <body> rolar e revela o
    // bloco da aba seguinte (era o "Pedidos invadindo o Balcao").
    // Escopado ao admin: paginas de cliente/login seguem rolando normalmente.
    useEffect(() => {
        const anterior = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        return () => {
            document.body.style.overflow = anterior;
        };
    }, []);
    const [promotions, setPromotions] = useState<Promotion[]>([]);
    const [loading, setLoading] = useState(true);
    const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
    const [isCategoryModalOpen, setIsCategoryModalOpen] = useState(false);
    const [isItemModalOpen, setIsItemModalOpen] = useState(false);
    const [editingCategory, setEditingCategory] = useState<Category | undefined>(undefined);
    const [editingItem, setEditingItem] = useState<MenuItem | undefined>(undefined);
    const [isAddonModalOpen, setIsAddonModalOpen] = useState(false);
    const [editingAddon, setEditingAddon] = useState<Addon | undefined>(undefined);
    const [lastSelectedCategoryId, setLastSelectedCategoryId] = useState<number | undefined>(undefined);
    const [menuSearchTerm, setMenuSearchTerm] = useState('');
    // Biblioteca separada por tipo (21/10/2026): Sabores / Opcionais / Adicionais / Sem tipo.
    const [filtroTipoAddon, setFiltroTipoAddon] = useState<'todos' | 'sabor' | 'opcional' | 'adicional' | 'sem'>('todos');
    const [atualizandoCardapio, setAtualizandoCardapio] = useState(false);
    const [showAvailabilityReminder, setShowAvailabilityReminder] = useState(false);
    // Banner de impressora não encontrada -- pedido do Ikarus 02/10/2026:
    // "se eu reinstalar por cima e esquecer de reselecionar a impressora,
    // para de imprimir e ninguém percebe". printerService dispara o evento
    // 'impressora-nao-encontrada' sempre que o nome salvo no banco não bate
    // com nenhuma impressora que o Windows reconhece agora.
    const [impressoraNaoEncontrada, setImpressoraNaoEncontrada] = useState<{ nomeConfigurado: string; isPrimary: boolean } | null>(null);
    useEffect(() => {
        const aoDetectar = (e: Event) => {
            setImpressoraNaoEncontrada((e as CustomEvent).detail);
        };
        window.addEventListener('impressora-nao-encontrada', aoDetectar);
        return () => window.removeEventListener('impressora-nao-encontrada', aoDetectar);
    }, []);
    const [isEditOrderModalOpen, setIsEditOrderModalOpen] = useState(false);
    const [isCheckoutModalOpen, setIsCheckoutModalOpen] = useState(false);

    // ── ATALHOS GLOBAIS DE NAVEGAÇÃO ──────────────────────────────
    // Depois de lançar um pedido o app vai sozinho para "Pedidos"; sem estas
    // teclas o operador PRECISA do mouse para voltar ao Balcão e recomeçar o
    // fluxo — o que quebrava o ciclo todo feito por teclado.
    //   F4 = Balcão   ·   F5 = Pedidos (mesas/retiradas)
    // F5 recarrega a página por padrão: o preventDefault abaixo impede isso.
    useEffect(() => {
        const aoTeclar = (e: KeyboardEvent) => {
            // Filtra a tecla ANTES de marcar o evento. Marcar primeiro fazia o
            // F4 falhar de forma intermitente: o CounterTab tem outro listener
            // no mesmo window, e o evento podia sair daqui já marcado e ser
            // descartado antes de virar troca de aba. Ver Regra 10.
            const ehNavegacao = e.key === 'F3' || e.key === 'F4' || e.key === 'F5' || e.key === 'F6' || e.key === 'F7' || e.key === 'F8';
            const ehDigito = /^[0-9]$/.test(e.key);
            const ehEnter = e.key === 'Enter';
            const ehEsc = e.key === 'Escape';
            if (!ehNavegacao && !ehDigito && !ehEnter && !ehEsc) return;

            if ((e as any).__pdvNav) return;
            (e as any).__pdvNav = true;

            // Não sequestra a tecla com um modal aberto (checkout, editar pedido...).
            const temModalAberto = isEditOrderModalOpen || isCheckoutModalOpen;

            // ESC e a EXCECAO: ele FECHA o modal. Antes o guard abaixo saia
            // primeiro e o ESC global nao agia; a unica saida era o ESC do
            // proprio modal, que depende de foco no container. Sem saida, o
            // operador ia para o Balcao com o checkout montado por tras.
            if (ehEsc && temModalAberto) {
                e.preventDefault();
                if (isCheckoutModalOpen) {
                    setIsCheckoutModalOpen(false);
                    setCheckoutOrder(null);
                    // Fechar o checkout de uma comanda de mesa tambem limpa o
                    // badge "Mesa N · F7 fecha a conta" — senao ele ficava na
                    // tela mesmo com a mesa fechada, exigindo um ESC extra so
                    // pra sumir.
                    setComandaAberta(null);
                }
                if (isEditOrderModalOpen) setIsEditOrderModalOpen(false);
                return;
            }

            if (temModalAberto) return;

            // Digitos/Enter/Esc so valem NA ABA PEDIDOS — no Balcao eles sao do
            // fluxo de lancamento (CounterTab) e nao podem ser sequestrados aqui.
            if (!ehNavegacao) {
                if (activeTabRef.current !== 'orders') return;

                const alvo = e.target as HTMLElement | null;
                const digitando = !!alvo && (
                    alvo.tagName === 'INPUT' || alvo.tagName === 'TEXTAREA' || alvo.isContentEditable
                );
                if (digitando) return;

                if (ehDigito) {
                    e.preventDefault();
                    setMesaBuscada(prev => (prev + e.key).slice(0, 2));
                    return;
                }
                if (ehEsc) { e.preventDefault(); setMesaBuscada(''); setComandaAberta(null); return; }
                if (ehEnter && mesaBuscadaRef.current) {
                    e.preventDefault();
                    abrirComandaDaMesa(parseInt(mesaBuscadaRef.current, 10));
                    setMesaBuscada('');
                    return;
                }
                return;
            }

            e.preventDefault();

            // F3 = ir direto para o Balcao com foco no campo de busca de
            // produto, de QUALQUER aba (Pedidos, Comandos...). Pedido do
            // Icaro — atalho rapido para comecar a lancar um pedido.
            if (e.key === 'F3') {
                setActiveTab('counter');
                setFocusSearchSignal(prev => prev + 1);
                return;
            }

            // F7 = checkout da comanda aberta. Fecha a conta sem mouse:
            // F5 -> numero -> ENTER -> F7 -> (D/C/P) -> ENTER
            //
            // Balcão V2, pedido do Ikarus 01/10/2026 ("não sair da mesma
            // tela, no outro programa eles não saem"): se a aba ativa for o
            // Balcão e tiver uma comanda aberta lá (comandaAtivaBalcaoRef,
            // avisado pelo CounterTab via onComandaAtivaChange), monta o
            // pedido virtual da mesa NA HORA e abre o checkout -- sem
            // precisar ir pra aba Pedidos primeiro.
            if (e.key === 'F7') {
                if (activeTabRef.current === 'counter' && comandaAtivaBalcaoRef.current != null) {
                    const numero = comandaAtivaBalcaoRef.current;
                    (async () => {
                        // Pedido do Ikarus 02/10/2026: "por que esperar
                        // lançar? já no faturar" -- se a comanda ainda só
                        // está no carrinho (nunca enviada), envia sozinha
                        // (mesmo handleFinalize de sempre) antes de abrir o
                        // checkout. Só tenta enviar se ainda não existe
                        // pedido no banco pra esse número.
                        if (enviarComandaAtivaRef.current) {
                            const ok = await enviarComandaAtivaRef.current();
                            if (!ok) return; // erro já avisado pelo próprio handleFinalize
                        }
                        // CRÍTICO (achado 02/10/2026, relato do Ikarus:
                        // "lancei, apertei F7, o pedido foi criado mas o
                        // checkout não abriu"): mesmo com o await acima,
                        // `ordersRef` só é sincronizado por um useEffect
                        // separado -- lê um ciclo de render DEPOIS do
                        // setOrders. Um pequeno retry garante achar o pedido
                        // mesmo nessa folga, sem depender de timing exato.
                        let comanda = montarComandaVirtualDaMesa(numero);
                        for (let tentativa = 0; !comanda && tentativa < 5; tentativa++) {
                            await new Promise(r => setTimeout(r, 100));
                            comanda = montarComandaVirtualDaMesa(numero);
                        }
                        if (comanda) {
                            checkoutVeioDoBalcaoRef.current = true;
                            setCheckoutOrder(comanda);
                            setIsCheckoutModalOpen(true);
                        } else {
                            showNotify('Lance pelo menos um produto antes de fechar a conta.', 'warning');
                        }
                    })();
                    return;
                }
                const alvo = comandaAbertaRef.current;
                if (alvo) {
                    setCheckoutOrder(alvo);
                    setIsCheckoutModalOpen(true);
                } else {
                    showNotify('Abra uma comanda primeiro: F5, número da mesa e ENTER.', 'warning');
                }
                return;
            }

            // F8 = dividir a conta (trazido do Papaleguas, pedido do Ikarus
            // 01/10/2026). Só dentro do Balcão V2, com uma comanda aberta --
            // mesma fonte que o F7 usa (comandaAtivaBalcaoRef).
            if (e.key === 'F8') {
                if (activeTabRef.current === 'counter' && comandaAtivaBalcaoRef.current != null) {
                    const numero = comandaAtivaBalcaoRef.current;
                    (async () => {
                        // Mesmo critério do F7: envia sozinho se a comanda
                        // ainda só está no carrinho.
                        if (enviarComandaAtivaRef.current) {
                            const ok = await enviarComandaAtivaRef.current();
                            if (!ok) return;
                        }
                        // CRÍTICO (achado 02/10/2026, print do Ikarus: "F8 abriu
                        // mas total/pago/falta tudo R$ 0,00"): o SplitBillModal lê
                        // o saldo DIRETO do banco (RPC get_table_balance) -- sem
                        // o envio acima, uma comanda só no carrinho local abria
                        // a tela "vazia", parecendo quebrada. Mesmo retry do F7
                        // pra esperar ordersRef sincronizar depois do envio.
                        let comanda = montarComandaVirtualDaMesa(numero);
                        for (let tentativa = 0; !comanda && tentativa < 5; tentativa++) {
                            await new Promise(r => setTimeout(r, 100));
                            comanda = montarComandaVirtualDaMesa(numero);
                        }
                        if (comanda) {
                            setSplitBillTable(numero);
                        } else {
                            showNotify('Lance pelo menos um produto antes de dividir a conta.', 'warning');
                        }
                    })();
                } else {
                    showNotify('Abra uma comanda no Balcão primeiro.', 'warning');
                }
                return;
            }

            setActiveTab(e.key === 'F4' ? 'counter' : e.key === 'F5' ? 'orders' : 'comandos');
        };
        window.addEventListener('keydown', aoTeclar);
        return () => window.removeEventListener('keydown', aoTeclar);
    }, [isEditOrderModalOpen, isCheckoutModalOpen]);
    const [checkoutOrder, setCheckoutOrder] = useState<Order | null>(null);

    // ── BUSCA DE COMANDA POR TECLADO (aba Pedidos) ────────────────
    // Fluxo: F5 -> numero da mesa -> ENTER (abre) -> F7 (checkout).
    const [mesaBuscada, setMesaBuscada] = useState('');
    const [comandaAberta, setComandaAberta] = useState<Order | null>(null);

    // Refs espelho: o listener de teclado vive fora do ciclo de render e a
    // closure fica um ciclo atras. Ler daqui e o que evita a tecla "nao
    // funcionar as vezes". Ver Regra 10 no claude-acai.md.
    // Loja de comissao: dados extras dos pedidos (quando pagou, entrega do Pede Aki). Se o SQL 18 ainda nao rodou, fica vazio.
    const [pedidosExtra, setPedidosExtra] = useState<Record<string, PedidoExtra>>({});
    const carregarExtras = useCallback(async () => {
        if (!currentStore?.id || tipoDaLoja(currentStore) !== 'comissao') return;
        const { data, error } = await supabase.rpc('lojista_pedidos_extra', { p_store: currentStore.id });
        if (error || !Array.isArray(data)) return;
        const m: Record<string, PedidoExtra> = {};
        (data as PedidoExtra[]).forEach(x => { m[String(x.order_id)] = x; });
        setPedidosExtra(m);
    }, [currentStore?.id, currentStore?.modelo]);
    useEffect(() => {
        void carregarExtras();
        const t = setInterval(carregarExtras, 10000);
        return () => clearInterval(t);
    }, [carregarExtras]);
    const acaoDaEntrega = async (fn: 'lojista_pronto' | 'lojista_eu_entrego', o: Order) => {
        const { data, error } = await supabase.rpc(fn, { p_order: String(o.id) });
        if (error) { alert('Não foi possível agora. Verifique a internet e tente de novo.'); return; }
        if (data && data.ok === false) alert(data.erro || 'Não foi possível.');
        await carregarExtras();
    };

    const activeTabRef = useRef(activeTab);
    activeTabRef.current = activeTab;
    const mesaBuscadaRef = useRef(mesaBuscada);
    mesaBuscadaRef.current = mesaBuscada;
    const comandaAbertaRef = useRef<Order | null>(comandaAberta);
    comandaAbertaRef.current = comandaAberta;
    // Número da comanda aberta DENTRO do Balcão V2 (CounterTab) -- pedido do
    // Ikarus 01/10/2026: "não sair da mesma tela", F7 precisa funcionar sem
    // precisar ir pra aba Pedidos primeiro. Atualizado via callback do
    // próprio CounterTab (onComandaAtivaChange), não por polling.
    const comandaAtivaBalcaoRef = useRef<number | null>(null);
    const handleComandaAtivaBalcaoChange = useCallback((numero: number | null) => {
        comandaAtivaBalcaoRef.current = numero;
    }, []);
    // Preenchida pelo CounterTab com handleFinalize -- pedido do Ikarus
    // 02/10/2026: F7/F8 enviam a comanda sozinhos (se ainda só está no
    // carrinho, nunca enviada) antes de abrir checkout/split.
    const enviarComandaAtivaRef = useRef<(() => Promise<boolean>) | null>(null);
    // Marca se o checkout em andamento foi aberto pelo F7 de DENTRO do Balcão
    // -- handleConfirmCheckout usa isso pra avisar o CounterTab fechar a tela
    // da comanda sozinho, em vez de deixar o operador "preso" numa comanda
    // que já virou pedido pago.
    const checkoutVeioDoBalcaoRef = useRef(false);

    // Itens da mesa/comanda sendo dividida (F8) -- mesmo formato que o
    // Papaleguas usa (ItemDaMesa), com a origem (order_id+cartId) preservada
    // pra travar pagamento duplicado de item. Preço unitário já com adicionais.
    const itensDoSplitBill = useMemo(() => {
        if (splitBillTable == null) return [];
        return (usandoComandaLocal() ? pedidosAbertosLocais() : orders)
            .filter(o => mesmaMesa(o.table_number, splitBillTable) && o.status !== 'Entregue' && o.status !== 'Cancelado')
            .flatMap(o => (o.items || []).map((it: any, idx: number) => {
                const addons = (it.selectedAddons || []).reduce((a: number, b: any) => a + (Number(b.price) || 0), 0);
                const unit = (Number(it.price) || 0) + addons;
                const qty = Number(it.quantity) || 1;
                return {
                    order_id: String(o.id || ''),
                    cart_id: String(it.cartId || `${o.id}-${idx}`),
                    name: it.name,
                    unit_price: unit,
                    quantity: qty,
                    line_total: Number((unit * qty).toFixed(2)),
                };
            }));
    }, [orders, splitBillTable, versaoArmazem]);

    /**
     * Abre a comanda de uma mesa pelo teclado.
     * Junta TODOS os pedidos abertos daquela mesa num pedido virtual, do mesmo
     * jeito que o handleAddItems faz — assim o checkout cobra o total certo.
     */
    // Quais colunas da aba Pedidos ESTA maquina mostra (electron-store).
    // Lido a cada render: e leitura de cache, barata, e assim a tela reage
    // assim que o operador salva a configuracao.
    const mostraEntrega = estacaoMostraJanela('entrega');
    const mostraSalao = estacaoMostraJanela('salao');

    // Extraído de abrirComandaDaMesa (que só fazia setState, sem devolver
    // nada) -- pedido do Ikarus 01/10/2026, "não sair da mesma tela": o F7
    // dentro do Balcão V2 precisa do pedido virtual montado NA HORA, na mesma
    // tecla, pra já abrir o checkout -- não dá pra esperar um re-render.
    const montarComandaVirtualDaMesa = useCallback((numeroMesa: number): Order | null => {
        // mesmaMesa(): o banco devolve table_number como STRING. Com `===`
        // direto, "1" === 1 era false e isto dizia "mesa nao tem comanda"
        // com a comanda aberta na tela ao lado.
        // Balcão V2 offline: a comanda aberta mora no disco do PC, não no banco.
        const daMesa = usandoComandaLocal() ? pedidosAbertosDaComanda(numeroMesa) : ordersRef.current.filter(o =>
            mesmaMesa(o.table_number, numeroMesa) &&
            o.status !== 'Entregue' && o.status !== 'Cancelado'
        );
        if (daMesa.length === 0) return null;

        // O nome pode vir em qualquer um dos pedidos da mesa, e chega
        // grudado no numero ("Mesa 1 · TECX SISTEMAS"). nomeDaComanda()
        // devolve so a parte digitada pelo operador.
        const nomeReal = nomeDaComanda(daMesa);
        return {
            ...daMesa[0],
            customerName: nomeReal || daMesa[0].customerName,
            items: daMesa.flatMap(o => o.items || []),
            total: daMesa.reduce((soma, o) => soma + (Number(o.total) || 0), 0),
        };
    }, []);

    const abrirComandaDaMesa = useCallback((numeroMesa: number) => {
        // "MESA" ou "COMANDA" (Balcão V2 -- slots 1-20). Achado em
        // 30/09/2026, print do Ikarus mostrando "Mesa N" mesmo lançando
        // pelo fluxo de comandas.
        const rotulo = settings?.balcaoV2 ? 'Comanda' : 'Mesa';
        const comanda = montarComandaVirtualDaMesa(numeroMesa);

        if (!comanda) {
            setComandaAberta(null);
            showNotify(`${rotulo} ${numeroMesa} não tem comanda aberta.`, 'warning');
            return;
        }

        setComandaAberta(comanda);
        setSelectedOrder(comanda);
        showNotify(`${rotulo} ${numeroMesa} · R$ ${comanda.total.toFixed(2)} · F7 para fechar`);
    }, [settings?.balcaoV2, montarComandaVirtualDaMesa]);
    const [showPrintSplash, setShowPrintSplash] = useState(false);
    const [darkMode, setDarkMode] = useState(() => {
        const saved = localStorage.getItem('theme');
        return saved === 'dark' || (!saved && window.matchMedia('(prefers-color-scheme: dark)').matches);
    });

    useEffect(() => {
        if (darkMode) {
            document.documentElement.classList.add('dark');
            localStorage.setItem('theme', 'dark');
        } else {
            document.documentElement.classList.remove('dark');
            localStorage.setItem('theme', 'light');
        }
    }, [darkMode]);

    useEffect(() => {
        if (activeTab === 'kitchen') {
            document.documentElement.classList.add('kitchen-mode');
            document.body.classList.add('kitchen-mode');
            
            return () => {
                document.documentElement.classList.remove('kitchen-mode');
                document.body.classList.remove('kitchen-mode');
            }
        } else {
            document.documentElement.classList.remove('kitchen-mode');
            document.body.classList.remove('kitchen-mode');
        }
    }, [activeTab]);

    const [installPrompt, setInstallPrompt] = (useState as any)(null);

    useEffect(() => {
        const checkPrompt = () => {
            const prompt = (window as any).deferredPrompt;
            if (prompt) {
                setInstallPrompt(prompt);
            }
        };

        const handler = (e: any) => {
            e.preventDefault();
            setInstallPrompt(e);
            (window as any).deferredPrompt = e;
        };

        checkPrompt();

        window.addEventListener('beforeinstallprompt', handler);
        return () => window.removeEventListener('beforeinstallprompt', handler);
    }, []);

    const handleInstallClick = async () => {
        if (!installPrompt) return;
        installPrompt.prompt();
        const { outcome } = await installPrompt.userChoice;
        if (outcome === 'accepted') {
            setInstallPrompt(null);
            (window as any).deferredPrompt = null;
        }
    };

    const ordersRef = useRef<Order[]>([]);
    const tvChannelRef = useRef<any>(null);

    useEffect(() => {
        ordersRef.current = orders;
    }, [orders]);

    // CRÍTICO (achado em 01/10/2026, véspera da demo pro Marlon: "lancei a
    // Comanda 1, depois a 2, depois a 3 rapidinho -- a 1 ficou PENDENTE pra
    // sempre no Balcão, mesmo já tendo virado pedido de verdade"). Cada envio
    // chama loadData(true), e o fetch da Comanda 1 (disparado primeiro) podia
    // responder DEPOIS dos fetches 2 e 3 (race de rede comum no Supabase) --
    // `setOrders(ordersData)` sobrescrevia tudo com um snapshot mais velho,
    // sem a Comanda 1 ainda, fazendo o card dela "esquecer" que já foi
    // enviada. Contador de chamada: só a resposta MAIS RECENTE (maior id) tem
    // permissão de gravar o estado -- uma resposta antiga que chega atrasada
    // é descartada.
    const loadDataCallIdRef = useRef(0);

    // Guardas separadas (06/10/2026): antes TODA recarga de pedidos (polling de 30 s, envio, checkout)
    // invalidava uma carga completa em andamento -- e agora o cardapio so recarrega de 10 em 10 min,
    // entao essa carga nao pode ser descartada por um refresh de pedidos qualquer.
    const ordersCallIdRef = useRef(0);
    const ultimaCargaCompletaRef = useRef(0);

    /**
     * Recarrega SO os pedidos ativos (~0,2 s). E o que envio de comanda, checkout, cancelar etc. usam:
     * cardapio/adicionais/configuracoes/promocoes (~1 s, em sequencia) quase nunca mudam e so recarregam
     * de 10 em 10 minutos, ao salvar algo no Admin, ou pelo botao "Atualizar cardapio".
     * Sem som nem impressao de redundancia (isso continua so no polling de 30 s).
     */
    const recarregarSoPedidos = async () => {
        if (!currentStore) return;
        const chamadaId = ++ordersCallIdRef.current;
        try {
            const ordersData = await fetchActiveOrders(currentStore.id);
            if (chamadaId !== ordersCallIdRef.current) return; // resposta obsoleta, descarta
            setOrders(ordersData);
        } catch (error) {
            console.error('Error refreshing orders:', error);
        }
    };

    // Aba que o modelo/plano da loja não libera (atalho F4/F6, ou o Ikarus mudou o modelo): volta para Pedidos.
    useEffect(() => {
        if (currentStore && !abaLiberada(currentStore, activeTab)) setActiveTab('orders');
    }, [currentStore?.modelo, currentStore?.plan, activeTab]);

    const loadData = async (silent = false) => {
        if (!currentStore) return;
        const chamadaId = ++loadDataCallIdRef.current;
        const chamadaPedidosId = ++ordersCallIdRef.current;
        try {
            if (!silent) setLoading(true);
            // Cada parte carrega separada: uma que falha (loja nova sem linha de configuracoes, por exemplo)
            // nao pode esconder o cardapio e as categorias.
            const [pedidosR, menuR, settingsR, promocoesR] = await Promise.allSettled([
                fetchActiveOrders(currentStore.id),
                fetchMenuForAdmin(currentStore.id),
                fetchSettings(currentStore.id),
                fetchAllPromotions(currentStore.id)
            ]);
            const falhou = (r: PromiseSettledResult<any>, nome: string) => {
                if (r.status === 'rejected') console.error(`Error loading admin data (${nome}):`, r.reason);
            };
            falhou(pedidosR, 'pedidos'); falhou(menuR, 'cardapio'); falhou(settingsR, 'configuracoes'); falhou(promocoesR, 'promocoes');

            // Pedidos: so aplica se nenhuma recarga de pedidos mais nova chegou antes.
            if (pedidosR.status === 'fulfilled' && chamadaPedidosId === ordersCallIdRef.current) setOrders(pedidosR.value);
            // Cardapio/configuracoes: so descarta se OUTRA carga completa mais nova existe.
            if (chamadaId !== loadDataCallIdRef.current) return;
            ultimaCargaCompletaRef.current = Date.now();

            if (menuR.status === 'fulfilled') {
                setCategories(menuR.value.categories);
                setMenuItems(menuR.value.menuItems);
                setAddons(menuR.value.addons || []);
            }
            if (settingsR.status === 'fulfilled') setSettings(settingsR.value);
            if (promocoesR.status === 'fulfilled') setPromotions(promocoesR.value);
        } catch (error) {
            console.error("Error loading admin data:", error);
        } finally {
            if (!silent) setLoading(false);
        }
    };

    // Lightweight refresh for real-time updates
    const refreshOrdersOnly = async () => {
        if (!currentStore) return;
        // Mesmo guard de loadData: o polling de 30s roda em paralelo com
        // envios manuais do Balcão, então uma resposta deste fetch pode
        // chegar atrasada e sobrescrever um estado mais novo.
        const chamadaId = ++ordersCallIdRef.current;
        try {
            console.log(`[Polling] Checking for new orders... Store ID: ${currentStore.id}`);
            const ordersData = await fetchActiveOrders(currentStore.id);
            if (chamadaId !== ordersCallIdRef.current) return; // resposta obsoleta, descarta

            // REDUNDANCY: Check for unprinted orders in the poll result
            if (podeImprimirSozinho()) {
                const unprinted = ordersData.filter(o =>
                    !o.printed &&
                    // não despeja na impressora pedido velho que nunca foi impresso
                    (!!o.table_number || Date.now() - new Date(o.timestamp || Date.now()).getTime() < 3 * 3600 * 1000) && 
                    (o.dailyOrderNumber > 0 || o.origin === 'BALCÃO' || o.origin === 'WEB' || o.origin === 'AI') &&
                    !currentlyPrintingIds.current.has(o.id!) &&
                    !printedOrderIds.current.has(o.id!)
                );

                if (unprinted.length > 0) {
                    console.log(`[Polling] Found ${unprinted.length} unprinted orders. Triggering redundancy print.`);
                    unprinted.forEach(order => {
                        handlePrintOrder({ ...order, settings: settingsRef.current } as any);
                    });
                }
            }
            {

                // Sound for new orders not seen before
                const pedidoNovo = ordersData.find(o => !ordersRef.current.find(lo => lo.id === o.id));
                if (pedidoNovo && notificationSound.current) {
                    console.log(`[Polling] New order(s) detected via polling. Playing sound.`);
                    // Toca so se ESTA maquina deve tocar este tipo de pedido.
                    // A cozinha pode querer so entregas; o salao so o salao.
                    // Ver Configuracoes -> Esta Maquina -> "O que esta maquina toca".
                    // Pedido completo (nao so orderType) desde 23/09/2026 --
                    // sem origin/table_number a Retirada do site nunca era
                    // reconhecida (ver classificarTipoPedido em estacaoService.ts).
                    if (estacaoDeveTocar({
                        orderType: pedidoNovo.orderType,
                        origin: pedidoNovo.origin,
                        tableNumber: pedidoNovo.table_number,
                        deliveryFee: pedidoNovo.deliveryFee,
                    })) {
                        tocarSirene(
                            (settingsRef.current?.sireneTipo as TipoSirene) || 'sino',
                            Number(settingsRef.current?.sireneVolume) || 3
                        );
                    }
                }
            }

            setOrders(ordersData);
        } catch (error) {
            console.error("Error refreshing orders:", error);
        }
    };

    // Sound notification ref
    const notificationSound = useRef<HTMLAudioElement | null>(null);

    useEffect(() => {
        // High quality "ding-dong" or chime sound
        notificationSound.current = new Audio('https://assets.mixkit.co/active_storage/sfx/2869/2869-preview.mp3');
        notificationSound.current.volume = 0.8;
    }, []);

    useEffect(() => {
        if (!currentStore) return;
        loadData();
        const interval = setInterval(() => refreshOrdersOnly(), 30000); // Poll orders every 30s
        // Cardapio, adicionais, configuracoes e promocoes: de 10 em 10 minutos (pedido do Ikarus, 06/10/2026:
        // "nao e toda hora que atualizam preco"). No PC que edita, atualiza na hora; nos outros, ate 10 min
        // ou pelo botao "Atualizar cardapio".
        const intervaloCardapio = setInterval(() => loadData(true), 10 * 60 * 1000);

        // Real-time subscription
        const subscription = supabase
            .channel('public:orders')
            .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'orders', filter: `store_id=eq.${currentStore?.id}` }, (payload) => {
                // Pedido online ainda sem pagamento: o lojista nao ve, nao toca e nao imprime. Aparece quando o PIX confirma (UPDATE).
                if ((payload.new as any)?.status === 'Aguardando pagamento') return;
                console.log('New order received via real-time:', payload.new);
                
                // Play sound for all new orders IMMEDIATELY
                if (notificationSound.current) {
                    // Toca so se ESTA maquina deve tocar este tipo de pedido.
                    // A cozinha pode querer so entregas; o salao so o salao.
                    // Ver Configuracoes -> Esta Maquina -> "O que esta maquina toca".
                    // payload.new vem cru do Postgres (snake_case) -- mesmos
                    // campos que classificarTipoPedido precisa, so com nome
                    // diferente. Ver nota de 23/09/2026 no outro call-site.
                    const raw = payload.new as any;
                    if (estacaoDeveTocar({
                        orderType: raw?.order_type,
                        origin: raw?.origin,
                        tableNumber: raw?.table_number,
                        deliveryFee: raw?.delivery_fee,
                    })) {
                        tocarSirene(
                            (settingsRef.current?.sireneTipo as TipoSirene) || 'sino',
                            Number(settingsRef.current?.sireneVolume) || 3
                        );
                    }
                }

                showNotify(`Novo pedido recebido!`, 'success');

                const newOrder = mapOrderFromDB(payload.new);

                if (podeImprimirSozinho()) {
                    console.log(`[RealTime] New order received (#${newOrder.dailyOrderNumber}). ID: ${newOrder.id}`);
                    // Automatic print for orders that already have a number
                    // Fallback: Also print WEB/AI orders even if number is 0 to avoid losing prints
                    const isManualSource = newOrder.origin === 'BALCÃO' || newOrder.origin === 'WEB' || newOrder.origin === 'AI';
                    if (!newOrder.printed && (newOrder.dailyOrderNumber > 0 || isManualSource)) {
                         console.log(`[RealTime] Triggering auto-print (INSERT) for #${newOrder.id} (Origin: ${newOrder.origin})`);
                         handlePrintOrder({ ...newOrder, settings: settingsRef.current } as any);
                    } else {
                         console.log(`[RealTime] INSERT for #${newOrder.id} - Queueing for number assignment...`);
                    }
                }

                refreshOrdersOnly();
            })
            .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'orders', filter: `store_id=eq.${currentStore?.id}` }, async (payload) => {
                console.log(`[RealTime] UPDATE received for #${payload.new.id}. Daily: ${payload.new.daily_order_number}, Status: ${payload.new.status}`);
                
                // Pedido online que ainda nao foi pago ou venceu: invisivel para o lojista.
                if (['Aguardando pagamento', 'Expirado'].includes((payload.new as any)?.status)) return;

                const updatedOrder = mapOrderFromDB(payload.new);
                
                // ROBUST LOOP PROTECTION: Compare against LOCAL state
                const localOrder = ordersRef.current.find(o => o.id === updatedOrder.id);

                // Pedido online que acabou de ser pago (PIX confirmado): para o lojista e um pedido novo (som, aviso e lista).
                if (!localOrder && (payload.new as any)?.payment_status === 'pago' && updatedOrder.status === 'Novo') {
                    const raw = payload.new as any;
                    if (estacaoDeveTocar({ orderType: raw?.order_type, origin: raw?.origin, tableNumber: raw?.table_number, deliveryFee: raw?.delivery_fee }) && notificationSound.current) {
                        tocarSirene((settingsRef.current?.sireneTipo as TipoSirene) || 'sino', Number(settingsRef.current?.sireneVolume) || 3);
                    }
                    showNotify('Novo pedido recebido (PIX pago)!', 'success');
                    refreshOrdersOnly();
                }

                if (localOrder) {
                    const itemsChanged = JSON.stringify(updatedOrder.items) !== JSON.stringify(localOrder.items);
                    const statusChanged = updatedOrder.status !== localOrder.status;
                    const numberInitialized = updatedOrder.dailyOrderNumber > 0 && localOrder.dailyOrderNumber === 0;

                    // PRINT TRIGGER: If it's NOT printed yet AND (just got a number OR items changed OR status changed)
                    const shouldTryPrint = !updatedOrder.printed && (numberInitialized || itemsChanged || (updatedOrder.dailyOrderNumber > 0 && !(localOrder?.printed)));

                    if (statusChanged) {
                        // Notificação via robô local removida (agora é via Trigger do Banco de Dados)
                        if (!itemsChanged && !numberInitialized && !shouldTryPrint) {
                            setOrders(prev => prev.map(o => o.id === updatedOrder.id ? updatedOrder : o));
                            return;
                        }
                    } else if (!itemsChanged && !statusChanged && !numberInitialized && !shouldTryPrint) {
                        console.log(`[RealTime] Skipping update trigger for #${updatedOrder.dailyOrderNumber} - No structural change.`);
                        setOrders(prev => prev.map(o => o.id === updatedOrder.id ? updatedOrder : o));
                        return;
                    }

                    if (numberInitialized) {
                        console.log(`[RealTime] Order number initialized (#${updatedOrder.dailyOrderNumber}).`);
                    }
                    
                    console.log(`[RealTime] shouldTryPrint: ${shouldTryPrint}, statusChanged: ${statusChanged}, itemsChanged: ${itemsChanged}`);
                }
                
                // Imprime a atualização onde há impressora (exe ou vigia); mesa fechando ou entregue não imprime
                if (podeImprimirSozinho()) {
                    const skipPrintStatuses = ['Entregue', 'Cancelado'];
                    const isTableRequestingBill = updatedOrder.status === 'Conta Solicitada' && updatedOrder.table_number;
                    const isTableUpdate = updatedOrder.table_number && !isTableRequestingBill;
                    
                    if (!skipPrintStatuses.includes(updatedOrder.status) && !isTableRequestingBill) {
                        // Skip automatic prints for table updates (manual only as requested)
                        if (isTableUpdate && !updatedOrder.items?.some((i: any) => !i.printed)) {
                            console.log(`[RealTime] Skipping automatic print for TABLE UPDATE #${updatedOrder.dailyOrderNumber} - No new items.`);
                        } else if (!updatedOrder.printed || updatedOrder.items?.some((i: any) => !i.printed)) {
                            let orderItems = (updatedOrder.items && updatedOrder.items.length > 0) 
                                ? updatedOrder.items 
                                : (localOrder?.items || []);

                            let finalOrder = {
                                ...(localOrder || {}),
                                ...updatedOrder,
                                items: orderItems,
                                settings: settingsRef.current
                            };

                            // ROBUST FETCH: If items are STILL missing, fetch the full order from DB
                            if (!orderItems || orderItems.length === 0) {
                                console.log(`[RealTime] Items missing for order #${updatedOrder.id}. Fetching full record...`);
                                const fullOrder = await fetchOrderById(updatedOrder.id!);
                                if (fullOrder && fullOrder.items && fullOrder.items.length > 0) {
                                    finalOrder = { ...fullOrder, settings: settingsRef.current };
                                    orderItems = fullOrder.items;
                                } else {
                                    console.warn(`[RealTime] Skipping auto-print for #${updatedOrder.id} - STILL NO ITEMS FOUND.`);
                                    return;
                                }
                            }

                            console.log(`[RealTime] Auto-print TRIGGER (UPDATE) for order #${finalOrder.dailyOrderNumber || finalOrder.id}`);
                            setTimeout(() => handlePrintOrder(finalOrder as any), 800); 
                        }
                    }
                }

                refreshOrdersOnly();
            })
            .subscribe((status) => {
                console.log(`[RealTime] Subscription Status: ${status}. Filter Store ID: ${currentStore?.id}`);
            });

        // Initialize TV Channel connection
        tvChannelRef.current = supabase.channel('tv_overlay_events');
        tvChannelRef.current.subscribe();

        return () => {
            clearInterval(interval);
            clearInterval(intervaloCardapio);
            supabase.removeChannel(subscription);
            if (tvChannelRef.current) {
                supabase.removeChannel(tvChannelRef.current);
            }
        };
    }, [currentStore]);

    // Availability Reminder Logic - Adjusted frequency
    useEffect(() => {
        if (!menuItems.length && !addons.length) return;

        const unavailableCount = menuItems.filter(i => !i.isAvailable).length + addons.filter(a => !a.isAvailable).length;
        if (unavailableCount === 0) return;

        // Check if enough time has passed since last reminder (e.g., 4 hours)
        const lastShownTimestamp = localStorage.getItem('availability_reminder_last_shown');
        const now = Date.now();
        const FOUR_HOURS = 4 * 60 * 60 * 1000;

        if (!lastShownTimestamp || (now - parseInt(lastShownTimestamp) > FOUR_HOURS)) {
            // Only show if we are on the dashboard (orders) or explicitly entering the menu to fix it
            if (activeTab === 'orders' || activeTab === 'menu') {
                setShowAvailabilityReminder(true);
                localStorage.setItem('availability_reminder_last_shown', now.toString());
            }
        }
    }, [activeTab, menuItems.length, addons.length]);

    // Menu Filtering Logic
    const filteredMenuItems = useMemo(() => {
        if (!menuSearchTerm) return menuItems;
        const search = normalizeString(menuSearchTerm);
        return menuItems.filter(item => 
            normalizeString(item.name).includes(search) || 
            normalizeString(item.description || '').includes(search) ||
            item.id.toString().includes(search)
        );
    }, [menuItems, menuSearchTerm]);

    const filteredCategories = useMemo(() => {
        if (!menuSearchTerm) return categories;
        const search = normalizeString(menuSearchTerm);
        return categories.filter(cat => {
            const matchesCat = normalizeString(cat.name).includes(search);
            const hasMatchingItem = menuItems.some(item => 
                item.categoryId === cat.id && 
                (normalizeString(item.name).includes(search) || normalizeString(item.description || '').includes(search))
            );
            return matchesCat || hasMatchingItem;
        });
    }, [categories, menuItems, menuSearchTerm]);

    const filteredAddons = useMemo(() => {
        const doTipo = filtroTipoAddon === 'todos' ? addons
            : addons.filter(a => filtroTipoAddon === 'sem' ? !a.tipoComplemento : a.tipoComplemento === filtroTipoAddon);
        if (!menuSearchTerm) return doTipo;
        const search = normalizeString(menuSearchTerm);
        return doTipo.filter(addon => normalizeString(addon.name).includes(search));
    }, [addons, menuSearchTerm, filtroTipoAddon]);

    const printedOrderIds = useRef<Set<string>>(new Set());
    const currentlyPrintingIds = useRef<Set<string>>(new Set());


    // Global Auto-Draw Logic
    useEffect(() => {
        if (!currentStore || !settings?.isRaffleEnabled || !settings?.raffleDrawDate || settings.lastRaffleWinner) return;

        const checkAndRunRaffle = async () => {
            const now = new Date();
            const drawDate = new Date(settings.raffleDrawDate!);

            if (now >= drawDate) {
                console.log("Auto-Draw: Time reached! Executing raffle...");
                try {
                    // 1. Fetch eligible customers
                    const endDate = new Date(drawDate);
                    const startDate = new Date(drawDate);
                    startDate.setDate(startDate.getDate() - 7);

                    console.log(`Auto-Draw: Searching orders from ${startDate.toISOString()} to ${endDate.toISOString()}`);

                    const customers = await fetchEligibleCustomersForRaffle(
                        currentStore.id,
                        startDate.toISOString(),
                        endDate.toISOString()
                    );

                    if (customers.length > 0) {
                        // 2. Pick a winner
                        const randomIndex = Math.floor(Math.random() * customers.length);
                        const winner = customers[randomIndex];

                        // 3. Save winner
                        await updateSettings(currentStore.id, { lastRaffleWinner: winner.name });
                        console.log("Auto-Draw: Winner saved:", winner.name);

                        // 4. Refresh data
                        await loadData(true);
                        alert(`Sorteio Automático Realizado! Vencedor: ${winner.name}`);
                    } else {
                        console.log("Auto-Draw: No eligible customers found.");
                        alert("Sorteio Automático: Nenhum participante elegível encontrado nos últimos 30 dias.");
                    }
                } catch (error) {
                    console.error("Auto-Draw Error:", error);
                }
            }
        };

        const interval = setInterval(checkAndRunRaffle, 60000);
        checkAndRunRaffle();

        return () => clearInterval(interval);
    }, [currentStore, settings?.isRaffleEnabled, settings?.raffleDrawDate, settings?.lastRaffleWinner]);

    const handleSaveCategory = async (category: Partial<Category>) => {
        if (!currentStore) return;
        try {
            if (category.id) {
                await updateCategory(category.id, { name: category.name });
            } else {
                if (!category.name) throw new Error("Nome da categoria é obrigatório");
                await createCategory({ name: category.name, store_id: currentStore.id });
            }
            await loadData(true);
        } catch (error) {
            console.error("Error saving category:", error);
            alert("Erro ao salvar categoria");
        }
    };

    const handleDeleteCategory = async (id: number) => {
        if (!confirm("Tem certeza? Isso pode afetar itens vinculados.")) return;
        try {
            await deleteCategory(id);
            await loadData(true);
        } catch (error) {
            console.error("Error deleting category:", error);
            alert("Erro ao excluir categoria");
        }
    };

    const handleSaveItem = async (item: Partial<MenuItem>) => {
        if (!currentStore) return;
        try {
            if (item.categoryId) {
                setLastSelectedCategoryId(item.categoryId);
            }

            if (item.id) {
                await updateMenuItem(item.id, item);
            } else {
                // Ensure required fields are present for creation if needed, or rely on backend/types
                await createMenuItem({ ...item, store_id: currentStore.id } as any);
            }
            await loadData();
        } catch (error) {
            console.error("Error saving item:", error);
            alert(`Erro ao salvar item: ${(error as any).message || error}`);
        }
    };

    const handleDeleteItem = async (id: number) => {
        if (!confirm("Tem certeza que deseja excluir este item?")) return;
        try {
            await deleteMenuItem(id);
            await loadData(true);
        } catch (error) {
            console.error("Error deleting item:", error);
            alert("Erro ao excluir item");
        }
    };

    const handleAvailabilityToggle = async (item: MenuItem) => {
        try {
            await updateMenuItem(item.id, { isAvailable: !item.isAvailable });
            setMenuItems(prev => prev.map(i => i.id === item.id ? { ...i, isAvailable: !item.isAvailable } : i));
        } catch (error) {
            console.error("Error toggling availability:", error);
            alert("Erro ao alterar disponibilidade");
        }
    };

    const handleToggleAddonGlobal = async (addon: Addon) => {
        try {
            const updatedAvailable = !addon.isAvailable;

            // Optimistic update for addons list
            setAddons(prev => prev.map(a => a.id === addon.id ? { ...a, isAvailable: updatedAvailable } : a));

            // Optimistic update for menu items
            setMenuItems(prev => prev.map(item => ({
                ...item,
                selectedAddons: item.selectedAddons?.map(a => a.id === addon.id ? { ...a, isAvailable: updatedAvailable } : a) || []
            })));

            await updateAddon(addon.id, { isAvailable: updatedAvailable });
        } catch (error) {
            console.error("Error toggling addon availability:", error);
            alert("Erro ao alterar disponibilidade do adicional");
            loadData(true);
        }
    };

    const handleSaveSettings = async (newSettings: Partial<SettingsType>) => {
        if (!currentStore) return;
        try {
            await updateSettings(currentStore.id, newSettings);
            await loadData(true);
            alert("Configurações salvas com sucesso!");
        } catch (error: any) {
            console.error("Error saving settings:", error);
            if (error.message?.includes("column")) {
                alert("Erro: Colunas faltando no banco. Rode o script SQL!");
            } else {
                alert("Erro ao salvar configurações");
            }
        }
    };

    const handleLogout = async () => {
        await supabase.auth.signOut();
        navigate(`/${currentStore?.slug}/login`);
    };

    // Vigia ligou (ou as configurações acabaram de chegar): imprime o que ficou esperando.
    atualizarPedidosRef.current = () => { refreshOrdersOnly(); };
    useEffect(() => {
        if (vigia.situacao === 'ligado' && settings) atualizarPedidosRef.current();
    }, [vigia.situacao, !!settings]);

    const handleToggleBot = async (forceStatus?: boolean) => {
        if (!currentStore || !settings) return;
        const newStatus = forceStatus !== undefined ? forceStatus : !settings.isBotEnabled;
        try {
            await updateSettings(currentStore.id, { isBotEnabled: newStatus });
            setSettings({ ...settings, isBotEnabled: newStatus });
            
            // Sync with local Electron bot process
            if ((window as any).electron) {
                (window as any).electron.toggleBot(newStatus);
            }
        } catch (error: any) {
            console.error("Error toggling bot:", error);
            if (error.message?.includes("column")) {
                alert("Erro: Coluna 'is_bot_enabled' faltando. Rode o script SQL de correção!");
            } else {
                alert("Erro ao mudar status do robô");
            }
        }
    };

    const handleCreatePromotion = async (promo: Omit<Promotion, 'id'>) => {
        if (!currentStore) return;
        try {
            await createPromotion({ ...promo, store_id: currentStore.id });
            await loadData(true);
        } catch (error) {
            console.error("Error creating promotion:", error);
            alert("Erro ao criar promoção");
        }
    };

    const handleUpdatePromotion = async (id: string | number, updates: Partial<Promotion>) => {
        try {
            await updatePromotion(id, updates);
            await loadData(true);
        } catch (error) {
            console.error("Error updating promotion:", error);
            alert("Erro ao atualizar promoção");
        }
    };

    const handleDeletePromotion = async (id: string | number) => {
        if (!confirm("Excluir promoção?")) return;
        try {
            await deletePromotion(id);
            await loadData(true);
        } catch (error) {
            console.error("Error deleting promotion:", error);
            alert("Erro ao excluir promoção");
        }
    };

    const handleUpdateOrder = async (orderId: string, updates: Partial<Order>) => {
        try {
            await updateOrder(orderId, updates);
            await recarregarSoPedidos();
            if (selectedOrder?.id === orderId) {
                setSelectedOrder(prev => prev ? { ...prev, ...updates } : null);
            }
        } catch (error) {
            console.error("Error updating order:", error);
            alert("Erro ao atualizar pedido");
        }
    };

    // PROTECTED: handlePrintOrder is the central bridge for all printing.
    // force=true is used for manual button clicks to bypass double-print protection.
    const handlePrintOrder = useCallback(async (order: Order, force = false) => {
        if (!order.id) return;
        // Sem as configurações da loja não se sabe qual impressora nem quais vias: a busca seguinte imprime.
        if (!force && !settingsRef.current) return;

        // 1. Memory lock to prevent redundant concurrent triggers from real-time events
        if (!force && currentlyPrintingIds.current.has(order.id)) {
            console.log(`[PrintDebug] Job ALREADY in progress for order #${order.id}. Skipping duplicate trigger.`);
            return;
        }


        // 1b. Impressao automatica de MESA e de RETIRADA, configuraveis
        // INDEPENDENTEMENTE por estacao/PC -- pedido do Ikarus, 23/09/2026:
        // "vamos dar todas as opcoes para o usuario... cada um com seu
        // tratamento separado" (Entrega/Retirada/Mesa). Nao hardcodar
        // "Retirada sempre imprime": um PC de cozinha, por exemplo, pode
        // querer NAO imprimir Retirada mesmo com Entrega ligada.
        //
        // Classificacao delegada a classificarTipoPedido (estacaoService.ts)
        // -- FONTE UNICA da regra "Balcao sem mesa + origin WEB/APP/AI conta
        // como Retirada", usada tambem por estacaoDeveTocar (som) desde
        // 23/09/2026. Antes cada lugar tinha sua propria copia e elas
        // desalinhavam -- foi a causa do bug original.
        const tipoPedido = classificarTipoPedido({
            orderType: order.orderType,
            origin: order.origin,
            tableNumber: order.table_number,
            deliveryFee: order.deliveryFee,
        });
        const ehMesa = tipoPedido === 'mesa';
        const ehRetirada = tipoPedido === 'retirada';

        const autoPrintMesaLigado = settingsRef.current?.autoPrintDineIn !== false;
        const autoPrintRetiradaLigado = settingsRef.current?.autoPrintRetirada !== false;

        if (!force && ehMesa && !autoPrintMesaLigado) {
            console.log(`[Printer] Auto-print de MESA desligado nas configuracoes. Pedido #${order.id} recebido sem imprimir.`);
            return;
        }
        if (!force && ehRetirada && !autoPrintRetiradaLigado) {
            console.log(`[Printer] Auto-print de RETIRADA desligado nas configuracoes. Pedido #${order.id} recebido sem imprimir.`);
            return;
        }

        const hasUnprinted = order.items.some(i => !i.printed);
        
        // 2. CENTRAL BLOCK: Table orders are manual only for UPDATES (requested by user)
        // If it's a new order (order.printed is false), we allow the first auto-print.
        // If it was already printed, subsequent updates are manual-selective only.
        if (!force && order.table_number && (order.printed || printedOrderIds.current.has(order.id))) {
            console.log(`[Printer] Skipping automatic print for TABLE UPDATE #${order.table_number}. Manual selective print only.`);
            return;
        }

        const isFinalStatus = order.status === 'Entregue' || order.status === 'Conta Solicitada';
        const isTableClosure = order.table_number && isFinalStatus;
        
        if (isTableClosure && !force) {
            console.log(`[Printer] Skipping TABLE finalization #${order.id} (Status: ${order.status}) - Automatic printing disabled.`);
            return;
        }

        // 3. Cooldown lock for already printed orders without new items
        // We removed the strict "order.printed === true" check because sometimes real-time updates arrive
        // with old printed=false state before the first print finishes saving to the DB.
        if (!force && !hasUnprinted && printedOrderIds.current.has(order.id)) {
            console.log(`[PrintDebug] HARD LOCK: Pedido #${order.id} já impresso nesta máquina e sem novos itens. Bloqueando.`);
            return;
        }

        // O splash so aparece se ESTA maquina vai imprimir de fato. Sem isto,
        // o PC do salao com impressao desativada mostrava "imprimindo..." sem
        // nada sair. Ver Configuracoes -> Esta Maquina.
        if (force && (!estacaoAtiva() || estacaoDeveImprimir(order.origin))) {
            setShowPrintSplash(true);
        }

        console.log(`[PrintDebug] Processing order #${order.id} (Number: #${order.dailyOrderNumber}, Forced: ${force}, HasUnprinted: ${hasUnprinted}, Origin: ${order.origin})`);

        // Add to printing queue
        currentlyPrintingIds.current.add(order.id);

        // ── TRAVA NO BANCO (impressaoLockService) ────────────────────
        // As travas em memoria acima tem uma janela entre "checar" e "marcar",
        // e o realtime + o polling passavam os dois por ela — o pedido saia 2x
        // MESMO COM UMA SO MAQUINA. Aqui o Postgres recusa a segunda insercao
        // de forma atomica, sem depender de timing.
        // Reimpressao manual (force) limpa a reserva antes, para sempre funcionar.
        if (force) {
            await liberarTodasAsVias(order.id);
        } else {
            const reservou = await reservarImpressao(order.id, order.store_id, 'principal');
            if (!reservou) {
                currentlyPrintingIds.current.delete(order.id);
                return;
            }
        }

        try {
            const currentSettings = settingsRef.current;
            
            // Pass the items as they are. The printerService will filter for production receipts.
            // QR da retirada para o motoboy do Pede Aki (SQL 33). Sem entrega pelo app, sem o SQL ou sem resposta, imprime sem QR.
            let qrRetirada: string | undefined;
            if (order.orderType === 'Entrega') {
                const resposta: any = await Promise.race([
                    Promise.resolve(supabase.rpc('lojista_qr_retirada', { p_order: String(order.id) })).catch(() => null),
                    new Promise(r => setTimeout(() => r(null), 3000)),
                ]);
                if (typeof resposta?.data === 'string') qrRetirada = resposta.data;
            }

            const success = await printOrder({
                ...order,
                qrRetirada,
                comboPrice: currentSettings?.comboPrice,
                settings: currentSettings
            } as any, force);

            if (success && success.success) {
                // 3. Mark everything as printed in DB (Order + Items)
                await markOrderItemsAsPrinted(order.id);
                
                // Registra na memória que já foi impresso nesta máquina para evitar duplicidade na trava 3
                printedOrderIds.current.add(order.id);
                
                // Update local state and current selection if needed
                const updateFn = (prev: Order[]) => prev.map(o => o.id === order.id ? { ...o, printed: true, items: o.items.map(i => ({...i, printed: true})) } : o);
                setOrders(updateFn);
                
                if (selectedOrder?.id === order.id) {
                    setSelectedOrder(prev => prev ? { ...prev, printed: true, items: prev.items.map(i => ({...i, printed: true})) } : null);
                }
                
                setNaoImpressos(({ [order.id!]: _saiu, ...resto }) => resto);
                showNotify("Pedido impresso!");
            } else {
                console.warn("Print execution failed:", success?.message);
                // Falhou: devolve a reserva para uma nova tentativa poder imprimir.
                // (fora de escopo nao precisa: aquela estacao nao deve imprimir mesmo)
                if (!(success as any)?.foraDeEscopo) {
                    await liberarImpressao(order.id, 'principal');
                }
                if (!(success as any)?.foraDeEscopo) {
                    const numero = order.dailyOrderNumber ? `#${order.dailyOrderNumber}` : 'novo';
                    setNaoImpressos(a => ({ ...a, [order.id!]: `Pedido ${numero}: ${success?.message || 'verifique a impressora'}` }));
                    if (force) showNotify(`Erro na Impressora: ${success?.message || 'Verifique a impressora.'}`, 'error');
                }
            }
        } catch (error) {
            console.error("Print Error:", error);
            if (order.id) await liberarImpressao(order.id, 'principal');
        } finally {
            // Remove from printing queue after a delay to allow DB sync
            setTimeout(() => {
                if (order.id) currentlyPrintingIds.current.delete(order.id);
            }, 2000);
        }
    }, [printOrder, markOrderItemsAsPrinted]);

    // CRÍTICO (achado 02/10/2026, relato do Ikarus: "deletei a comanda toda,
    // abri uma nova no mesmo número, o F8 já mostrava pagamento de outro
    // cliente"): table_payments vive preso ao table_number (slot 1-20), não
    // ao pedido em si -- se o slot fica livre depois de cancelar/excluir e
    // ninguém limpa, o próximo cliente que usar o mesmo número de comanda
    // herda os pagamentos fracionados de quem usou antes. Chama isso depois
    // de cancelar/excluir um pedido de mesa: se não sobrar NENHUM pedido
    // aberto pra aquele número, zera o rastro de pagamentos dele.
    const limparPagamentosSeMesaFicouVazia = async (tableNumber: any) => {
        if (!currentStore || !tableNumber) return;
        try {
            const restantes = await fetchAllOpenOrdersForTable(currentStore.id, Number(tableNumber));
            if (restantes.length === 0) {
                await clearTablePayments(currentStore.id, Number(tableNumber));
            }
        } catch (_) {
            // Não bloqueia o fluxo principal por causa de uma limpeza auxiliar.
        }
    };

    const handleStatusChange = async (orderId: string, newStatus: Order['status']) => {
        if (newStatus === 'Cancelado') {
            const confirmed = window.confirm("⚠️ ATENÇÃO: Você está prestes a CANCELAR este pedido.\n\nEsta ação notificará o cliente e interromperá o fluxo de produção. Deseja continuar?");
            if (!confirmed) return;
        }

        try {
            const pedido = ordersRef.current.find(o => o.id === orderId);
            await updateOrderStatus(orderId, newStatus);
            if (newStatus === 'Cancelado' && pedido?.table_number) {
                await limparPagamentosSeMesaFicouVazia(pedido.table_number);
            }
            await recarregarSoPedidos();
        } catch (error) {
            console.error("Error updating status:", error);
            alert("Erro ao atualizar status");
        }
    };

    // Loja de comissão: pedidos numa lista pensada para o celular (sem PC, sem impressora).
    const usarPedidosCelular = tipoDaLoja(currentStore) === 'comissao';

    /** Cancelamento com motivo obrigatório (tela do celular). O cliente é avisado como no cancelamento normal. */
    const handleCancelarComMotivo = async (pedido: Order, motivo: string) => {
        try {
            await updateOrderStatus(pedido.id!, 'Cancelado');
            await registrarMotivoCancelamento(pedido.id!, motivo);
            await recarregarSoPedidos();
        } catch (error) {
            console.error("Error cancelling order:", error);
            alert("Erro ao cancelar o pedido");
        }
    };

    const handleDeleteOrder = async (orderId: string) => {
        const confirmed = window.confirm("🛑 AVISO PROFISSIONAL: A exclusão de um pedido é IRREVERSÍVEL e removerá todos os registros financeiros associados.\n\nTem certeza que deseja EXCLUIR permanentemente este pedido?");
        if (!confirmed) return;
        try {
            const pedido = ordersRef.current.find(o => o.id === orderId);
            await deleteOrder(orderId);
            if (pedido?.table_number) {
                await limparPagamentosSeMesaFicouVazia(pedido.table_number);
            }
            await recarregarSoPedidos();
        } catch (error) {
            console.error("Error deleting order:", error);
            alert("Erro ao excluir pedido.");
        }
    };

    const handleConfirmCheckout = async (details: PaymentDetails) => {
        if (!checkoutOrder || !currentStore) return;

        try {
            // 1. Update Order
            const updates: Partial<Order> = {
                status: 'Entregue',
                paymentMethod: details.method,
                total: details.finalTotal,
                changeFor: details.method === 'Dinheiro' ? details.amountTendered.toString() : undefined,
                discount: details.discount,
                tax: details.tax
            };
            // BALCÃO V2 OFFLINE: fecha a comanda NO PC, sem nenhuma ida ao banco. Vira UMA venda
            // na fila, que sobe sozinha em segundo plano (sincronizadorBalcao). A tela fecha na hora.
            if (checkoutOrder.table_number && usandoComandaLocal()) {
                const r = await fecharComandaLocal(Number(checkoutOrder.table_number), Number(checkoutOrder.total) || 0, details);
                setIsCheckoutModalOpen(false);
                setCheckoutOrder(null);
                setComandaAberta(null);
                if (!r.ok) {
                    checkoutVeioDoBalcaoRef.current = false;
                    showNotify(`A conta não bateu (tela R$ ${r.totalTela.toFixed(2)} x comanda R$ ${r.totalLocal.toFixed(2)}). NADA foi cobrado nem fechado. Confira os itens e feche de novo.`, 'error');
                    return;
                }
                dispararEnvio();
                if (checkoutVeioDoBalcaoRef.current) {
                    checkoutVeioDoBalcaoRef.current = false;
                    setFecharComandaSignal(v => v + 1);
                }
                return;
            }
            if (checkoutOrder.table_number) {
                // CRÍTICO (achado pela auditoria de 01/10/2026, mesmo padrão
                // da reclamação original do Marlon "o caixa nunca bate"):
                // batchUpdateTableOrders aplica o MESMO update em TODOS os
                // sub-pedidos da mesa de uma vez -- por isso nunca podia
                // receber `total`, só status/paymentMethod. Resultado: um
                // desconto ou taxa aplicado aqui no Checkout (details.discount/
                // details.tax, já embutidos em details.finalTotal) NUNCA era
                // salvo em nenhum sub-pedido -- o campo `total` de cada um
                // continuava o valor cheio, sem desconto. O caixa (que soma
                // order.total) contava a mais do que o dinheiro que realmente
                // entrou na gaveta, TODA vez que havia desconto/taxa numa
                // mesa/comanda.
                // Corrigido: busca os sub-pedidos reais da mesa e rateia
                // details.finalTotal entre eles, proporcional ao total
                // original de cada um -- a SOMA bate exatamente com o valor
                // cobrado na tela, e cada sub-pedido individual continua
                // auditável no histórico.
                const subPedidos = await fetchAllOpenOrdersForTable(currentStore.id, Number(checkoutOrder.table_number));
                // TRAVA (15/10/2026, pedido #165: cobrado R$ 26,50, gravado so R$ 13,57): o total da tela
                // vem da lista LOCAL e o rateio, do BANCO. Se as duas somas divergem (segundo peso que
                // nao foi gravado, lista atrasada, "AVANCAR" de um sub-pedido so), NAO fecha -- antes o
                // total inteiro caia no unico sub-pedido que o banco tinha e a venda saia errada, em
                // silencio. Sem desconto/taxa cada sub-pedido mantem o proprio total (ver fechamentoMesa.ts).
                const plano = planejarFechamentoMesa(
                    subPedidos.map(s => ({ id: s.id!, total: Number(s.total) || 0 })),
                    Number(checkoutOrder.total) || 0,
                    { discount: details.discount, tax: details.tax, finalTotal: details.finalTotal },
                );
                if (!plano.ok) {
                    console.error(`[Checkout] BLOQUEADO: total da tela R$ ${plano.totalTela.toFixed(2)} != soma dos sub-pedidos no banco R$ ${plano.totalBanco.toFixed(2)} (mesa ${checkoutOrder.table_number})`);
                    setIsCheckoutModalOpen(false);
                    setCheckoutOrder(null);
                    checkoutVeioDoBalcaoRef.current = false;
                    await recarregarSoPedidos();
                    showNotify(`A conta não bateu (tela R$ ${plano.totalTela.toFixed(2)} x sistema R$ ${plano.totalBanco.toFixed(2)}). NADA foi cobrado nem fechado. Confira os itens da comanda e feche de novo.`, 'error');
                    return;
                }
                for (const parte of plano.partes) {
                    await updateOrder(parte.id, {
                        status: 'Entregue',
                        paymentMethod: details.method,
                        changeFor: details.method === 'Dinheiro' ? details.amountTendered.toString() : undefined,
                        total: parte.total,
                        discount: details.discount,
                        tax: details.tax,
                    });
                }
            } else {
                // Standard Single Order Update
                await updateOrder(checkoutOrder.id!, updates);
            }

            // 2. Create Cash Transaction - REMOVED (Sales are calculated from orders)
            // const session = await getOpenCashSession(currentStore.id);
            // if (session) {
            //     await createCashTransaction({
            //         session_id: session.id,
            //         store_id: currentStore.id,
            //         type: 'Venda',
            //         amount: details.finalTotal,
            //         justification: `Pedido #${checkoutOrder.dailyOrderNumber} - ${details.method}`
            //     });
            // } else {
            //     alert("Aviso: Nenhum caixa aberto. A venda foi registrada mas não entrou no fluxo de caixa.");
            // }

            // 3. Print Receipt (Skip for Tables as requested)
            const updatedOrder = { ...checkoutOrder, ...updates };
            if (!checkoutOrder.table_number) {
                await handlePrintOrder(updatedOrder, true);
            }

            // 4. Refresh (so pedidos: o cardapio nao muda ao fechar a conta)
            await recarregarSoPedidos();
            setIsCheckoutModalOpen(false);
            setCheckoutOrder(null);
            // Comanda fechou: some tambem o badge "Mesa N · F7 fecha a
            // conta" — a mesa esta livre, nao ha o que fechar mais.
            setComandaAberta(null);
            // F7 dentro do Balcão V2: avisa o CounterTab fechar a tela da
            // comanda sozinho -- ela já virou pedido pago, não há mais nada a
            // fazer ali (pedido do Ikarus, "não sair da mesma tela").
            if (checkoutVeioDoBalcaoRef.current) {
                checkoutVeioDoBalcaoRef.current = false;
                setFecharComandaSignal(v => v + 1);
            }

        } catch (error) {
            console.error("Checkout error:", error);
            alert("Erro ao processar checkout.");
        }
    };

    const handleAddItems = (order: Order) => {
        // Find if this is a table order and combine all its active sub-orders
        if (order.table_number) {
            const tableOrders = orders.filter(o => mesmaMesa(o.table_number, order.table_number) && o.status !== 'Entregue' && o.status !== 'Cancelado');
            if (tableOrders.length > 0) {
                const combinedItems = tableOrders.flatMap(o => o.items || []);
                const combinedTotal = tableOrders.reduce((sum, o) => sum + (o.total || 0), 0);
                const virtualOrder = {
                    ...tableOrders[0], // Use first order for base info
                    items: combinedItems,
                    total: combinedTotal
                };
                setSelectedOrder(virtualOrder);
                setIsEditOrderModalOpen(true);
                return;
            }
        }

        // Open Edit Modal to allow adding items (Avulso) to ANY order type
        setSelectedOrder(order);
        setIsEditOrderModalOpen(true);
    };





    // Addon Handlers
    const handleSaveAddon = async (addon: Partial<Addon>) => {
        if (!currentStore) return;
        try {
            if (addon.id) {
                await updateAddon(addon.id, addon);
            } else {
                await createAddon({ ...addon, store_id: currentStore.id } as any);
            }
            await loadData(true);
        } catch (error) {
            console.error("Error saving addon:", error);
            alert("Erro ao salvar adicional");
        }
    };

    const handleDeleteAddon = async (id: string | number) => {
        if (!confirm("Tem certeza? Isso removerá o adicional de todos os itens vinculados.")) return;
        try {
            await deleteAddon(id);
            await loadData(true);
        } catch (error) {
            console.error("Error deleting addon:", error);
            alert("Erro ao excluir adicional");
        }
    };



    // O que o Balcão enxerga como "pedidos abertos": com o V2 offline, as comandas 1-20 vêm do
    // disco do PC (o banco não tem nenhuma -- o interruptor só liga sem comanda aberta no banco).
    const pedidosParaBalcao = useMemo(() => {
        if (!usandoComandaLocal()) return orders;
        const doBancoSemComanda = orders.filter(o => !(o.table_number && Number(o.table_number) >= 1 && Number(o.table_number) <= 20));
        return [...doBancoSemComanda, ...pedidosAbertosLocais()];
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [orders, versaoArmazem, settings?.balcaoV2]);

    const handleCounterOrderComplete = useCallback(async (order: any) => {
        // Balcão V2 OFFLINE: comanda (pedido com número de comanda) grava no disco do PC.
        // Nada vai ao banco enquanto a comanda está aberta; quem sobe é a venda, no fechamento.
        if (usandoComandaLocal() && order.table_number) {
            if (order.id && String(order.id).startsWith('L-')) await atualizarPedidoLocal(order.id, order);
            else await criarPedidoLocal(order);
            return;
        }
        console.log('Attempting to create/update order:', order);
        // Balcão V2 (decisão do Ikarus, 30/09): NUNCA redireciona pra aba
        // Pedidos, nem imprime sozinho -- o operador lança e continua no
        // Balcão. Sem isto, o redirect desmontava o CounterTab inteiro
        // (activeTab !== 'counter' some o componente da árvore) e zerava o
        // cache de rascunhos não-enviados: uma comanda "em standby" (item
        // lançado, ainda sem enviar) desaparecia da lista quando OUTRA
        // comanda era enviada em seguida. Achado em 30/09/2026, relato do
        // Ikarus: "lancei a Comanda 3, voltei e a Comanda 2 tinha sumido".
        const ehBalcaoV2 = !!settingsRef.current?.balcaoV2;
        // Auditoria 05/10/2026: antes qualquer erro aqui virava so um alert e a funcao RESOLVIA
        // normalmente -- o CounterTab achava que tinha salvo. Agora, se a GRAVACAO falhar o erro
        // sobe (o CounterTab mantem a comanda na tela e avisa); falha so no pos-processamento
        // (impressao, recarregar a lista) nao e falha de gravacao e nao pode fazer reenviar.
        let salvou = false;
        try {
            if (order.id) {
                await updateOrder(order.id, order);
                salvou = true;
                console.log('Order updated successfully');
            } else {
                const result = await createOrder(order);
                salvou = true;
                console.log('Order created successfully:', result);

                if (result && !ehBalcaoV2) {
                    // Unified flow: Always go to orders tab and try to print.
                    // User requested to remove auto-checkout for Counter/Takeaway.
                    setActiveTab('orders');

                    // Force-merge deliveryFee from input (order.deliveryFee)
                    // because createOrder might return strict DB columns (which might exclude delivery_fee if column is missing/cached)
                    // This ensures the receipt matches the typed value.
                    const orderToPrint = {
                        ...result,
                        deliveryFee: order.deliveryFee,
                        delivery_fee: order.deliveryFee
                    };

                    // Automatic print for ALL new orders created via Counter
                    // Updates (order.id exists) will be handled by handlePrintOrder's printed check
                    await handlePrintOrder(orderToPrint, true);
                }
            }
            if (order.table_number && !ehBalcaoV2) {
                setActiveTab('orders');
            }
            // CRÍTICO (achado 02/10/2026, relato do Ikarus: "lancei produto,
            // apertei F7, o pedido foi criado mas o checkout não abriu"):
            // antes, `loadData(true)` rodava SEM await -- esta função
            // (handleCounterOrderComplete, que é o onOrderComplete chamado
            // por handleFinalize) resolvia sua Promise ANTES de orders/
            // ordersRef serem atualizados. F7/F8 esperam o await de
            // enviarComandaAtivaRef.current() terminar pra então buscar o
            // pedido recém-criado em ordersRef -- sem o await aqui, essa
            // busca sempre rodava cedo demais e nunca achava nada.
            await recarregarSoPedidos();
        } catch (error) {
            console.error('Error creating/updating order:', error);
            if (!salvou) throw error;
        }
    }, [currentStore?.id, handlePrintOrder, recarregarSoPedidos]);


    // Retirada aparece na coluna ENTREGA, nao mais em Balcao/Retirada — pedido
    // do Icaro (17/09/2026). So exibicao: orderType/origin continuam gravados
    // como sempre foram — impressao (usa `origin`) e relatorios nao mudam.
    //
    // DESCOBERTA no teste: o botao "Retirar" do site (CustomerPageModern e
    // CustomerPageClassic) grava orderType='Balcao', NUNCA 'Retirada' — assim
    // desde antes desta mudanca, em producao ha meses. So o tipo interno
    // 'Retirada' (lancado manual no CounterTab, ou script de teste
    // --retirada) usa esse valor de verdade.
    //
    // Decisao do Icaro: NAO mudar o que e gravado (risco pro fluxo do site em
    // producao). Em vez disso, o filtro reconhece pela COMBINACAO que ja
    // existe: Balcao SEM mesa = ninguem esta numa mesa fisica = veio do site
    // pra retirar. Balcao COM mesa continua sendo mesa de verdade.
    const ehColunaEntrega = (o: Order) => {
        if (o.orderType === 'Entrega' || o.orderType === 'Retirada') return true;
        // Balcao sem mesa tem 2 origens com a MESMA assinatura de dado:
        //   - cliente clicou "Retirar" no site (origin WEB/APP/AI) -> Entrega
        //   - venda avulsa batida no caixa fisico (origin 'BALCÃO')-> continua Balcao
        // `origin` e o unico campo que distingue os dois. Ver claude-acai.md.
        if (o.orderType === 'Balcão' && !o.table_number) {
            const veioDoSite = o.origin === 'WEB' || o.origin === 'APP' || o.origin === 'AI';
            return veioDoSite;
        }
        return false;
    };

    const filteredOrders = useMemo(() => {
        return orders.filter(o => {
            if (activeTab === 'orders') return o.status !== 'Entregue' && o.status !== 'Cancelado';
            return true;
        });
    }, [orders, activeTab]);

    useEffect(() => {
        // If the store finished loading but we have no store, we must stop our internal loading spinner
        // Otherwise, it gets stuck in an infinite loop because currentStore is null but loading stays true.
        if (!storeLoading && !currentStore) {
             setLoading(false);
        }
    }, [storeLoading, currentStore]);

    // Auto-disable bot on launch (user request: "ele tem que ficar desligado e a lanchonete liga quando quer usar")
    useEffect(() => {
        if (settings?.isBotEnabled && (window as any).electron && !sessionStorage.getItem('bot_auto_disabled')) {
            sessionStorage.setItem('bot_auto_disabled', 'true');
            handleToggleBot(false);
        } else if (settings && !sessionStorage.getItem('bot_auto_disabled')) {
            // Even if it's already false, mark it as processed so it doesn't run again
            sessionStorage.setItem('bot_auto_disabled', 'true');
        }
    }, [settings]);

    if (storeLoading || loading) return <div className="flex justify-center items-center h-screen"><div className="animate-spin rounded-full h-12 w-12 border-b-2 border-red-600"></div></div>;
    if (!currentStore) return <div className="text-center mt-10 text-gray-800 dark:text-gray-200">Loja não encontrada ou acesso inválido.</div>;

    return (
        <div className="h-screen bg-gray-50 dark:bg-gray-900 flex overflow-hidden transition-colors duration-200 relative">
            <UpdateNotification />
            <AvisoVersaoNova ocupado={() => currentlyPrintingIds.current.size > 0} />
            {(Object.keys(naoImpressos).length > 0 || semSom || (vigia.situacao === 'bloqueado')) && (
                <div className="fixed top-2 left-1/2 -translate-x-1/2 z-[80] w-[min(92vw,560px)] space-y-2">
                    {Object.keys(naoImpressos).length > 0 && (
                        <div className="rounded-lg bg-red-600 text-white text-sm shadow-xl px-4 py-2">
                            <p className="font-black">NÃO IMPRIMIU</p>
                            {Object.values(naoImpressos).slice(-3).map((m, i) => <p key={i} className="break-words">{m}</p>)}
                            <div className="flex gap-3 mt-1 font-bold underline">
                                <button type="button" onClick={() => setActiveTab('settings')}>Ver impressora</button>
                                <button type="button" onClick={() => setNaoImpressos({})}>Fechar aviso</button>
                            </div>
                        </div>
                    )}
                    {vigia.situacao === 'bloqueado' && (
                        <button type="button" onClick={() => setActiveTab('settings')} className="w-full rounded-lg bg-yellow-400 text-gray-900 text-sm font-bold shadow-xl px-4 py-2">
                            O Chrome está bloqueando a impressora. Toque para resolver.
                        </button>
                    )}
                    {semSom && (
                        <button type="button" className="w-full rounded-lg bg-gray-900 text-white text-sm font-bold shadow-xl px-4 py-2">
                            Toque na tela para ativar o som dos pedidos
                        </button>
                    )}
                </div>
            )}
            {/* Mobile Sidebar Overlay */}
            {isSidebarOpen && (
                <div 
                    className="fixed inset-0 bg-black/50 z-20 md:hidden"
                    onClick={() => setIsSidebarOpen(false)}
                />
            )}

            {/* Sidebar -- largura ARRASTÁVEL em desktop (pedido do Ikarus
                02/10/2026: "deixamos livre pra ajustes, arrastar a coluna
                também pode ser uma boa"). style inline só pega efeito em
                telas >= md (ver o `md:!w-[...]` abaixo não é usado --
                simplesmente o style sempre aplica, e no mobile o aside já
                fica fixed fora da tela quando fechado, então a largura não
                importa visualmente ali). */}
            <aside
                className={`fixed md:relative inset-y-0 left-0 z-50 bg-white dark:bg-gray-800 border-r border-gray-200 dark:border-gray-700 transform transition-transform duration-300 ${activeTab === 'kitchen' ? 'hidden' : 'flex'} md:translate-x-0 ${isSidebarOpen ? 'translate-x-0' : '-translate-x-full'} w-64 flex-col`}
                style={{ width: `${sidebarWidth}px` }}
            >
                <div
                    onMouseDown={() => {
                        arrastandoSidebarRef.current = true;
                        document.body.style.cursor = 'col-resize';
                        document.body.style.userSelect = 'none';
                    }}
                    title="Arrastar para redimensionar o menu"
                    className="hidden md:block absolute top-0 right-0 h-full w-1.5 cursor-col-resize hover:bg-red-400/40 active:bg-red-500/60 transition-colors z-10"
                />
                <div className="p-4 border-b border-gray-200 dark:border-gray-700 flex items-center justify-between">
                    <h1 className="text-base font-black text-gray-900 dark:text-white leading-tight underline decoration-red-600 decoration-4">ADMIN</h1>
                    <button onClick={() => setIsSidebarOpen(false)} className="text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 md:hidden">
                        <LucideX size={24} />
                    </button>
                </div>
                
                {/* BOT TOGGLE - SIDECAR */}
                <div className="px-6 mt-4">
                    <div className="flex items-center justify-between p-2 bg-gray-50 dark:bg-gray-700/50 rounded-lg border border-gray-200 dark:border-gray-600">
                        <div className="flex flex-col">
                            <span className="text-[10px] uppercase font-black text-gray-400 dark:text-gray-500 leading-none">Status</span>
                            <span className={`text-xs font-bold leading-none mt-1 ${settings?.isBotEnabled ? 'text-green-600' : 'text-red-500'}`}>
                                {settings?.isBotEnabled ? 'ROBÔ LIGADO' : 'ROBÔ DESLIGADO'}
                            </span>
                        </div>
                        <label className="relative inline-flex items-center cursor-pointer scale-90 origin-right">
                            <input
                                type="checkbox"
                                checked={settings?.isBotEnabled ?? true}
                                onChange={() => handleToggleBot()}
                                className="sr-only peer"
                            />
                            <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none rounded-full peer dark:bg-gray-600 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all dark:border-gray-600 peer-checked:bg-green-500"></div>
                        </label>
                    </div>
                </div>

                <nav className="p-4 space-y-2 flex-1 overflow-y-auto scrollbar-thin scrollbar-thumb-gray-200 dark:scrollbar-thumb-gray-700" onClick={() => setIsSidebarOpen(false)}>
                    {/* ... Navigation Buttons ... */}
                    {abaLiberada(currentStore, 'counter') && (
                        <button onClick={() => setActiveTab('counter')} className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg transition-colors ${activeTab === 'counter' ? 'bg-red-50 text-red-600 dark:bg-red-900/20 dark:text-red-400' : 'text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-700'}`}>
                        <Monitor size={20} /> Balcao
                    </button>
                    )}
                    {abaLiberada(currentStore, 'orders') && (
                        <button onClick={() => setActiveTab('orders')} className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg transition-colors ${activeTab === 'orders' ? 'bg-red-50 text-red-600 dark:bg-red-900/20 dark:text-red-400' : 'text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-700'}`}>
                        <ShoppingBag size={20} /> Pedidos
                    </button>
                    )}
                    {abaLiberada(currentStore, 'reviews') && (
                        <button onClick={() => setActiveTab('reviews')} className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg transition-colors ${activeTab === 'reviews' ? 'bg-red-50 text-red-600 dark:bg-red-900/20 dark:text-red-400' : 'text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-700'}`}>
                        <MessageSquare size={20} /> Avaliações
                    </button>
                    )}
                    {abaLiberada(currentStore, 'whatsapp-bot') && (
                        <button onClick={() => setActiveTab('whatsapp-bot')} className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg transition-colors ${activeTab === 'whatsapp-bot' ? 'bg-orange-50 text-orange-600 dark:bg-orange-900/20 dark:text-orange-400' : 'text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-700'}`}>
                        <MessageSquare size={20} /> WhatsApp AI
                    </button>
                    )}
                    {abaLiberada(currentStore, 'menu') && (
                        <button onClick={() => setActiveTab('menu')} className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg transition-colors ${activeTab === 'menu' ? 'bg-red-50 text-red-600 dark:bg-red-900/20 dark:text-red-400' : 'text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-700'}`}>
                        <UtensilsCrossed size={20} /> Cardápio
                    </button>
                    )}


                    {abaLiberada(currentStore, 'promotions') && (
                        <button onClick={() => setActiveTab('promotions')} className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg transition-colors ${activeTab === 'promotions' ? 'bg-red-50 text-red-600 dark:bg-red-900/20 dark:text-red-400' : 'text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-700'}`}>
                        <Percent size={20} /> Promoções
                    </button>
                    )}
                    {abaLiberada(currentStore, 'cash') && (
                        <button onClick={() => setActiveTab('cash')} className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg transition-colors ${activeTab === 'cash' ? 'bg-red-50 text-red-600 dark:bg-red-900/20 dark:text-red-400' : 'text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-700'}`}>
                        <DollarSign size={20} /> Caixa
                    </button>
                    )}
                    {abaLiberada(currentStore, 'history') && (
                        <button onClick={() => setActiveTab('history')} className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg transition-colors ${activeTab === 'history' ? 'bg-red-50 text-red-600 dark:bg-red-900/20 dark:text-red-400' : 'text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-700'}`}>
                        <History size={20} /> Histórico
                    </button>
                    )}
                    {abaLiberada(currentStore, 'couriers') && (
                        <button onClick={() => setActiveTab('couriers')} className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg transition-colors ${activeTab === 'couriers' ? 'bg-red-50 text-red-600 dark:bg-red-900/20 dark:text-red-400' : 'text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-700'}`}>
                        <Bike size={20} /> Motoboys
                    </button>
                    )}
                    {abaLiberada(currentStore, 'kitchen') && (
                        <button onClick={() => setActiveTab('kitchen')} className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg transition-colors ${activeTab === 'kitchen' ? 'bg-red-50 text-red-600 dark:bg-red-900/20 dark:text-red-400' : 'text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-700'}`}>
                        <UtensilsCrossed size={20} /> Cozinha
                    </button>
                    )}
                    {abaLiberada(currentStore, 'settings') && (
                        <button onClick={() => setActiveTab('settings')} className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg transition-colors ${activeTab === 'settings' ? 'bg-red-50 text-red-600 dark:bg-red-900/20 dark:text-red-400' : 'text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-700'}`}>
                        <Settings size={20} /> Configurações
                    </button>
                    )}
                    {abaLiberada(currentStore, 'raffle') && (
                        <button onClick={() => setActiveTab('raffle')} className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg transition-colors ${activeTab === 'raffle' ? 'bg-red-50 text-red-600 dark:bg-red-900/20 dark:text-red-400' : 'text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-700'}`}>
                        <Gift size={20} /> Sorteio
                    </button>
                    )}
                    {abaLiberada(currentStore, 'ads') && (
                        <button onClick={() => setActiveTab('ads')} className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg transition-colors ${activeTab === 'ads' ? 'bg-red-50 text-red-600 dark:bg-red-900/20 dark:text-red-400' : 'text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-700'}`}>
                        <ImageIcon size={20} /> Propagandas
                    </button>
                    )}
                    {abaLiberada(currentStore, 'delivery-zones') && (
                        <button onClick={() => setActiveTab('delivery-zones')} className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg transition-colors ${activeTab === 'delivery-zones' ? 'bg-red-50 text-red-600 dark:bg-red-900/20 dark:text-red-400' : 'text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-700'}`}>
                        <MapPin size={20} /> Taxas de Entrega
                    </button>
                    )}
                    {abaLiberada(currentStore, 'fidelidade') && (
                        <button onClick={() => setActiveTab('fidelidade')} className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg transition-colors ${activeTab === 'fidelidade' ? 'bg-red-50 text-red-600 dark:bg-red-900/20 dark:text-red-400' : 'text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-700'}`}>
                        <Gift size={20} /> Fidelidade
                    </button>
                    )}
                    {abaLiberada(currentStore, 'fiscal') && (
                        <button onClick={() => setActiveTab('fiscal')} className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg transition-colors ${activeTab === 'fiscal' ? 'bg-red-50 text-red-600 dark:bg-red-900/20 dark:text-red-400' : 'text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-700'}`}>
                        <FileTextIcon size={20} /> Nota Fiscal
                    </button>
                    )}
                    {abaLiberada(currentStore, 'comandos') && (
                        <button onClick={() => setActiveTab('comandos')} className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg transition-colors ${activeTab === 'comandos' ? 'bg-red-50 text-red-600 dark:bg-red-900/20 dark:text-red-400' : 'text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-700'}`}>
                        <Keyboard size={20} /> Comandos <span className="ml-auto text-[10px] font-mono opacity-50">F6</span>
                    </button>
                    )}
                    {currentStore.modelo === 'comissao' && (
                        <button onClick={() => navigate('/impulsionar')} className="w-full flex items-center gap-3 px-4 py-3 rounded-lg transition-colors text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-700">
                            <Megaphone size={20} /> Impulsionar loja
                        </button>
                    )}
                    {currentStore.modelo === 'comissao' && (
                        <button onClick={() => navigate('/carteira')} className="w-full flex items-center gap-3 px-4 py-3 rounded-lg transition-colors text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-700">
                            <Wallet size={20} /> Carteira
                        </button>
                    )}
                    {temRecurso(currentStore, 'motoboys') && (
                        <button onClick={() => navigate(`/${currentStore.slug}/entregador`)} className="w-full flex items-center gap-3 px-4 py-3 rounded-lg transition-colors text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-700">
                        <Bike size={20} /> Área do Entregador
                    </button>
                    )}
                </nav>
                {/* Bottom Utility Bar - Gear Popover */}
                <div className="w-full p-3 border-t border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 shrink-0 relative">
                    {/* Gear Popover Menu - opens upward */}
                    {showUtilityMenu && (
                        <div className="absolute bottom-full left-0 right-0 mb-1 mx-3 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl shadow-2xl overflow-hidden z-50 animate-fade-in">
                            <button
                                onClick={() => {
                                    setShowUtilityMenu(false);
                                    if (window.confirm("Disparar GOLEADA do Brasil na TV?")) {
                                        if (tvChannelRef.current) {
                                            tvChannelRef.current.send({ type: 'broadcast', event: 'brazil_goal' });
                                            alert("Goleada disparada! Sorteio iniciado na TV.");
                                        } else { alert("Falha: Canal da TV não conectado."); }
                                    }
                                }}
                                className="w-full flex items-center gap-3 px-4 py-3 text-green-600 dark:text-green-400 font-bold hover:bg-green-50 dark:hover:bg-green-900/20 transition-colors text-sm border-b border-gray-100 dark:border-gray-700"
                            >
                                ⚽ GOL DA TV
                            </button>
                            <button
                                onClick={() => {
                                    setShowUtilityMenu(false);
                                    if (window.confirm("Forçar a TV a recarregar remotamente?")) {
                                        if (tvChannelRef.current) {
                                            tvChannelRef.current.send({ type: 'broadcast', event: 'reload_tv' });
                                            alert("Comando enviado para a TV.");
                                        } else { alert("Falha: Canal da TV não conectado."); }
                                    }
                                }}
                                className="w-full flex items-center gap-3 px-4 py-3 text-blue-600 dark:text-blue-400 font-bold hover:bg-blue-50 dark:hover:bg-blue-900/20 transition-colors text-sm border-b border-gray-100 dark:border-gray-700"
                            >
                                🔄 RECARREGAR TV
                            </button>
                            {!(window as any).electron && (
                                <button
                                    onClick={() => {
                                        setShowUtilityMenu(false);
                                        supabase.channel('tv_overlay_events').send({ type: 'broadcast', event: 'test_ad_trigger' });
                                    }}
                                    className="w-full flex items-center gap-3 px-4 py-3 text-purple-600 dark:text-purple-400 font-bold hover:bg-purple-50 dark:hover:bg-purple-900/20 transition-colors text-sm border-b border-gray-100 dark:border-gray-700"
                                >
                                    📢 TESTAR PROPAGANDA
                                </button>
                            )}
                            <button
                                onClick={() => { setShowUtilityMenu(false); setDarkMode(!darkMode); }}
                                className="w-full flex items-center gap-3 px-4 py-3 text-gray-600 dark:text-gray-400 font-semibold hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors text-sm border-b border-gray-100 dark:border-gray-700"
                            >
                                {darkMode ? <Sun size={16} /> : <Moon size={16} />}
                                {darkMode ? 'Modo Claro' : 'Modo Escuro'}
                            </button>
                            <button
                                onClick={() => { setShowUtilityMenu(false); navigate(`/${currentStore.slug}`); }}
                                className="w-full flex items-center gap-3 px-4 py-3 text-gray-600 dark:text-gray-400 font-semibold hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors text-sm border-b border-gray-100 dark:border-gray-700"
                            >
                                <ExternalLink size={16} /> Ver Loja
                            </button>
                            <button
                                onClick={() => { setShowUtilityMenu(false); handleLogout(); }}
                                className="w-full flex items-center gap-3 px-4 py-3 text-red-500 font-bold hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors text-sm"
                            >
                                <LogOut size={16} /> Sair
                            </button>
                        </div>
                    )}
                    {/* Gear icon trigger row */}
                    <div className="flex items-center justify-between">
                        <span className="text-xs text-gray-400 dark:text-gray-500 font-medium">{currentStore.name}</span>
                        <button
                            onClick={() => setShowUtilityMenu(prev => !prev)}
                            className={`p-2 rounded-lg transition-colors ${showUtilityMenu ? 'bg-red-100 text-red-600 dark:bg-red-900/30 dark:text-red-400' : 'text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700'}`}
                            title="Ferramentas e configurações rápidas"
                        >
                            <Settings size={20} />
                        </button>
                    </div>
                </div>
            </aside>

            {/* Main Content */}
            {/* min-h-0: sem isto o <main> assume a altura do conteudo (padrao do flex)
                e estica a pagina, fazendo o conteudo da aba seguinte ficar alcancavel
                por scroll. Ver claude-acai.md, Regra 7. */}
            <main className={`flex-1 min-h-0 transition-all duration-300 flex flex-col ${activeTab === 'orders' || activeTab === 'kitchen' || activeTab === 'counter' ? 'overflow-hidden' : 'overflow-y-auto'} ${activeTab === 'counter' || activeTab === 'kitchen' ? 'p-0' : 'p-4 md:p-6'}`}>
                {/* Mobile Header (Hidden in Kitchen Mode) */}
                {activeTab !== 'kitchen' && (
                    <div className="md:hidden flex items-center justify-between mb-4 bg-white dark:bg-gray-800 p-4 rounded-xl shadow-sm border border-gray-200 dark:border-gray-700">
                        <h1 className="font-bold text-gray-800 dark:text-white flex items-center gap-2">
                             <span className="text-red-600">●</span> {activeTab === 'orders' ? 'Pedidos' : activeTab === 'counter' ? 'Balcão' : 'Menu'}
                        </h1>
                        <button onClick={() => setIsSidebarOpen(true)} className="p-2 bg-gray-100 dark:bg-gray-700 rounded-lg text-gray-600 dark:text-gray-300">
                            <Menu size={24} />
                        </button>
                    </div>
                )}
                {activeTab === 'counter' && currentStore && (
                    <CounterTab
                        categories={categories}
                        menuItems={menuItems}
                        addons={addons}
                        settings={settings}
                        storeId={currentStore.id}
                        activeOrders={pedidosParaBalcao}
                        onOrderComplete={handleCounterOrderComplete}
                        promotions={promotions}
                        focusSearchSignal={focusSearchSignal}
                        onComandaAtivaChange={handleComandaAtivaBalcaoChange}
                        fecharComandaSignal={fecharComandaSignal}
                        modalExternoAberto={isCheckoutModalOpen || splitBillTable != null}
                        enviarComandaAtivaRef={enviarComandaAtivaRef}
                    />
                )}

                {activeTab === 'orders' && usarPedidosCelular && (
                    <PedidosCelular
                        pedidos={filteredOrders}
                        onAvancar={(o, novo) => handleStatusChange(o.id!, novo).then(carregarExtras)}
                        onCancelar={handleCancelarComMotivo}
                        extras={pedidosExtra}
                        onPronto={o => acaoDaEntrega('lojista_pronto', o)}
                        onEuEntrego={o => { if (window.confirm('Você mesmo vai entregar este pedido? O motoboy deixa de ser chamado e o Pede Aki te repassa o frete depois.')) void acaoDaEntrega('lojista_eu_entrego', o); }}
                    />
                )}

                {((activeTab === 'orders' && !usarPedidosCelular) || activeTab === 'kitchen') && (
                    <div className="flex flex-col lg:flex-row gap-6 flex-1 overflow-hidden pb-4 min-h-0 relative">
                        {activeTab === 'kitchen' && (
                            <button 
                                onClick={() => setActiveTab('orders')}
                                className="absolute top-4 right-4 z-50 bg-black/50 hover:bg-black text-white px-4 py-2 rounded-full font-bold backdrop-blur-sm transition-all shadow-lg hidden md:flex"
                                title="Sair do Modo Cozinha (Apenas Visualização PWA)"
                            >
                                Sair da Cozinha
                            </button>
                        )}
                        {/* Aviso: esta maquina esconde alguma coluna.
                            Sem isto o operador acha que o pedido sumiu. */}
                        {!(mostraEntrega && mostraSalao) && (
                            <div className="absolute top-2 left-1/2 -translate-x-1/2 z-40 px-3 py-1.5 rounded-full bg-amber-100 dark:bg-amber-900/40 border border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-200 text-[11px] font-bold shadow-sm pointer-events-none">
                                Este computador nao mostra {mostraEntrega ? 'Balcao/Retirada' : 'Entrega'}
                            </div>
                        )}

                        {/* Delivery Column */}
                        {mostraEntrega && (
                        <div className="flex-1 flex flex-col bg-gray-100 dark:bg-gray-800/50 rounded-xl border border-gray-200 dark:border-gray-700 overflow-hidden">
                            <div className="p-4 bg-blue-600 text-white font-bold text-lg flex justify-between items-center">
                                <span>Entrega</span>
                                <span className="bg-white text-blue-600 px-2 py-1 rounded-full text-sm">
                                    {filteredOrders.filter(ehColunaEntrega).length}
                                </span>
                            </div>
                            <div className="p-4 overflow-y-auto flex-1 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-2 xl:grid-cols-2 2xl:grid-cols-3 gap-4 content-start scrollbar-thin scrollbar-thumb-gray-300 dark:scrollbar-thumb-gray-600">
                                {filteredOrders.filter(ehColunaEntrega).map(order => (
                                    <OrderCard
                                        key={order.id}
                                        order={order}
                                        onPrint={(o) => handlePrintOrder(o, true)}
                                        onCancel={(o) => handleStatusChange(o.id!, 'Cancelado')}
                                        onDelete={(o) => handleDeleteOrder(o.id!)}
                                        onAdvanceStatus={(o) => {
                                            const next = o.status === 'Novo' ? 'Em Produção' : o.status === 'Em Produção' ? 'A Caminho' : o.status === 'A Caminho' ? 'No Portão' : 'Entregue';
                                            handleStatusChange(o.id!, next);
                                        }}
                                        onUpdateStatus={(o, s) => handleStatusChange(o.id!, s)}
                                        onEdit={handleAddItems}
                                    />
                                ))}
                                {filteredOrders.filter(ehColunaEntrega).length === 0 && (
                                    <div className="text-center text-gray-500 dark:text-gray-400 mt-10">Sem pedidos de entrega.</div>
                                )}
                            </div>
                        </div>
                        )}

                        {/* Counter/Pickup Column */}
                        {mostraSalao && (
                        <div className="flex-1 flex flex-col bg-gray-100 dark:bg-gray-800/50 rounded-xl border border-gray-200 dark:border-gray-700 overflow-hidden">
                            <div className="p-4 bg-orange-600 text-white font-bold text-lg flex justify-between items-center">
                                <span>Balcão</span>
                                <span className="bg-white text-orange-600 px-2 py-1 rounded-full text-sm">
                                    {filteredOrders.filter(o => !ehColunaEntrega(o)).length}
                                </span>
                            </div>
                            <div className="p-4 overflow-y-auto flex-1 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-2 xl:grid-cols-2 2xl:grid-cols-3 gap-4 content-start scrollbar-thin scrollbar-thumb-gray-300 dark:scrollbar-thumb-gray-600">
                                {/* 1. Render Grouped Tables */}
                                {Object.entries(
                                    filteredOrders
                                        .filter(o => !ehColunaEntrega(o) && o.table_number)
                                        .reduce((acc, order) => {
                                            const tableNum = Number(order.table_number);
                                            if (!acc[tableNum]) acc[tableNum] = [];
                                            acc[tableNum].push(order);
                                            return acc;
                                        }, {} as Record<number, Order[]>)
                                ).map(([tableNum, tableOrders]) => (
                                    <TableGroupCard
                                        key={`table-${tableNum}`}
                                        tableNumber={parseInt(tableNum)}
                                        rotulo={settings?.balcaoV2 ? 'COMANDA' : 'MESA'}
                                        orders={tableOrders as Order[]}
                                        onPrint={(o: Order) => handlePrintOrder(o, true)}
                                        onCancel={(o: Order) => handleStatusChange(o.id!, 'Cancelado')}
                                        onAdvanceStatus={(o: Order) => {
                                            const next = o.status === 'Novo' ? 'Em Produção' : o.status === 'Em Produção' ? 'Conta Solicitada' : 'Entregue';
                                            if (next === 'Entregue') {
                                                setCheckoutOrder(o);
                                                setIsCheckoutModalOpen(true);
                                            } else {
                                                handleStatusChange(o.id!, next);
                                            }
                                        }}
                                        onEdit={handleAddItems}
                                    />
                                ))}

                                {/* 2. Render Individual (Non-Table) Counter/Pickup Orders */}
                                {filteredOrders.filter(o => !ehColunaEntrega(o) && !o.table_number).map(order => (
                                    <OrderCard
                                        key={order.id}
                                        order={order}
                                        onPrint={(o: Order) => handlePrintOrder(o, true)}
                                        onCancel={(o: Order) => handleStatusChange(o.id!, 'Cancelado')}
                                        onAdvanceStatus={(o: Order) => {
                                            const next = (o.status === 'Novo' ? 'Em Produção' : o.status === 'Em Produção' ? 'Conta Solicitada' : 'Entregue');

                                            if (next === 'Entregue') {
                                                setCheckoutOrder(o);
                                                setIsCheckoutModalOpen(true);
                                            } else {
                                                handleStatusChange(o.id!, next);
                                            }
                                        }}
                                        onUpdateStatus={(o: Order, s: OrderStatus) => handleStatusChange(o.id!, s)}
                                        onEdit={handleAddItems}
                                    />
                                ))}
                            </div>

                        </div>
                        )}
                    </div>
                )}

                {
                    activeTab === 'menu' && (
                        <div className="space-y-6">
                            <div className="flex justify-between items-center">
                                <div className="flex flex-col md:flex-row md:items-center gap-4 flex-1 mx-4">
                                    <h2 className="text-2xl font-bold text-gray-800 dark:text-white whitespace-nowrap">Gerenciar Cardápio</h2>
                                    {/* O cardapio recarrega sozinho de 10 em 10 min; este botao puxa as mudancas
                                        feitas em OUTRO computador na hora. */}
                                    <button
                                        type="button"
                                        disabled={atualizandoCardapio}
                                        onClick={async () => {
                                            setAtualizandoCardapio(true);
                                            try { await loadData(true); showNotify('Cardápio atualizado! ✅'); }
                                            finally { setAtualizandoCardapio(false); }
                                        }}
                                        title="Recarrega cardápio, adicionais, configurações e promoções agora"
                                        className="flex items-center gap-2 px-3 py-2 bg-white dark:bg-gray-700 hover:bg-gray-50 dark:hover:bg-gray-600 border border-gray-200 dark:border-gray-600 text-gray-700 dark:text-gray-200 rounded-lg text-sm font-bold whitespace-nowrap disabled:opacity-60 transition-all active:scale-95"
                                    >
                                        <RefreshCw size={16} className={atualizandoCardapio ? 'animate-spin' : ''} />
                                        {atualizandoCardapio ? 'Atualizando...' : 'Atualizar cardápio'}
                                    </button>
                                    <div className="relative flex-1 max-w-md">
                                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
                                        <input
                                            type="text"
                                            placeholder="Buscar no cardápio..."
                                            value={menuSearchTerm}
                                            onChange={(e) => setMenuSearchTerm(e.target.value)}
                                            className="w-full pl-10 pr-4 py-2 bg-gray-100 dark:bg-gray-700 border-none rounded-lg text-sm focus:ring-2 focus:ring-red-500 transition-all border border-transparent dark:border-gray-600"
                                        />
                                    </div>
                                </div>
                                <div className="flex gap-2 bg-gray-100 dark:bg-gray-700 p-1 rounded-lg">
                                    <button
                                        onClick={() => setMenuSubTab('items')}
                                        className={`px-4 py-2 rounded-md text-sm font-bold transition-all ${menuSubTab === 'items' ? 'bg-white dark:bg-gray-600 text-red-600 dark:text-red-400 shadow-sm' : 'text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200'}`}
                                    >
                                        Itens
                                    </button>
                                    <button
                                        onClick={() => setMenuSubTab('addons')}
                                        className={`px-4 py-2 rounded-md text-sm font-bold transition-all ${menuSubTab === 'addons' ? 'bg-white dark:bg-gray-600 text-red-600 dark:text-red-400 shadow-sm' : 'text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200'}`}
                                    >
                                        Adicionais
                                    </button>
                                </div>
                                <div className="flex gap-3">
                                    {menuSubTab === 'items' ? (
                                        <>
                                            <button onClick={() => { setEditingCategory(undefined); setIsCategoryModalOpen(true); }} className="px-4 py-2 bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-600 font-medium text-gray-700 dark:text-gray-200 transition-colors">
                                                Nova Categoria
                                            </button>
                                            <button onClick={() => { setEditingItem(undefined); setIsItemModalOpen(true); }} className="px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 font-medium flex items-center gap-2">
                                                <Plus size={20} /> Novo Item
                                            </button>
                                        </>
                                    ) : (
                                        <button onClick={() => { setEditingAddon(undefined); setIsAddonModalOpen(true); }} className="px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 font-medium flex items-center gap-2">
                                            <Plus size={20} /> Novo Adicional
                                        </button>
                                    )}
                                </div>
                            </div>

                             {menuSubTab === 'items' ? (
                                <div className="space-y-6">
                                    {filteredCategories.map((category: Category) => {
                                        const categoryItems = filteredMenuItems.filter((item: MenuItem) => item.categoryId === category.id);
                                        if (menuSearchTerm && categoryItems.length === 0 && !normalizeString(category.name).includes(normalizeString(menuSearchTerm))) return null;

                                        return (
                                            <div key={category.id} className="bg-white dark:bg-gray-800 rounded-lg shadow-sm border border-gray-200 dark:border-gray-700 overflow-hidden">
                                                <div className="p-4 bg-gray-50 dark:bg-gray-700/50 border-b border-gray-200 dark:border-gray-700 flex justify-between items-center">
                                                    <h3 className="font-bold text-lg text-gray-800 dark:text-gray-100">{category.name}</h3>
                                                    <div className="flex gap-2">
                                                        <button onClick={() => { setEditingCategory(category); setIsCategoryModalOpen(true); }} className="p-1 text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-900/20 rounded">
                                                            <Edit size={18} />
                                                        </button>
                                                        <button onClick={() => handleDeleteCategory(category.id)} className="p-1 text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20 rounded">
                                                            <Trash2 size={18} />
                                                        </button>
                                                    </div>
                                                </div>
                                                <div className="divide-y divide-gray-100 dark:divide-gray-700">
                                                    {categoryItems.map((item: MenuItem) => (
                                                        <div key={item.id} className={`hover:bg-gray-50 dark:hover:bg-gray-700/50 transition-colors border-b last:border-0 border-gray-100 dark:border-gray-800 ${!item.isAvailable ? 'opacity-60' : ''}`}>
                                                            <div className="p-4 flex items-center justify-between">
                                                                <div className="flex items-center gap-4">
                                                                    {item.image ? (
                                                                        <img src={item.image} alt={item.name} className="w-12 h-12 rounded-lg object-cover" />
                                                                    ) : (
                                                                        <div className="w-12 h-12 rounded-lg bg-gray-100 dark:bg-gray-700 flex items-center justify-center text-gray-400">
                                                                            <ImageIcon size={20} />
                                                                        </div>
                                                                    )}
                                                                    <div>
                                                                        <h4 className={`font-bold text-gray-900 dark:text-white ${!item.isAvailable ? 'line-through' : ''}`}>{item.name}</h4>
                                                                        <p className="text-sm text-gray-500 dark:text-gray-400">{item.description}</p>
                                                                    </div>
                                                                </div>
                                                                <div className="flex items-center gap-6">
                                                                    <span className="font-bold text-gray-900 dark:text-gray-100">R$ {Number(item.price).toFixed(2)}</span>
                                                                    <div className="flex items-center gap-2">
                                                                        <button
                                                                            onClick={() => handleAvailabilityToggle(item)}
                                                                            className={`p-2 rounded-lg transition-colors ${item.isAvailable ? 'text-green-600 bg-green-50 dark:bg-green-900/20 hover:bg-green-100' : 'text-gray-400 bg-gray-100 dark:bg-gray-700 hover:bg-gray-200'}`}
                                                                            title={item.isAvailable ? "Disponível" : "Indisponível"}
                                                                        >
                                                                            {item.isAvailable ? <Eye size={20} /> : <EyeOff size={20} />}
                                                                        </button>
                                                                        <button onClick={() => { setEditingItem(item); setIsItemModalOpen(true); }} className="p-2 text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-900/20 rounded-lg">
                                                                            <Edit size={20} />
                                                                        </button>
                                                                        <button onClick={() => handleDeleteItem(item.id)} className="p-2 text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-lg">
                                                                            <Trash2 size={20} />
                                                                        </button>
                                                                    </div>
                                                                </div>
                                                            </div>

                                                            {/* Linked Addons List (Flavors/Extras) */}
                                                            {item.selectedAddons && item.selectedAddons.length > 0 && (
                                                                <div className="px-4 pb-4 flex flex-wrap gap-2 ml-16">
                                                                    {item.selectedAddons.map((addon: Addon) => (
                                                                        <div
                                                                            key={addon.id}
                                                                            className={`flex items-center gap-2 px-3 py-1 rounded-full text-xs font-medium border ${addon.isAvailable
                                                                                ? 'bg-green-50 text-green-700 border-green-200 dark:bg-green-900/20 dark:text-green-300 dark:border-green-800'
                                                                                : 'bg-red-50 text-red-700 border-red-200 dark:bg-red-900/20 dark:text-red-300 dark:border-red-800'
                                                                                }`}
                                                                        >
                                                                            <span>{addon.name}</span>
                                                                            <button
                                                                                onClick={(e) => {
                                                                                    e.stopPropagation();
                                                                                    handleToggleAddonGlobal(addon);
                                                                                }}
                                                                                className={`p-0.5 rounded-full hover:bg-black/10 dark:hover:bg-white/10 transition-colors ${addon.isAvailable ? 'text-green-600 dark:text-green-400' : 'text-red-600 dark:text-red-400'}`}
                                                                                title={addon.isAvailable ? "Desativar Sabor (Global)" : "Ativar Sabor (Global)"}
                                                                            >
                                                                                {addon.isAvailable ? <Eye size={12} /> : <EyeOff size={12} />}
                                                                            </button>
                                                                        </div>
                                                                    ))}
                                                                </div>
                                                            )}
                                                        </div>
                                                    ))}
                                                    {categoryItems.length === 0 && (
                                                        <div className="p-4 text-center text-gray-400 text-sm italic">
                                                            Nenhum item nesta categoria match com a busca.
                                                        </div>
                                                    )}
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            ) : (
                                <div className="bg-white dark:bg-gray-800 rounded-lg shadow-sm border border-gray-200 dark:border-gray-700 overflow-hidden">
                                    <div className="p-3 flex flex-wrap gap-2 border-b border-gray-100 dark:border-gray-700">
                                        {([['todos', 'Todos'], ['sabor', 'Sabores'], ['opcional', 'Opcionais (grátis)'], ['adicional', 'Adicionais (pagos)'], ['sem', 'Sem tipo']] as const).map(([v, rotulo]) => (
                                            <button key={v} onClick={() => setFiltroTipoAddon(v)}
                                                className={`px-3 py-1.5 rounded-full text-sm font-bold border ${filtroTipoAddon === v ? 'bg-red-600 text-white border-red-600' : 'bg-white dark:bg-gray-700 text-gray-700 dark:text-gray-200 border-gray-300 dark:border-gray-600'}`}>
                                                {rotulo} ({v === 'todos' ? addons.length : addons.filter(a => v === 'sem' ? !a.tipoComplemento : a.tipoComplemento === v).length})
                                            </button>
                                        ))}
                                    </div>
                                    {filteredAddons.length === 0 ? (
                                        <div className="p-8 text-center text-gray-500 dark:text-gray-400">
                                            {menuSearchTerm ? 'Nenhum adicional encontrado para esta busca.' : 'Nenhum adicional cadastrado.'}
                                        </div>
                                    ) : (
                                        <div className="divide-y divide-gray-100 dark:divide-gray-700">
                                    {filteredAddons.map((addon: Addon) => (
                                                <div key={addon.id} className="p-4 flex items-center justify-between hover:bg-gray-50 dark:hover:bg-gray-700/50">
                                                    <div>
                                                        <h4 className="font-bold text-gray-900 dark:text-white">
                                                            {addon.name}
                                                            {addon.tipoComplemento && (
                                                                <span className={`ml-2 px-2 py-0.5 rounded text-[10px] font-black uppercase align-middle ${addon.tipoComplemento === 'sabor' ? 'bg-purple-100 text-purple-800 dark:bg-purple-900/40 dark:text-purple-300' : addon.tipoComplemento === 'opcional' ? 'bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-300' : 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300'}`}>
                                                                    {addon.tipoComplemento}
                                                                </span>
                                                            )}
                                                        </h4>
                                                        <p className="text-sm text-gray-500 dark:text-gray-400">
                                                            {addon.categoryId ? `Vinculado a: ${categories.find(c => c.id === addon.categoryId)?.name || 'Categoria Desconhecida'}` : 'Disponível para todas as categorias'}
                                                        </p>
                                                    </div>
                                                    <div className="flex items-center gap-4">
                                                        <span className="font-bold text-gray-900 dark:text-gray-200">
                                                            {addon.price === 0 ? 'Grátis' : `+ R$ ${Number(addon.price).toFixed(2)}`}
                                                        </span>
                                                        <span className={`px-2 py-1 rounded text-xs font-bold ${addon.isAvailable ? 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400' : 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-400'}`}>
                                                            {addon.isAvailable ? 'Ativo' : 'Inativo'}
                                                        </span>
                                                        <div className="flex gap-2">
                                                            <button onClick={() => { setEditingAddon(addon); setIsAddonModalOpen(true); }} className="p-2 text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-900/20 rounded-lg">
                                                                <Edit size={18} />
                                                            </button>
                                                            <button onClick={() => handleDeleteAddon(addon.id)} className="p-2 text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-lg">
                                                                <Trash2 size={18} />
                                                            </button>
                                                        </div>
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>
                    )
                }



                {
                    activeTab === 'settings' && settings && (
                        <SettingsTab
                            settings={settings}
                            categories={categories}
                            menuItems={menuItems}
                            onSave={handleSaveSettings}
                            installPrompt={installPrompt}
                            onInstall={handleInstallClick}
                        />
                    )
                }

                {
                    activeTab === 'promotions' && (
                        <PromotionTab
                            promotions={promotions}
                            onCreate={handleCreatePromotion}
                            onUpdate={handleUpdatePromotion}
                            onDelete={handleDeletePromotion}
                        />
                    )
                }

                {
                    activeTab === 'cash' && currentStore && (
                        <CashFlowTab storeId={currentStore.id} />
                    )
                }

                {activeTab === 'raffle' && currentStore && settings && (
                    <RaffleTab
                        storeId={currentStore.id}
                        settings={settings}
                        onUpdate={() => loadData(true)}
                    />
                )}
                
                {activeTab === 'ads' && <AdsTab />}

                {activeTab === 'delivery-zones' && currentStore && (
                    <DeliveryZonesManager storeId={currentStore.id} />
                )}

                {/* Digitos da busca de comanda por teclado (F5 -> numero -> ENTER) */}
                {activeTab === 'orders' && mesaBuscada && (
                    <div className="fixed inset-0 z-[9998] flex items-center justify-center pointer-events-none">
                        <div className="bg-slate-900 border-4 border-blue-500 rounded-2xl px-10 py-6 shadow-2xl text-center">
                            <span className="block text-[10px] font-black uppercase tracking-widest text-blue-400">{settings?.balcaoV2 ? 'Abrir comanda' : 'Abrir mesa'}</span>
                            <span className="block text-6xl font-black text-white font-mono leading-none my-1">{mesaBuscada}</span>
                            <span className="block text-[11px] font-bold text-slate-400">ENTER abre · ESC cancela</span>
                        </div>
                    </div>
                )}

                {/* Comanda aberta pelo teclado: lembra que F7 fecha a conta */}
                {activeTab === 'orders' && comandaAberta && !mesaBuscada && (
                    <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[9997] pointer-events-none">
                        <div className="bg-blue-600 text-white rounded-xl px-5 py-2.5 shadow-xl flex items-center gap-3">
                            <span className="font-black text-sm">{settings?.balcaoV2 ? 'Comanda' : 'Mesa'} {comandaAberta.table_number}</span>
                            <span className="font-mono font-bold">R$ {Number(comandaAberta.total).toFixed(2)}</span>
                            <span className="text-[11px] bg-white/20 px-2 py-0.5 rounded font-bold">F7 fecha a conta</span>
                        </div>
                    </div>
                )}

                {activeTab === 'comandos' && (
                    <ComandosTab menuItems={menuItems} categories={categories} />
                )}

                {activeTab === 'fidelidade' && currentStore && (
                    <FidelidadeTab
                        storeId={currentStore.id}
                        settings={settings}
                        menuItems={menuItems}
                        onSettingsChanged={(novo) => setSettings(prev => prev ? { ...prev, ...novo } : prev)}
                    />
                )}

                {activeTab === 'fiscal' && currentStore && (
                    <FiscalTab storeId={currentStore.id} />
                )}

                {activeTab === 'reviews' && currentStore && (
                    <ReviewsTab storeId={currentStore.id} />
                )}
                {activeTab === 'history' && currentStore && (
                    <SalesHistory storeId={currentStore.id} onClose={() => setActiveTab('orders')} />
                )}
                {activeTab === 'couriers' && <CouriersTab />}
                {activeTab === 'whatsapp-bot' && (
                    <WhatsAppBotTab 
                        isBotEnabled={settings?.isBotEnabled ?? false} 
                        onToggleBot={() => handleToggleBot()}
                    />
                )}
            </main>

            {/* Modals */}
            <CategoryModalComponent
                isOpen={isCategoryModalOpen}
                onClose={() => setIsCategoryModalOpen(false)}
                onSave={handleSaveCategory}
                initialData={editingCategory}
            />
            <MenuItemModalComponent
                isOpen={isItemModalOpen}
                onClose={() => setIsItemModalOpen(false)}
                onSave={handleSaveItem}
                initialData={editingItem}
                categories={categories}
                storeId={currentStore?.id || ''}
                addons={addons}
                defaultCategoryId={lastSelectedCategoryId}
            />
            <AddonModalComponent
                isOpen={isAddonModalOpen}
                onClose={() => setIsAddonModalOpen(false)}
                onSave={handleSaveAddon}
                initialData={editingAddon}
                tipoPadrao={filtroTipoAddon === 'sabor' || filtroTipoAddon === 'opcional' || filtroTipoAddon === 'adicional' ? filtroTipoAddon : undefined}
                storeId={currentStore?.id || ''}
                categories={categories}
                tamanhos={Array.from(new Set(menuItems.flatMap(i => (i.variacoes || []).filter(g => g.modo === 'define').flatMap(g => g.opcoes.map(o => o.nome)))))}
            />
            {
                selectedOrder && (
                    <EditOrderModalComponent
                        isOpen={isEditOrderModalOpen}
                        onClose={() => setIsEditOrderModalOpen(false)}
                        onSave={async (savedOrder) => {
                            if (!selectedOrder || !savedOrder.id) return;

                            try {
                                // 1. Identify if it's a table order and if there are NEW items
                                const isTable = !!savedOrder.table_number;
                                
                                if (isTable) {
                                    // Fetch current active orders for this table to map items correctly
                                    const currentTableOrders = orders.filter(o => mesmaMesa(o.table_number, savedOrder.table_number) && o.status !== 'Entregue' && o.status !== 'Cancelado');
                                    
                                    const originalCartIdsArray = currentTableOrders.flatMap(o => (o.items || []).map(i => i.cartId));
                                    const originalCartIds = new Set(originalCartIdsArray);
                                    
                                    const newItems = (savedOrder.items || []).filter(i => !originalCartIds.has(i.cartId));
                                    const existingItems = (savedOrder.items || []).filter(i => originalCartIds.has(i.cartId));

                                    // A. Create NEW order for new items (triggers auto-print)
                                    if (newItems.length > 0) {
                                        // calcularValorCarrinho (não a conta manual antiga, que
                                        // esquecia o preço de combo) -- achado pela auditoria de
                                        // 01/10/2026, causa do caixa não bater com itens combo.
                                        const totalNewItems = calcularValorCarrinho(newItems, settings?.comboPrice);

                                        const newSubOrder: any = {
                                            ...savedOrder,
                                            id: undefined, // Let DB generate new ID
                                            dailyOrderNumber: savedOrder.dailyOrderNumber, // Use same base sequence
                                            items: newItems,
                                            total: totalNewItems, // New order only has new items total
                                            timestamp: new Date().toISOString(),
                                            printed: false,
                                            status: 'Novo'
                                        };
                                        delete newSubOrder.id;

                                        await createOrder(newSubOrder);
                                        showNotify("Novo pedido gerado para o acréscimo!", "success");
                                    }

                                    // B. Distribute existing items back to their original sub-orders
                                    for (const tableOrder of currentTableOrders) {
                                        const orderCartIds = new Set((tableOrder.items || []).map(i => i.cartId));
                                        const itemsForThisOrder = existingItems.filter(i => orderCartIds.has(i.cartId));
                                        
                                        const newTotal = calcularValorCarrinho(itemsForThisOrder, settings?.comboPrice) + (tableOrder.deliveryFee || 0);

                                        // CRÍTICO (achado pela auditoria de 01/10/2026, mesmo
                                        // bug do CounterTab.tsx): sem nenhum item meu, SEMPRE
                                        // deleta -- não deixar um sub-pedido vazio ativo no
                                        // banco, mesmo que `tableOrder.items` já chegasse
                                        // vazio/nulo. Antes isso caía no `else` e atualizava
                                        // um pedido com items:[] em vez de removê-lo, e ele
                                        // continuava contando no fechamento do dia.
                                        if (itemsForThisOrder.length === 0) {
                                            await deleteOrder(tableOrder.id!);
                                        } else {
                                            await handleUpdateOrder(tableOrder.id!, {
                                                ...tableOrder,
                                                items: itemsForThisOrder,
                                                total: newTotal
                                            });
                                        }
                                    }
                                } else {
                                    // Not a table, update normally
                                    await handleUpdateOrder(savedOrder.id, savedOrder);
                                }
                                
                                setIsEditOrderModalOpen(false);
                                await recarregarSoPedidos();
                            } catch (error) {
                                console.error("Error saving edit:", error);
                                alert("Erro ao salvar alterações");
                            }
                        }}
                        order={selectedOrder}
                        menuItems={menuItems}
                        categories={categories}
                    />
                )
            }
            {
                checkoutOrder && (
                    <CheckoutModal
                        isOpen={isCheckoutModalOpen}
                        onClose={() => {
                            // Limpar TAMBEM o pedido: so fechar deixava o
                            // checkoutOrder preenchido e o modal montado por
                            // tras (o bloco `checkoutOrder && (...)` acima).
                            setIsCheckoutModalOpen(false);
                            setCheckoutOrder(null);
                            setComandaAberta(null);
                            // Cancelou o checkout sem confirmar pagamento:
                            // a comanda continua aberta no Balcão, então NÃO
                            // dispara fecharComandaSignal -- só reseta a flag
                            // pra não vazar num próximo checkout de fora.
                            checkoutVeioDoBalcaoRef.current = false;
                        }}
                        onConfirm={handleConfirmCheckout}
                        order={checkoutOrder}
                        onOpenSplitBill={() => {
                            // F8 dentro do Checkout -- pedido do Ikarus
                            // 02/10/2026: fecha ESTE checkout (sem confirmar
                            // pagamento nenhum) e abre o SplitBillModal pra
                            // mesma mesa/comanda.
                            const tableNum = Number(checkoutOrder.table_number);
                            setIsCheckoutModalOpen(false);
                            setCheckoutOrder(null);
                            checkoutVeioDoBalcaoRef.current = false;
                            setSplitBillTable(tableNum);
                        }}
                    />
                )
            }
            {splitBillTable != null && (
                <SplitBillModal
                    isOpen={true}
                    onClose={() => setSplitBillTable(null)}
                    storeId={currentStore?.id || ''}
                    tableNumber={splitBillTable}
                    rotulo={settings?.balcaoV2 ? 'Comanda' : 'Mesa'}
                    itens={itensDoSplitBill}
                    onSettled={() => {
                        // Mesa quitada e fechada -- mesmo tratamento do F7:
                        // avisa o CounterTab fechar a tela da comanda, recarrega
                        // os pedidos (o sub-pedido já virou 'Entregue' no banco
                        // pela RPC settle_table).
                        setSplitBillTable(null);
                        // Offline: a venda acabou de entrar na fila -- tenta subir já.
                        if (usandoComandaLocal()) dispararEnvio(); else recarregarSoPedidos();
                        if (activeTabRef.current === 'counter') {
                            setFecharComandaSignal(v => v + 1);
                        }
                    }}
                />
            )}

            {/* Balcão V2 offline: só aparece quando há PROBLEMA (o envio normal é invisível). */}
            {offlineDisponivel() && erroDeDisco() && (
                <div className="fixed bottom-4 left-4 z-[70] max-w-md bg-red-600 text-white px-4 py-3 rounded-xl shadow-2xl font-bold text-sm" data-versao={versaoArmazem}>
                    ⚠️ O computador NÃO conseguiu gravar as comandas no disco ({erroDeDisco()}). Libere espaço no disco e chame o suporte.
                </div>
            )}
            {/* Aviso de conexão (pulsa, não bloqueia): amarelo = instável, vermelho = venda só neste computador */}
            {offlineDisponivel() && !erroDeDisco() && <AvisoConexaoBalcao />}

            <AvailabilityReminderModal
                isOpen={showAvailabilityReminder}
                onClose={() => setShowAvailabilityReminder(false)}
                unavailableCount={menuItems.filter(i => !i.isAvailable).length + addons.filter(a => !a.isAvailable).length}
                onGoToMenu={() => {
                    setActiveTab('menu');
                    setMenuSubTab('items');
                }}
            />
            
            {/* Banner persistente (não some sozinho) -- pedido do Ikarus
                02/10/2026: nome de impressora salvo não bate com nenhuma do
                Windows (reinstalação, driver mudou). Fica na tela até o
                operador ir reselecionar ou dispensar manualmente. */}
            {impressoraNaoEncontrada && (
                <div className="fixed top-0 left-0 right-0 z-[9999] bg-red-600 text-white px-4 py-3 flex items-center justify-center gap-3 shadow-lg text-sm font-bold flex-wrap">
                    <span>
                        ⚠️ Impressora "{impressoraNaoEncontrada.nomeConfigurado}" não encontrada neste computador
                        {!impressoraNaoEncontrada.isPrimary && ' -- os pedidos NÃO estão sendo impressos nela'}.
                    </span>
                    <button
                        onClick={() => { setActiveTab('settings'); setImpressoraNaoEncontrada(null); }}
                        className="bg-white text-red-700 px-3 py-1 rounded-lg font-black uppercase text-xs hover:bg-red-50"
                    >
                        Ir para Configurações
                    </button>
                    <button
                        onClick={() => setImpressoraNaoEncontrada(null)}
                        className="text-white/80 hover:text-white underline text-xs"
                    >
                        Dispensar
                    </button>
                </div>
            )}

            <Notification
                show={notification.show}
                message={notification.message}
                type={notification.type}
                onClose={() => setNotification(p => ({ ...p, show: false }))}
            />
            {showPrintSplash && (
                <PrintStatusSplash 
                    show={showPrintSplash} 
                    onClose={() => setShowPrintSplash(false)} 
                />
            )}
        </div>
    );
};

export default AdminPage;
