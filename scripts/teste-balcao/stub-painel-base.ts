// Banco de mentira do teste do painel.
const agora = () => new Date().toISOString();
export const novoPedido = (id: string, nome: string, extra: any = {}) => ({
    id, store_id: 'loja-1', dailyOrderNumber: 5, customerName: nome, phone: '', address: 'Rua A, 1', orderType: 'Entrega',
    paymentMethod: 'PIX', status: 'Novo', total: 20, deliveryFee: 3, timestamp: agora(), origin: 'WEB', printed: false,
    items: [{ name: 'Açaí 300', quantity: 1, price: 17, selectedAddons: [], printed: false }], ...extra,
});
export const pedidos: any[] = [
    novoPedido('ped-1', 'MARIA TESTE'),
    novoPedido('ped-velho', 'VELHO', { timestamp: new Date(Date.now() - 48 * 3600e3).toISOString() }),
];
export const marcados: string[] = [];
let aoInserir: ((p: any) => void) | null = null;
export const chegou = (id: string) => aoInserir?.({ new: pedidos.find(p => p.id === id) });

export const chamadas: { nome: string; args: any }[] = [];
export const comandosPendentes: any[] = [];
const canal: any = {
    on: (_t: string, f: any, cb: any) => { if (f?.event === 'INSERT' && f?.table === 'orders') aoInserir = cb; return canal; },
    subscribe: () => canal, send: async () => 'ok', unsubscribe: () => { },
};
const consulta = (): any => {
    const q: any = new Proxy(function () { }, {
        get: (_t, k) => k === 'then' ? (r: any) => r({ data: [], error: null, count: 0 }) : () => q,
    });
    return q;
};
export const supabase: any = {
    from: () => consulta(),
    rpc: (nome: string, args: any) => {
        chamadas.push({ nome, args });
        if (nome === 'vigia_sinal') { const c = comandosPendentes.splice(0); return Promise.resolve({ data: c, error: null }); }
        return consulta();
    }, channel: () => canal, removeChannel: () => { },
    auth: { getSession: async () => ({ data: { session: null } }), getUser: async () => ({ data: { user: null } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() { } } } }) },
    storage: { from: () => consulta() },
};
export const fetchActiveOrders = async () => pedidos.map(p => ({ ...p, printed: marcados.includes(p.id) }));
export const fetchMenuForAdmin = async () => ({ categories: [], menuItems: [], addons: [] });
export const fetchSettings = async () => { await new Promise(r => setTimeout(r, 300)); return { store_id: 'loja-1', printerPaperWidth: '58mm', storeName: 'Loja Teste', isBotEnabled: false }; };
export const fetchAllPromotions = async () => [];
export const markOrderItemsAsPrinted = async (id: string) => { marcados.push(id); };
export const mapOrderFromDB = (o: any) => o;
export const fetchOrderById = async (id: string) => pedidos.find(p => p.id === id);
export const dosGarcom = () => null;
export const SUPABASE_URL = 'https://exemplo.supabase.co';
export const SUPABASE_ANON_KEY = 'x';
