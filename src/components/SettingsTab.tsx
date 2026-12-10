import React, { useState, useEffect } from 'react';
import {
    ImageIcon,
    Smartphone,
    Plus,
    Clock,
    Monitor,
    UtensilsCrossed,
    DollarSign,
    MessageSquare,
    Link,
    Settings as SettingsIcon,
    ExternalLink,
    Upload,
    CheckCheck,
    Scale,
    Volume2
} from 'lucide-react';
import { Settings, Category, MenuItem } from '../types';
import { ModoOfflineBalcao } from './ModoOfflineBalcao';
import EstacaoImpressao from './EstacaoImpressao';
import PixWhatsappConfig from './PixWhatsappConfig';
import { SIRENES, testarSirene, VOLUME_MAXIMO, type TipoSirene } from '../services/sireneService';
import { uploadLogoToStorage, uploadHeroImageToStorage, zerarNumeracaoPedidos } from '../services/supabaseService';
import { printOrder, generateReceiptText } from '../services/printerService';
import { requestSerialPort } from '../services/scaleService';
import { checkoutRapidoAtivo, definirCheckoutRapido } from '../utils/checkoutPrefs';
import { UpdateManager } from './UpdateManager';
import { TempoDePreparoLoja } from './TempoDePreparoLoja';
import { VigiaImpressora } from './VigiaImpressora';
import { arquivoDoVigia, podeTerVigia } from '../services/agenteImpressao';
import { GuiaDaImpressora } from './GuiaDaImpressora';

interface SettingsTabProps {
    settings: Settings;
    categories: Category[];
    menuItems?: MenuItem[];
    onSave: (s: Partial<Settings>) => Promise<void>;
    installPrompt: any;
    onInstall: () => void;
}



export const SettingsTab: React.FC<SettingsTabProps> = ({ settings, categories, menuItems = [], onSave, installPrompt, onInstall }) => {
    const [formData, setFormData] = useState(settings);
    const [guiaImpressora, setGuiaImpressora] = useState(false);
    // Checkout rápido (V2): preferência POR COMPUTADOR (localStorage), aplicada na hora.
    const [checkoutRapido, setCheckoutRapido] = useState(checkoutRapidoAtivo());
    const [loading, setLoading] = useState(false);
    const [zerandoNumeracao, setZerandoNumeracao] = useState(false);
    const [numeracaoZerada, setNumeracaoZerada] = useState(false);

    useEffect(() => {
        setFormData(settings);
    }, [settings]);

    const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
        const { name, value } = e.target;
        setFormData(prev => ({
            ...prev,
            [name]: name === 'comboPrice' || name === 'appDiscountPercentage' || name === 'deliveryFee' || name === 'minOrderValue' ? parseFloat(value) : value
        }));
    };

    const [availablePrinters, setAvailablePrinters] = useState<string[]>([]);

    useEffect(() => {
        // no navegador quem preenche a lista é o cartão da Impressora Pede Aki
        if (!(window as any).electron) return;
        const fetchPrinters = async () => {
            try {
                const res = await fetch('http://127.0.0.1:5050/printers');
                if (res.ok) {
                    const data = await res.json();
                    setAvailablePrinters(data.map((p: any) => p.Name));
                }
            } catch (error) {
                console.warn("Could not fetch printer list:", error);
            }
        };
        fetchPrinters();
    }, []);

    /**
     * "Zerar numeracao agora" -- so' faz sentido no modo 'mensal' (no modo
     * 'diario' o numero ja reinicia sozinho toda meia-noite). Atualiza
     * `orderNumberingResetAt` no banco -- o trigger passa a contar so'
     * pedidos criados a partir de agora. Ver add_order_numbering_mode.sql.
     */
    const handleZerarNumeracao = async () => {
        if (!confirm('Zerar a numeração dos pedidos agora? O próximo pedido criado começará do #1.')) return;
        setZerandoNumeracao(true);
        try {
            await zerarNumeracaoPedidos(formData.store_id);
            setNumeracaoZerada(true);
            setTimeout(() => setNumeracaoZerada(false), 3000);
        } catch (err) {
            console.error('[Settings] erro ao zerar numeracao:', err);
            alert('Não foi possível zerar a numeração. Tente novamente.');
        } finally {
            setZerandoNumeracao(false);
        }
    };

    const handleTestPrint = async () => {
        const testOrder: any = {
            dailyOrderNumber: 0,
            customerName: "TESTE DE IMPRESSAO",
            phone: "(00) 00000-0000",
            address: "RUA DE TESTE, 123",
            orderType: "Entrega",
            paymentMethod: "PIX",
            status: "Novo",
            items: [{
                name: "PRODUTO DE TESTE",
                quantity: 1,
                price: 10.50,
                selectedAddons: [],
                notes: "OBSERVACAO DE TESTE"
            }],
            total: 10.50,
            timestamp: new Date().toISOString(),
            settings: formData
        };
        await onSave(formData); // Save first to ensure settings are current
        await printOrder(testOrder, true);
    };

    const handleCheckboxChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const { name, checked } = e.target;
        setFormData(prev => ({
            ...prev,
            [name]: checked
        }));
    };

    const toggleDay = (dayIndex: number) => {
        setFormData(prev => {
            const currentDays = prev.daysOfWeek || [];
            const newDays = currentDays.includes(dayIndex.toString())
                ? currentDays.filter(d => d !== dayIndex.toString())
                : [...currentDays, dayIndex.toString()];
            return { ...prev, daysOfWeek: newDays };
        });
    };

    /**
     * Liga/desliga horario PERSONALIZADO para um dia especifico -- 28/09/2026.
     * Ligar cria a entrada em customHoursPerDay copiando o horario padrao
     * atual (ponto de partida para o operador ajustar); desligar remove a
     * entrada, o dia volta a usar openingTime/closingTime normalmente.
     */
    const toggleHorarioPersonalizado = (dayIndex: number) => {
        setFormData(prev => {
            const atual = { ...(prev.customHoursPerDay || {}) };
            const chave = dayIndex.toString();
            if (atual[chave]) {
                delete atual[chave];
            } else {
                atual[chave] = { open: prev.openingTime || '18:00', close: prev.closingTime || '23:00' };
            }
            return { ...prev, customHoursPerDay: atual };
        });
    };

    const atualizarHorarioPersonalizado = (dayIndex: number, campo: 'open' | 'close', valor: string) => {
        setFormData(prev => {
            const chave = dayIndex.toString();
            const atual = prev.customHoursPerDay?.[chave] || { open: prev.openingTime || '18:00', close: prev.closingTime || '23:00' };
            return {
                ...prev,
                customHoursPerDay: { ...(prev.customHoursPerDay || {}), [chave]: { ...atual, [campo]: valor } },
            };
        });
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setLoading(true);
        await onSave(formData);
        setLoading(false);
    };

    // Campos sem cor propria herdavam a letra clara do tema escuro e ficavam ilegiveis no tema claro: aqui a cor e explicita nos dois temas.
    return (
        <div className="max-w-4xl mx-auto campos-legiveis">
            <h2 className="text-2xl font-bold text-gray-800 dark:text-gray-100 mb-6">Configurações da Loja</h2>
            <TempoDePreparoLoja />
            <form onSubmit={handleSubmit} className="space-y-6">

                <div className="bg-white dark:bg-gray-800 p-6 rounded-lg shadow-sm border border-gray-200 dark:border-gray-700">
                    <h3 className="text-lg font-bold text-gray-800 dark:text-gray-100">Endereço da loja</h3>
                    <p className="text-sm text-gray-500 dark:text-gray-400 mt-1 mb-3">Onde o motoboy do Pede Aki busca o pedido. Também é o endereço que o ícone de mapa abre. Escreva como no Google Maps: rua, número, bairro e cidade.</p>
                    <input
                        type="text"
                        value={formData.storeAddress || ''}
                        onChange={(e) => setFormData({ ...formData, storeAddress: e.target.value })}
                        placeholder="Rua, número, bairro, cidade"
                        className="w-full p-2 text-sm border rounded dark:bg-gray-700 dark:border-gray-600 dark:text-white"
                    />
                    <p className="text-xs text-gray-500 dark:text-gray-400 mt-2">Depois de escrever, toque em Salvar no fim desta página.</p>
                </div>


                <div className="bg-white dark:bg-gray-800 p-6 rounded-lg shadow-sm border border-gray-200 dark:border-gray-700">
                    <h3 className="text-lg font-bold mb-4 flex items-center gap-2 text-gray-900 dark:text-gray-100">
                        <ImageIcon size={20} className="text-red-600 dark:text-red-500" /> Identidade Visual
                    </h3>
                    <div>
                        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Logo da Loja</label>
                        <div className="flex items-center gap-4">
                            {formData.logoUrl && (
                                <img src={formData.logoUrl} alt="Logo" className="w-16 h-16 object-contain rounded-lg bg-gray-100" />
                            )}
                            <label className="cursor-pointer bg-gray-100 dark:bg-gray-700 hover:bg-gray-200 dark:hover:bg-gray-600 text-gray-600 dark:text-gray-300 px-4 py-2 rounded-lg flex items-center gap-2 transition-colors">
                                <Upload size={20} />
                                {loading ? 'Enviando...' : 'Escolher Logo'}
                                <input type="file" accept="image/*" onChange={async (e) => {
                                    if (e.target.files && e.target.files[0]) {
                                        setLoading(true);
                                        try {
                                            const url = await uploadLogoToStorage(settings.store_id || 'general', e.target.files[0]);
                                            if (url) setFormData(prev => ({ ...prev, logoUrl: url }));
                                        } catch (error) {
                                            console.error(error);
                                            alert('Erro ao enviar logo');
                                        } finally {
                                            setLoading(false);
                                        }
                                    }
                                }} className="hidden" disabled={loading} />
                            </label>
                        </div>
                    </div>

                    <div className="mt-4 pt-4 border-t border-gray-100 dark:border-gray-700">
                        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                            Foto de destaque (tela inicial do cardapio)
                        </label>
                        <p className="text-[11px] text-gray-500 mb-2">
                            Aparece grande no topo, ao abrir o site. Se nao trocar, usa a foto padrao.
                        </p>
                        <div className="flex items-center gap-4">
                            {formData.heroImageUrl && (
                                <img src={formData.heroImageUrl} alt="Foto de destaque" className="w-24 h-16 object-cover rounded-lg bg-gray-100" />
                            )}
                            <label className="cursor-pointer bg-gray-100 dark:bg-gray-700 hover:bg-gray-200 dark:hover:bg-gray-600 text-gray-600 dark:text-gray-300 px-4 py-2 rounded-lg flex items-center gap-2 transition-colors">
                                <Upload size={20} />
                                {loading ? 'Enviando...' : 'Escolher Foto'}
                                <input type="file" accept="image/*" onChange={async (e) => {
                                    if (e.target.files && e.target.files[0]) {
                                        setLoading(true);
                                        try {
                                            const url = await uploadHeroImageToStorage(settings.store_id || 'general', e.target.files[0]);
                                            if (url) setFormData(prev => ({ ...prev, heroImageUrl: url }));
                                        } catch (error) {
                                            console.error(error);
                                            alert('Erro ao enviar a foto');
                                        } finally {
                                            setLoading(false);
                                        }
                                    }
                                }} className="hidden" disabled={loading} />
                            </label>
                        </div>
                    </div>
                </div>

                {/* Painel como app + vigia de impressão: os dois passos para o computador da loja */}
                <div className="bg-gradient-to-r from-orange-500 to-red-600 p-6 rounded-lg shadow-md text-white space-y-4">
                    <div className="flex items-center gap-4">
                        <div className="p-3 bg-white/20 rounded-2xl">
                            <Smartphone size={32} />
                        </div>
                        <div>
                            <h3 className="text-xl font-bold">Painel e impressão neste computador</h3>
                            <p className="text-white/80 text-sm">O app é o seu painel. A Impressora Pede Aki é quem manda os pedidos para o papel.</p>
                        </div>
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white/10 rounded-xl p-4">
                        <div>
                            <p className="font-black">1. Instale o painel</p>
                            <p className="text-white/80 text-sm">Abre o painel da sua loja em tela cheia, com ícone na área de trabalho.</p>
                        </div>
                        {window.matchMedia?.('(display-mode: standalone)').matches ? (
                            <p className="text-sm font-bold whitespace-nowrap">App já instalado</p>
                        ) : installPrompt ? (
                            <button
                                type="button"
                                onClick={onInstall}
                                className="px-6 py-3 bg-white text-orange-600 rounded-xl font-black shadow-lg hover:bg-orange-50 flex items-center justify-center gap-2 whitespace-nowrap"
                            >
                                <Plus size={20} /> INSTALAR O PAINEL
                            </button>
                        ) : (
                            <p className="text-sm sm:max-w-[240px] bg-white/10 rounded-lg px-3 py-2">No Chrome, toque nos três pontinhos e escolha "Instalar" ou "Adicionar à tela inicial".</p>
                        )}
                    </div>

                    {guiaImpressora && <GuiaDaImpressora onFechar={() => setGuiaImpressora(false)} />}
                    {podeTerVigia() && !(window as any).electron && (
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white/10 rounded-xl p-4">
                            <div>
                                <p className="font-black">2. Baixe a Impressora Pede Aki</p>
                                <p className="text-white/80 text-sm">Programa leve que fica perto do relógio e imprime sozinho os pedidos do painel. Abra o arquivo baixado; se o Windows perguntar, toque em Mais informações e Executar assim mesmo.</p>
                            </div>
                            <a
                                href={arquivoDoVigia()}
                                download
                                onClick={() => setGuiaImpressora(true)}
                                className="px-6 py-3 bg-white text-orange-600 rounded-xl font-black shadow-lg hover:bg-orange-50 text-center whitespace-nowrap"
                            >
                                BAIXAR IMPRESSORA
                            </a>
                        </div>
                    )}
                </div>

                {/* Atualização de Software */}
                <UpdateManager />

                <div className="bg-white dark:bg-gray-800 p-6 rounded-lg shadow-sm border border-gray-200 dark:border-gray-700">
                    <h3 className="text-lg font-bold mb-4 flex items-center gap-2 text-gray-900 dark:text-gray-100">
                        <Monitor size={20} className="text-purple-600 dark:text-purple-500" /> Interface do Cliente (Cardápio)
                    </h3>
                    
                    <div className="mb-6">
                        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-3 uppercase tracking-wider text-[10px] font-black">Versão do Cardápio</label>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <button
                                type="button"
                                onClick={() => setFormData({ ...formData, storefrontTheme: 'classic' })}
                                className={`relative p-4 rounded-xl border-2 text-left transition-all overflow-hidden ${
                                    (!formData.storefrontTheme || formData.storefrontTheme === 'classic')
                                    ? 'bg-purple-50 border-purple-600 dark:bg-purple-900/20 shadow-md' 
                                    : 'bg-white dark:bg-gray-800 border-gray-200 dark:border-gray-700 hover:border-gray-300 dark:hover:border-gray-600'
                                }`}
                            >
                                <div className="font-bold text-gray-900 dark:text-gray-100 mb-1">Versão Clássica</div>
                                <div className="text-xs text-gray-500 dark:text-gray-400">O layout original com carrossel superior e lista de produtos abaixo.</div>
                                {(!formData.storefrontTheme || formData.storefrontTheme === 'classic') && (
                                    <div className="absolute top-3 right-3 text-purple-600 dark:text-purple-400">
                                        <CheckCheck size={20} />
                                    </div>
                                )}
                            </button>
                            
                            <button
                                type="button"
                                onClick={() => setFormData({ ...formData, storefrontTheme: 'modern' })}
                                className={`relative p-4 rounded-xl border-2 text-left transition-all overflow-hidden ${
                                    formData.storefrontTheme === 'modern'
                                    ? 'bg-purple-50 border-purple-600 dark:bg-purple-900/20 shadow-md' 
                                    : 'bg-white dark:bg-gray-800 border-gray-200 dark:border-gray-700 hover:border-gray-300 dark:hover:border-gray-600'
                                }`}
                            >
                                <div className="absolute top-0 right-0 bg-red-600 text-white text-[9px] font-black px-2 py-0.5 rounded-bl-lg">NOVO</div>
                                <div className="font-bold text-gray-900 dark:text-gray-100 mb-1">Versão Moderna</div>
                                <div className="text-xs text-gray-500 dark:text-gray-400">Novo layout focado em mobile, imagens grandes e navegação aprimorada.</div>
                                {formData.storefrontTheme === 'modern' && (
                                    <div className="absolute top-3 right-3 text-purple-600 dark:text-purple-400 mt-2">
                                        <CheckCheck size={20} />
                                    </div>
                                )}
                            </button>
                        </div>
                    </div>
                    
                    {formData.storefrontTheme === 'modern' && (
                        <div className="mb-6 pt-4 border-t border-gray-100 dark:border-gray-700">
                            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-3 uppercase tracking-wider text-[10px] font-black">Grupos da Tela Inicial</label>
                            <p className="text-xs text-gray-500 mb-4">Personalize os 3 botões principais que aparecem na tela inicial moderna. Você pode trocar o nome, a imagem e vincular as categorias do seu cardápio que aparecerão em cada botão.</p>
                            
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                                {(formData.modernGroups || []).map((group, index) => (
                                    <div key={group.id} className="bg-gray-50 dark:bg-gray-800 p-4 rounded-lg border border-gray-200 dark:border-gray-700">
                                        <div className="font-bold text-gray-500 text-xs mb-3 uppercase">Botão {index + 1}</div>
                                        
                                        {/* Name */}
                                        <div className="mb-3">
                                            <label className="block text-xs text-gray-500 mb-1">Nome</label>
                                            <input 
                                                type="text" 
                                                value={group.name}
                                                onChange={(e) => {
                                                    const newGroups = [...(formData.modernGroups || [])];
                                                    newGroups[index].name = e.target.value;
                                                    setFormData({...formData, modernGroups: newGroups});
                                                }}
                                                className="w-full p-2 text-sm border rounded dark:bg-gray-700 dark:border-gray-600 dark:text-white"
                                            />
                                        </div>

                                        {/* Image */}
                                        <div className="mb-3">
                                            <label className="block text-xs text-gray-500 mb-1">Imagem de Fundo</label>
                                            <div className="flex flex-col gap-2">
                                                {group.image && (
                                                    <div className="relative w-full h-24 rounded overflow-hidden">
                                                        <img src={group.image} alt={group.name} className="w-full h-full object-cover" />
                                                    </div>
                                                )}
                                                <label className="cursor-pointer bg-white dark:bg-gray-700 border border-gray-200 dark:border-gray-600 hover:bg-gray-50 text-gray-600 dark:text-gray-300 text-xs text-center px-3 py-2 rounded transition-colors">
                                                    {loading ? 'Enviando...' : (group.image ? 'Trocar Imagem' : 'Enviar Imagem')}
                                                    <input type="file" accept="image/*" onChange={async (e) => {
                                                        if (e.target.files && e.target.files[0]) {
                                                            setLoading(true);
                                                            try {
                                                                const url = await uploadLogoToStorage(settings.store_id || 'general', e.target.files[0]);
                                                                if (url) {
                                                                    const newGroups = [...(formData.modernGroups || [])];
                                                                    newGroups[index].image = url;
                                                                    setFormData({...formData, modernGroups: newGroups});
                                                                }
                                                            } catch (error) {
                                                                console.error(error);
                                                                alert('Erro ao enviar imagem');
                                                            } finally {
                                                                setLoading(false);
                                                            }
                                                        }
                                                    }} className="hidden" disabled={loading} />
                                                </label>
                                            </div>
                                        </div>

                                        {/* Categories */}
                                        <div>
                                            <label className="block text-xs text-gray-500 mb-1">Categorias Vinculadas</label>
                                            <div className="max-h-32 overflow-y-auto border border-gray-200 dark:border-gray-700 rounded p-2 bg-white dark:bg-gray-900 flex flex-col gap-1">
                                                {categories.map(cat => (
                                                    <label key={cat.id} className="flex items-center gap-2 text-xs text-gray-700 dark:text-gray-300 cursor-pointer p-1 hover:bg-gray-50 dark:hover:bg-gray-800 rounded">
                                                        <input 
                                                            type="checkbox"
                                                            checked={group.categories.includes(cat.id!)}
                                                            onChange={(e) => {
                                                                const newGroups = [...(formData.modernGroups || [])];
                                                                if (e.target.checked) {
                                                                    newGroups[index].categories = [...newGroups[index].categories, cat.id!];
                                                                } else {
                                                                    newGroups[index].categories = newGroups[index].categories.filter(id => id !== cat.id);
                                                                }
                                                                setFormData({...formData, modernGroups: newGroups});
                                                            }}
                                                            className="rounded border-gray-300 text-purple-600 focus:ring-purple-500"
                                                        />
                                                        {cat.name}
                                                    </label>
                                                ))}
                                            </div>
                                        </div>
                                    </div>
                                ))}
                            </div>

                            {/* Barra fixa de 4 atalhos (visível em todas as telas do
                                cardápio, não só na landing) -- pedido do Ikarus,
                                01/10/2026. Reaproveita a mesma área de config dos
                                3 botões de categoria acima. */}
                            <div className="mt-6 pt-4 border-t border-gray-100 dark:border-gray-700">
                                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-3 uppercase tracking-wider text-[10px] font-black">Barra Fixa de Atalhos</label>
                                <p className="text-xs text-gray-500 mb-4">4 botões que ficam sempre visíveis no cardápio, em qualquer tela. Dois são textos com nome livre (dá para transformar em promoção), dois são ícones fixos (mapa e Instagram).</p>

                                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                    <div className="bg-gray-50 dark:bg-gray-800 p-4 rounded-lg border border-gray-200 dark:border-gray-700">
                                        <div className="font-bold text-gray-500 text-xs mb-3 uppercase">Botão 1 · Produto em destaque</div>
                                        <div className="mb-3">
                                            <label className="block text-xs text-gray-500 mb-1">Nome do botão</label>
                                            <input
                                                type="text"
                                                value={formData.quickActionProduct?.label || ''}
                                                onChange={(e) => setFormData({
                                                    ...formData,
                                                    quickActionProduct: { ...formData.quickActionProduct, label: e.target.value, menuItemId: formData.quickActionProduct?.menuItemId }
                                                })}
                                                placeholder="Ex: Queridinho da Semana"
                                                className="w-full p-2 text-sm border rounded dark:bg-gray-700 dark:border-gray-600 dark:text-white"
                                            />
                                        </div>
                                        <div>
                                            <label className="block text-xs text-gray-500 mb-1">Produto que abre ao clicar</label>
                                            <select
                                                value={formData.quickActionProduct?.menuItemId ?? ''}
                                                onChange={(e) => setFormData({
                                                    ...formData,
                                                    quickActionProduct: { label: formData.quickActionProduct?.label || 'Queridinho da Semana', menuItemId: e.target.value ? Number(e.target.value) : undefined }
                                                })}
                                                className="w-full p-2 text-sm border rounded dark:bg-gray-700 dark:border-gray-600 dark:text-white"
                                            >
                                                <option value="">Selecione um produto...</option>
                                                {menuItems.map(item => (
                                                    <option key={item.id} value={item.id}>{item.name}</option>
                                                ))}
                                            </select>
                                        </div>
                                    </div>

                                    <div className="bg-gray-50 dark:bg-gray-800 p-4 rounded-lg border border-gray-200 dark:border-gray-700">
                                        <div className="font-bold text-gray-500 text-xs mb-3 uppercase">Botão 4 · Conta do cliente</div>
                                        <label className="block text-xs text-gray-500 mb-1">Nome do botão</label>
                                        <input
                                            type="text"
                                            value={formData.quickActionAccountLabel || ''}
                                            onChange={(e) => setFormData({ ...formData, quickActionAccountLabel: e.target.value })}
                                            placeholder="Ex: Minha Conta"
                                            className="w-full p-2 text-sm border rounded dark:bg-gray-700 dark:border-gray-600 dark:text-white"
                                        />
                                        <p className="text-[11px] text-gray-500 mt-2">Abre o mesmo acesso do Programa de Fidelidade (telefone do cliente).</p>
                                    </div>

                                    <div className="bg-gray-50 dark:bg-gray-800 p-4 rounded-lg border border-gray-200 dark:border-gray-700">
                                        <div className="font-bold text-gray-500 text-xs mb-3 uppercase">Ícone · Mapa</div>
                                        <label className="block text-xs text-gray-500 mb-1">Endereço da loja</label>
                                        <input
                                            type="text"
                                            value={formData.storeAddress || ''}
                                            onChange={(e) => setFormData({ ...formData, storeAddress: e.target.value })}
                                            placeholder="Rua, número, bairro, cidade"
                                            className="w-full p-2 text-sm border rounded dark:bg-gray-700 dark:border-gray-600 dark:text-white"
                                        />
                                        <p className="text-[11px] text-gray-500 mt-2">O ícone abre este endereço no Google Maps.</p>
                                    </div>

                                    <div className="bg-gray-50 dark:bg-gray-800 p-4 rounded-lg border border-gray-200 dark:border-gray-700">
                                        <div className="font-bold text-gray-500 text-xs mb-3 uppercase">Ícone · Instagram</div>
                                        <label className="block text-xs text-gray-500 mb-1">@ do Instagram (sem o @)</label>
                                        <input
                                            type="text"
                                            value={formData.instagramHandle || ''}
                                            onChange={(e) => setFormData({ ...formData, instagramHandle: e.target.value.replace(/^@/, '') })}
                                            placeholder="minha-loja"
                                            className="w-full p-2 text-sm border rounded dark:bg-gray-700 dark:border-gray-600 dark:text-white"
                                        />
                                        <p className="text-[11px] text-gray-500 mt-2">O ícone abre o perfil @{formData.instagramHandle || '...'} no Instagram.</p>
                                    </div>
                                </div>
                            </div>
                        </div>
                    )}
                </div>

                <div className="bg-white dark:bg-gray-800 p-6 rounded-lg shadow-sm border border-gray-200 dark:border-gray-700">
                    <h3 className="text-lg font-bold mb-4 flex items-center gap-2 text-gray-900 dark:text-gray-100">
                        <Clock size={20} className="text-red-600 dark:text-red-500" /> Horário e Dias de Funcionamento
                    </h3>
                    
                    <div className="mb-6">
                        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-3 uppercase tracking-wider text-[10px] font-black">Dias de Funcionamento</label>
                        <div className="flex flex-wrap gap-2">
                            {['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sab'].map((day, idx) => {
                                const isSelected = formData.daysOfWeek?.includes(idx.toString());
                                return (
                                    <button
                                        key={day}
                                        type="button"
                                        onClick={() => toggleDay(idx)}
                                        className={`flex-1 min-w-[60px] py-3 rounded-xl border-2 font-black text-xs transition-all ${
                                            isSelected 
                                            ? 'bg-red-600 border-red-600 text-white shadow-lg shadow-red-600/20 active:scale-95' 
                                            : 'bg-gray-100 dark:bg-gray-700 border-transparent text-gray-500 dark:text-gray-400 hover:border-gray-300'
                                        }`}
                                    >
                                        {day.toUpperCase()}
                                    </button>
                                );
                            })}
                        </div>
                        <p className="text-[10px] text-gray-500 mt-2 italic">* Apenas os dias selecionados permitirão pedidos no cardápio.</p>
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                        <div>
                            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Abertura</label>
                            <input
                                type="time"
                                name="openingTime"
                                value={formData.openingTime}
                                onChange={handleChange}
                                className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-red-500 text-gray-900 dark:text-gray-100 bg-white dark:bg-gray-700 border-gray-300 dark:border-gray-600 font-bold"
                            />
                        </div>
                        <div>
                            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Fechamento</label>
                            <input
                                type="time"
                                name="closingTime"
                                value={formData.closingTime}
                                onChange={handleChange}
                                className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-red-500 text-gray-900 dark:text-gray-100 bg-white dark:bg-gray-700 border-gray-300 dark:border-gray-600 font-bold"
                            />
                        </div>
                    </div>
                    <p className="text-[10px] text-gray-500 mt-1 italic">
                        * Horário padrão, usado nos dias sem horário personalizado abaixo.
                    </p>

                    {/* Horario PERSONALIZADO por dia -- 28/09/2026, pedido do Ikarus
                        (ex: sexta/sabado com horario diferente dos demais dias). So'
                        mostra checkbox para os dias que a loja abre (daysOfWeek). */}
                    {(formData.daysOfWeek || []).length > 0 && (
                        <div className="mt-6 pt-4 border-t border-gray-100 dark:border-gray-700">
                            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-3 uppercase tracking-wider text-[10px] font-black">
                                Horário personalizado por dia (opcional)
                            </label>
                            <div className="space-y-2">
                                {['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sab'].map((day, idx) => {
                                    if (!(formData.daysOfWeek || []).includes(idx.toString())) return null;
                                    const personalizado = formData.customHoursPerDay?.[idx.toString()];
                                    return (
                                        <div key={day} className="flex items-center gap-3 p-2 rounded-lg bg-gray-50 dark:bg-gray-900/40">
                                            <label className="flex items-center gap-2 w-28 shrink-0 cursor-pointer">
                                                <input
                                                    type="checkbox"
                                                    checked={!!personalizado}
                                                    onChange={() => toggleHorarioPersonalizado(idx)}
                                                    className="rounded text-red-600 focus:ring-red-500"
                                                />
                                                <span className="text-xs font-bold text-gray-700 dark:text-gray-300">{day}</span>
                                            </label>
                                            {personalizado ? (
                                                <div className="flex items-center gap-2 flex-1">
                                                    <input
                                                        type="time"
                                                        value={personalizado.open}
                                                        onChange={e => atualizarHorarioPersonalizado(idx, 'open', e.target.value)}
                                                        className="flex-1 px-2 py-1 text-sm border rounded-lg text-gray-900 dark:text-gray-100 bg-white dark:bg-gray-700 border-gray-300 dark:border-gray-600 font-bold"
                                                    />
                                                    <span className="text-xs text-gray-400">até</span>
                                                    <input
                                                        type="time"
                                                        value={personalizado.close}
                                                        onChange={e => atualizarHorarioPersonalizado(idx, 'close', e.target.value)}
                                                        className="flex-1 px-2 py-1 text-sm border rounded-lg text-gray-900 dark:text-gray-100 bg-white dark:bg-gray-700 border-gray-300 dark:border-gray-600 font-bold"
                                                    />
                                                </div>
                                            ) : (
                                                <span className="text-xs text-gray-400 italic">
                                                    Usa o horário padrão ({formData.openingTime} às {formData.closingTime})
                                                </span>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    )}
                </div>

                <PixWhatsappConfig formData={formData} setFormData={setFormData} />

                {/* ALERTA SONORO — som gerado no app, funciona sem internet.
                    O som anterior vinha de uma URL externa com volume fixo em 0.8. */}
                <div className="bg-white dark:bg-gray-800 p-6 rounded-lg shadow-sm border border-purple-200 dark:border-purple-900/30">
                    <h3 className="text-lg font-bold mb-1 flex items-center gap-2 text-gray-900 dark:text-gray-100">
                        <Volume2 size={20} className="text-purple-600 dark:text-purple-400" /> Alerta de Pedido Novo
                    </h3>
                    <p className="text-sm text-gray-500 dark:text-gray-400 mb-4">
                        Som que toca quando entra pedido. Funciona mesmo sem internet.
                    </p>

                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Som</label>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 mb-4">
                        {SIRENES.map(op => (
                            <button
                                key={op.valor}
                                type="button"
                                onClick={() => {
                                    setFormData(prev => ({ ...prev, sireneTipo: op.valor }));
                                    testarSirene(op.valor, Number(formData.sireneVolume) || 3);
                                }}
                                className={`text-left p-3 rounded-lg border-2 transition-all ${
                                    (formData.sireneTipo || 'sino') === op.valor
                                        ? 'border-purple-500 bg-purple-50 dark:bg-purple-900/20'
                                        : 'border-gray-200 dark:border-gray-700 hover:border-purple-300'
                                }`}
                            >
                                <span className={`block text-sm font-bold ${
                                    (formData.sireneTipo || 'sino') === op.valor
                                        ? 'text-purple-700 dark:text-purple-300'
                                        : 'text-gray-900 dark:text-gray-100'
                                }`}>{op.nome}</span>
                                <span className="block text-[11px] text-gray-500 dark:text-gray-400 mt-0.5">{op.descricao}</span>
                            </button>
                        ))}
                    </div>

                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                        Volume: <span className="font-bold text-purple-600 dark:text-purple-400">{Number(formData.sireneVolume) || 3}</span>
                        <span className="text-gray-400 font-normal"> / {VOLUME_MAXIMO}</span>
                    </label>
                    <div className="flex items-center gap-3">
                        <input
                            type="range"
                            min={1}
                            max={VOLUME_MAXIMO}
                            step={1}
                            value={Number(formData.sireneVolume) || 3}
                            onChange={e => setFormData(prev => ({ ...prev, sireneVolume: parseInt(e.target.value, 10) }))}
                            className="flex-1 accent-purple-600"
                        />
                        <button
                            type="button"
                            onClick={() => testarSirene(
                                (formData.sireneTipo as TipoSirene) || 'sino',
                                Number(formData.sireneVolume) || 3
                            )}
                            className="px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-lg font-bold text-sm whitespace-nowrap active:scale-95 transition-all"
                        >
                            Ouvir
                        </button>
                    </div>
                    <p className="text-[11px] text-gray-500 mt-2">
                        Volume 3 e o normal. Acima disso o som e amplificado — util para cozinha barulhenta.
                        Clique em um som para ouvir.
                    </p>

                    <div className="mt-4 pt-3 border-t border-gray-100 dark:border-gray-700 flex items-center gap-3">
                        <input
                            type="checkbox"
                            name="mostrarDicasAtalho"
                            id="mostrarDicasAtalho"
                            checked={formData.mostrarDicasAtalho !== false}
                            onChange={handleCheckboxChange}
                            className="h-5 w-5 rounded text-purple-600 focus:ring-purple-500 border-gray-300 dark:bg-gray-700 dark:border-gray-600"
                        />
                        <div>
                            <label htmlFor="mostrarDicasAtalho" className="text-sm font-bold text-gray-900 dark:text-gray-100 cursor-pointer">
                                Mostrar dicas de atalho ao lancar
                            </label>
                            <p className="text-[11px] text-gray-500">
                                Exibe, em tempo real, so as teclas que valem no passo atual. Desmarque quando a equipe ja souber.
                            </p>
                        </div>
                    </div>

                    <div className="mt-4 pt-3 border-t border-gray-100 dark:border-gray-700">
                        <label className="block text-sm font-bold text-gray-900 dark:text-gray-100 mb-2">
                            Layout das mesas (aba Balcao)
                        </label>
                        <div className="grid grid-cols-2 gap-2">
                            <button
                                type="button"
                                onClick={() => setFormData(prev => ({ ...prev, modeloMesas: 'padrao' }))}
                                className={`text-left p-3 rounded-lg border-2 transition-all ${
                                    (formData.modeloMesas || 'padrao') === 'padrao'
                                        ? 'border-purple-500 bg-purple-50 dark:bg-purple-900/20'
                                        : 'border-gray-200 dark:border-gray-700 hover:border-purple-300'
                                }`}
                            >
                                <span className={`block text-sm font-bold ${
                                    (formData.modeloMesas || 'padrao') === 'padrao'
                                        ? 'text-purple-700 dark:text-purple-300'
                                        : 'text-gray-900 dark:text-gray-100'
                                }`}>Modelo 1 · Convencional</span>
                                <span className="block text-[11px] text-gray-500 dark:text-gray-400 mt-0.5">
                                    Grade numerada, como e hoje.
                                </span>
                            </button>
                            <button
                                type="button"
                                onClick={() => setFormData(prev => ({ ...prev, modeloMesas: 'personalizado' }))}
                                className={`text-left p-3 rounded-lg border-2 transition-all ${
                                    formData.modeloMesas === 'personalizado'
                                        ? 'border-purple-500 bg-purple-50 dark:bg-purple-900/20'
                                        : 'border-gray-200 dark:border-gray-700 hover:border-purple-300'
                                }`}
                            >
                                <span className={`block text-sm font-bold ${
                                    formData.modeloMesas === 'personalizado'
                                        ? 'text-purple-700 dark:text-purple-300'
                                        : 'text-gray-900 dark:text-gray-100'
                                }`}>Modelo 2 · Personalizado</span>
                                <span className="block text-[11px] text-gray-500 dark:text-gray-400 mt-0.5">
                                    Cartoes com nome do cliente, 8 visiveis + rolagem.
                                </span>
                            </button>
                        </div>
                    </div>

                    <div className="mt-4 pt-3 border-t border-gray-100 dark:border-gray-700 flex items-center gap-3">
                        <input
                            type="checkbox"
                            name="balcaoV2"
                            id="balcaoV2"
                            checked={formData.balcaoV2 === true}
                            onChange={handleCheckboxChange}
                            className="h-5 w-5 rounded text-purple-600 focus:ring-purple-500 border-gray-300 dark:bg-gray-700 dark:border-gray-600"
                        />
                        <div>
                            <label htmlFor="balcaoV2" className="text-sm font-bold text-gray-900 dark:text-gray-100 cursor-pointer">
                                Balcão V2 · Comandas múltiplas
                            </label>
                            <p className="text-[11px] text-gray-500">
                                O carrinho e a seleção de mesa viram um card único de comandas — dá para atender vários clientes ao mesmo tempo sem perder o que já foi lançado. Tecla C abre uma comanda nova.
                            </p>
                        </div>
                    </div>
                    <ModoOfflineBalcao balcaoV2={settings?.balcaoV2 === true} />
                </div>

                <div className="bg-white dark:bg-gray-800 p-6 rounded-lg shadow-sm border border-gray-200 dark:border-gray-700">
                    <h3 className="text-lg font-bold mb-3 text-gray-900 dark:text-gray-100">Checkout (fechar pagamento)</h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {[
                            { rapido: false, titulo: 'Checkout V1 · Com valor recebido', desc: 'No Dinheiro, digita o valor recebido e o sistema mostra o troco.' },
                            { rapido: true, titulo: 'Checkout V2 · Rápido', desc: 'Sem valor recebido nem troco: escolhe D / C / P e Enter finaliza.' },
                        ].map(op => (
                            <button
                                key={op.titulo}
                                type="button"
                                onClick={() => { definirCheckoutRapido(op.rapido); setCheckoutRapido(op.rapido); }}
                                className={`text-left p-3 rounded-lg border-2 transition-all ${checkoutRapido === op.rapido
                                    ? 'border-purple-500 bg-purple-50 dark:bg-purple-900/20'
                                    : 'border-gray-200 dark:border-gray-700 hover:border-purple-300'}`}
                            >
                                <span className={`block text-sm font-bold ${checkoutRapido === op.rapido ? 'text-purple-700 dark:text-purple-300' : 'text-gray-900 dark:text-gray-100'}`}>{op.titulo}</span>
                                <span className="block text-[11px] text-gray-500 dark:text-gray-400 mt-0.5">{op.desc}</span>
                            </button>
                        ))}
                    </div>
                    <p className="text-[11px] text-gray-500 mt-2">Vale só neste computador e muda na hora, sem precisar salvar nem reiniciar.</p>
                </div>

                <EstacaoImpressao
                    impressorasDisponiveis={availablePrinters}
                    autoPrintDineIn={formData.autoPrintDineIn}
                    autoPrintRetirada={formData.autoPrintRetirada}
                    onAutoPrintChange={handleCheckboxChange}
                />

                <VigiaImpressora aoListarImpressoras={setAvailablePrinters} />

                <div className="bg-white dark:bg-gray-800 p-6 rounded-lg shadow-sm border border-orange-200 dark:border-orange-900/30">
                    <h3 className="text-lg font-bold mb-4 flex items-center gap-2 text-gray-900 dark:text-gray-100">
                        <Monitor size={20} className="text-orange-600 dark:text-orange-500" /> Configurações de Impressão
                    </h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div>
                            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Impressora Preferencial</label>
                            <select
                                name="preferredPrinter"
                                value={formData.preferredPrinter || ''}
                                onChange={handleChange}
                                className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-orange-500 text-gray-900 dark:text-gray-100 bg-white dark:bg-gray-700 border-gray-300 dark:border-gray-600"
                            >
                                <option value="">Automático (Detectar)</option>
                                {availablePrinters.map(printer => (
                                    <option key={printer} value={printer}>{printer}</option>
                                ))}
                            </select>
                        </div>
                        <div>
                            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Largura do Papel</label>
                            <select
                                name="printerPaperWidth"
                                value={formData.printerPaperWidth || '58mm'}
                                onChange={handleChange}
                                className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-orange-500 text-gray-900 dark:text-gray-100 bg-white dark:bg-gray-700 border-gray-300 dark:border-gray-600"
                            >
                                <option value="58mm">58mm (Cupom Estreito)</option>
                                <option value="80mm">80mm (Cupom Largo)</option>
                            </select>
                        </div>
                        <div className="md:col-span-2 pt-2">
                            <button
                                type="button"
                                onClick={handleTestPrint}
                                className="flex items-center justify-center gap-2 w-full py-2 bg-orange-100 dark:bg-orange-900/20 text-orange-700 dark:text-orange-400 font-bold rounded-lg border border-orange-200 dark:border-orange-900/40 hover:bg-orange-200 dark:hover:bg-orange-900/40 transition-colors"
                            >
                                <div className="p-1 bg-white dark:bg-gray-800 rounded shadow-sm">
                                    <UtensilsCrossed size={14} />
                                </div>
                                TESTE DE IMPRESSÃO
                            </button>
                            <p className="text-[10px] text-gray-500 mt-2 text-center">
                                * A Impressora Pede Aki precisa estar ligada neste computador (veja o cartão acima).
                            </p>
                        </div>

                        {/* Live Receipt Preview */}
                        <div className="md:col-span-1">
                            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2 flex items-center gap-2">
                                <Monitor size={14} /> Prévia da Comanda (Tempo Real)
                            </label>
                            <div className="relative group">
                                <div className="absolute inset-0 bg-gray-900/10 dark:bg-black/20 rounded-lg blur-sm group-hover:blur-md transition-all"></div>
                                <div 
                                    className={`relative bg-[#fdfdfd] dark:bg-gray-950 p-4 border border-gray-200 dark:border-gray-800 shadow-inner overflow-hidden mx-auto transition-all`}
                                    style={{ 
                                        width: formData.printerPaperWidth === '80mm' ? '100%' : '85%',
                                        maxWidth: formData.printerPaperWidth === '80mm' ? '380px' : '280px',
                                        minHeight: '400px'
                                    }}
                                >
                                    {/* Paper Texture/Edge Effect */}
                                    <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-b from-gray-200/50 to-transparent"></div>
                                    <div className="absolute bottom-0 left-0 right-0 h-4 bg-[radial-gradient(circle,transparent_40%,#eee_41%,#eee_100%)] bg-[length:12px_8px] repeat-x"></div>
                                    
                                    <pre className="text-[11px] leading-[1.2] font-mono whitespace-pre text-gray-800 dark:text-gray-300 overflow-x-auto scrollbar-hide">
                                        {(() => {
                                            const testOrder: any = {
                                                dailyOrderNumber: 123,
                                                customerName: "CLIENTE EXEMPLO",
                                                phone: "(11) 98765-4321",
                                                address: "RUA DAS PALMEIRAS, 100 - CENTRO",
                                                orderType: "Entrega",
                                                paymentMethod: "PIX",
                                                status: "Novo",
                                                items: [{
                                                    name: "X-BURGER ARTESANAL",
                                                    quantity: 2,
                                                    price: 25.00,
                                                    selectedAddons: [{ name: "BACON EXTRA" }],
                                                    notes: "SEM CEBOLA POR FAVOR"
                                                }],
                                                total: 50.00,
                                                timestamp: new Date().toISOString()
                                            };
                                            try {
                                                const previewSettings = {
                                                    ...formData,
                                                    // Pass the actual width from the dropdown to the generator
                                                    printerPaperWidth: formData.printerPaperWidth || '58mm'
                                                };
                                                return generateReceiptText(testOrder, previewSettings);
                                            } catch (e) {
                                                return "ERRO AO GERAR PRÉVIA";
                                            }
                                        })()}
                                    </pre>
                                </div>
                            </div>
                        </div>
                        <div className="md:col-span-2 pt-2 border-t border-gray-100 dark:border-gray-700 mt-2">
                             <div className="flex items-center gap-3">
                                <input
                                    type="checkbox"
                                    name="printerCompatibilityMode"
                                    id="printerCompatibilityMode"
                                    checked={formData.printerCompatibilityMode || false}
                                    onChange={handleCheckboxChange}
                                    className="h-5 w-5 rounded text-orange-600 focus:ring-orange-500 border-gray-300 dark:bg-gray-700 dark:border-gray-600"
                                />
                                <div>
                                    <label htmlFor="printerCompatibilityMode" className="text-sm font-bold text-gray-900 dark:text-gray-100 cursor-pointer">
                                        Modo de Compatibilidade (Ligar se houver erro no Windows)
                                    </label>
                                    <p className="text-[10px] text-gray-500">
                                        Simplifica os comandos de impressão para evitar conflitos com drivers manuais ou impressoras bluetooth.
                                    </p>
                                </div>
                            </div>
                        </div>

                        {/* Auto-print de Mesa/Retirada MOVIDO para dentro do card
                            "Esta Máquina" (EstacaoImpressao.tsx) em 23/09/2026 --
                            pedido do Ikarus: "seria decente deixar junto no
                            front-end" essas escolhas, ja que tratam do mesmo
                            assunto (o que dispara impressao automatica). As duas
                            continuam sendo configuracao da LOJA (settings, banco),
                            so a posicao na tela mudou. */}

                        {/* Kitchen Printer Section */}
                        <div className="md:col-span-2 pt-4 mt-4 border-t border-gray-200 dark:border-gray-700">
                            <h4 className="font-bold text-gray-900 dark:text-gray-100 mb-3 flex items-center gap-2">
                                <span className="p-1 bg-orange-100 dark:bg-orange-900/40 rounded text-orange-600 dark:text-orange-400">
                                    <UtensilsCrossed size={14} />
                                </span>
                                Impressora Secundária (Cozinha)
                            </h4>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div>
                                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Impressora da Cozinha</label>
                                    <select
                                        name="kitchenPrinter"
                                        value={formData.kitchenPrinter || ''}
                                        onChange={handleChange}
                                        className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-orange-500 text-gray-900 dark:text-gray-100 bg-white dark:bg-gray-700 border-gray-300 dark:border-gray-600"
                                    >
                                        <option value="">Nenhuma (Desativado)</option>
                                        {availablePrinters.map(printer => (
                                            <option key={printer} value={printer}>{printer}</option>
                                        ))}
                                    </select>
                                    <p className="text-[10px] text-gray-500 mt-1">
                                        Selecione a impressora da cozinha (ex: Diebold de Rede). Ela deve estar instalada no Windows.
                                    </p>
                                </div>
                                <div>
                                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Largura do Papel (Cozinha)</label>
                                    <select
                                        name="kitchenPrinterPaperWidth"
                                        value={formData.kitchenPrinterPaperWidth || '58mm'}
                                        onChange={handleChange}
                                        className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-orange-500 text-gray-900 dark:text-gray-100 bg-white dark:bg-gray-700 border-gray-300 dark:border-gray-600"
                                    >
                                        <option value="58mm">58mm</option>
                                        <option value="80mm">80mm</option>
                                    </select>
                                </div>
                                </div>
                        </div>

                        {/* Bar Printer Section */}
                        <div className="md:col-span-2 pt-4 mt-4 border-t border-gray-200 dark:border-gray-700">
                            <h4 className="font-bold text-gray-900 dark:text-gray-100 mb-3 flex items-center gap-2">
                                <span className="p-1 bg-orange-100 dark:bg-orange-900/40 rounded text-orange-600 dark:text-orange-400">
                                    <UtensilsCrossed size={14} />
                                </span>
                                Impressora do Bar / Balcão
                            </h4>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div>
                                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Impressora do Bar / Balcão</label>
                                    <select
                                        name="barPrinter"
                                        value={formData.barPrinter || ''}
                                        onChange={handleChange}
                                        className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-orange-500 text-gray-900 dark:text-gray-100 bg-white dark:bg-gray-700 border-gray-300 dark:border-gray-600"
                                    >
                                        <option value="">Nenhuma (Desativado)</option>
                                        {availablePrinters.map(printer => (
                                            <option key={printer} value={printer}>{printer}</option>
                                        ))}
                                    </select>
                                </div>
                                <div>
                                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Largura do Papel (Bar)</label>
                                    <select
                                        name="barPrinterPaperWidth"
                                        value={formData.barPrinterPaperWidth || '58mm'}
                                        onChange={handleChange}
                                        className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-orange-500 text-gray-900 dark:text-gray-100 bg-white dark:bg-gray-700 border-gray-300 dark:border-gray-600"
                                    >
                                        <option value="58mm">58mm</option>
                                        <option value="80mm">80mm</option>
                                    </select>
                                </div>
                            </div>
                        </div>

                         {/* Courier Printer Section */}
                         <div className="md:col-span-2 pt-4 mt-4 border-t border-gray-200 dark:border-gray-700">
                            <h4 className="font-bold text-gray-900 dark:text-gray-100 mb-3 flex items-center gap-2">
                                <span className="p-1 bg-orange-100 dark:bg-orange-900/40 rounded text-orange-600 dark:text-orange-400">
                                    <Smartphone size={14} />
                                </span>
                                Impressora de Motoboys (Entrega)
                            </h4>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div>
                                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Impressora de Motoboys</label>
                                    <select
                                        name="courierPrinter"
                                        value={formData.courierPrinter || ''}
                                        onChange={handleChange}
                                        className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-orange-500 text-gray-900 dark:text-gray-100 bg-white dark:bg-gray-700 border-gray-300 dark:border-gray-600"
                                    >
                                        <option value="">Nenhuma (Desativado)</option>
                                        {availablePrinters.map(printer => (
                                            <option key={printer} value={printer}>{printer}</option>
                                        ))}
                                    </select>
                                </div>
                                <div>
                                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Largura do Papel (Motoboy)</label>
                                    <select
                                        name="courierPrinterPaperWidth"
                                        value={formData.courierPrinterPaperWidth || '58mm'}
                                        onChange={handleChange}
                                        className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-orange-500 text-gray-900 dark:text-gray-100 bg-white dark:bg-gray-700 border-gray-300 dark:border-gray-600"
                                    >
                                        <option value="58mm">58mm</option>
                                        <option value="80mm">80mm</option>
                                    </select>
                                </div>
                                </div>
                        </div>
                    </div>
                </div>

                {/* Balança Eletrônica Section */}
                <div className="bg-white dark:bg-gray-800 p-6 rounded-lg shadow-sm border border-gray-200 dark:border-gray-700">
                    <h3 className="text-lg font-bold mb-2 flex items-center gap-2 text-gray-900 dark:text-gray-100">
                        <Scale size={20} className="text-blue-600 dark:text-blue-400" /> Integração com Balança Eletrônica (Urano / Toledo / Filizola)
                    </h3>
                    <p className="text-xs text-gray-500 mb-4">
                        Conecte uma balança de pesagem por quilo via cabo USB/Serial (Porta COM) para capturar o peso dos sorvetes/açaís e calcular o valor automaticamente no Balcão e Garçom.
                    </p>

                    <div className="mb-4">
                        <label className="flex items-center gap-2 cursor-pointer font-bold text-sm text-gray-800 dark:text-gray-200">
                            <input
                                type="checkbox"
                                name="isScaleEnabled"
                                checked={formData.isScaleEnabled || false}
                                onChange={(e) => setFormData({ ...formData, isScaleEnabled: e.target.checked })}
                                className="w-5 h-5 text-blue-600 rounded focus:ring-blue-500"
                            />
                            Habilitar Leitura de Balança no Sistema (PDV & Garçom)
                        </label>
                    </div>

                    {formData.isScaleEnabled && (
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-4 border-t border-gray-100 dark:border-gray-700">
                            <div>
                                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Modelo / Marca da Balança</label>
                                <select
                                    name="scaleProtocol"
                                    value={formData.scaleProtocol || 'urano'}
                                    onChange={handleChange}
                                    className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 text-gray-900 dark:text-gray-100 bg-white dark:bg-gray-700 border-gray-300 dark:border-gray-600"
                                >
                                    <option value="urano">Urano (POP / US 20/2 / Multiuso)</option>
                                    <option value="toledo">Toledo (Prix / PRT1)</option>
                                    <option value="filizola">Filizola (CS / BP)</option>
                                    <option value="elgin">Elgin (DP-3002)</option>
                                    <option value="generic">Genérica ASCII (COM)</option>
                                </select>
                            </div>

                            <div>
                                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Preço Padrão por Kg (R$)</label>
                                <input
                                    type="number"
                                    name="scalePricePerKg"
                                    value={formData.scalePricePerKg === undefined || formData.scalePricePerKg === null ? '' : formData.scalePricePerKg}
                                    onChange={(e) => {
                                        const val = e.target.value;
                                        setFormData({
                                            ...formData,
                                            scalePricePerKg: val === '' ? ('' as any) : parseFloat(val)
                                        });
                                    }}
                                    step="0.10"
                                    placeholder="Ex: 60.00"
                                    className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 text-gray-900 dark:text-gray-100 bg-white dark:bg-gray-700 border-gray-300 dark:border-gray-600"
                                />
                            </div>

                            <div>
                                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Velocidade Serial (Baud Rate)</label>
                                <select
                                    name="scaleBaudRate"
                                    value={formData.scaleBaudRate || 9600}
                                    onChange={(e) => setFormData({ ...formData, scaleBaudRate: Number(e.target.value) })}
                                    className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 text-gray-900 dark:text-gray-100 bg-white dark:bg-gray-700 border-gray-300 dark:border-gray-600"
                                >
                                    <option value={9600}>9600 Baud (Padrão Urano/Toledo)</option>
                                    <option value={4800}>4800 Baud</option>
                                    <option value={2400}>2400 Baud</option>
                                </select>
                            </div>

                            <div className="md:col-span-3 mt-2 flex flex-wrap items-center gap-3">
                                <button
                                    type="button"
                                    onClick={async () => {
                                        try {
                                            await requestSerialPort(formData.scaleBaudRate || 9600, true);
                                            alert('Porta serial conectada com sucesso!');
                                        } catch (err: any) {
                                            alert(`Status da Conexão: ${err.message || 'Erro ao conectar à porta serial da balança.'}`);
                                        }
                                    }}
                                    className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-bold text-xs uppercase tracking-wider transition-all flex items-center gap-2 shadow"
                                >
                                    Conectar / Selecionar Porta COM (USB Balança)
                                </button>
                            </div>
                        </div>
                    )}
                </div>

                <div className="bg-white dark:bg-gray-800 p-6 rounded-lg shadow-sm border border-gray-200 dark:border-gray-700">
                    <h3 className="text-lg font-bold mb-4 flex items-center gap-2 text-gray-900 dark:text-gray-100">
                        <DollarSign size={20} className="text-red-600 dark:text-red-500" /> Preços e Descontos
                    </h3>
                    <div className="grid grid-cols-2 gap-4">
                        <div>
                            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Preço do Combo (R$)</label>
                            <input
                                type="number"
                                name="comboPrice"
                                value={formData.comboPrice}
                                onChange={handleChange}
                                step="0.01"
                                className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-red-500 text-gray-900 dark:text-gray-100 bg-white dark:bg-gray-700 border-gray-300 dark:border-gray-600"
                            />
                        </div>
                        <div>
                            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Taxa de Entrega (R$)</label>
                            <input
                                type="number"
                                name="deliveryFee"
                                value={formData.deliveryFee || 0}
                                onChange={handleChange}
                                step="0.50"
                                className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-red-500 text-gray-900 dark:text-gray-100 bg-white dark:bg-gray-700 border-gray-300 dark:border-gray-600"
                            />
                        </div>
                        <div>
                            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Pedido Mínimo (R$)</label>
                            <input
                                type="number"
                                name="minOrderValue"
                                value={formData.minOrderValue ?? 15.00}
                                onChange={handleChange}
                                step="0.50"
                                className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-red-500 text-gray-900 dark:text-gray-100 bg-white dark:bg-gray-700 border-gray-300 dark:border-gray-600"
                            />
                        </div>
                        <div>
                            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Código de Segurança (Entregadores)</label>
                            <input
                                type="text"
                                name="courier_access_code"
                                value={formData.courier_access_code || ''}
                                onChange={handleChange}
                                placeholder="Ex: 123456"
                                maxLength={6}
                                className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-orange-500 text-gray-900 dark:text-gray-100 bg-white dark:bg-gray-700 border-gray-300 dark:border-gray-600"
                            />
                        </div>
                        <div>
                            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">PIN do Garçom (plano com PDV)</label>
                            <input
                                type="text"
                                name="garcom_pin"
                                value={(formData as any).garcom_pin || ''}
                                onChange={handleChange}
                                placeholder="Deixe vazio para desativar o acesso do garçom"
                                maxLength={20}
                                className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-orange-500 text-gray-900 dark:text-gray-100 bg-white dark:bg-gray-700 border-gray-300 dark:border-gray-600"
                            />
                            <p className="text-xs text-gray-500 mt-1">Trocar o PIN desconecta os garçons que estão logados.</p>
                        </div>
                        <div>
                            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Desconto App (%)</label>
                            <input
                                type="number"
                                name="appDiscountPercentage"
                                value={formData.appDiscountPercentage || 0}
                                onChange={handleChange}
                                className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-red-500 text-gray-900 dark:text-gray-100 bg-white dark:bg-gray-700 border-gray-300 dark:border-gray-600"
                            />
                        </div>
                        <div className="col-span-2">
                            <label className="flex items-center gap-2">
                                <input
                                    type="checkbox"
                                    name="isAppDiscountEnabled"
                                    checked={formData.isAppDiscountEnabled || false}
                                    onChange={handleCheckboxChange}
                                    className="h-4 w-4 text-red-600 focus:ring-red-500 border-gray-300 rounded"
                                />
                                <span className="text-sm font-medium text-gray-700 dark:text-gray-300">Ativar Desconto no App</span>
                            </label>
                        </div>
                    </div>
                </div>

                <div className="bg-white dark:bg-gray-800 p-6 rounded-lg shadow-sm border border-gray-200 dark:border-gray-700">
                    <h3 className="text-lg font-bold mb-4 flex items-center gap-2 text-gray-900 dark:text-gray-100">
                        <MessageSquare size={20} className="text-red-600 dark:text-red-500" /> Avaliações de Clientes
                    </h3>
                    <div className="flex items-center gap-2">
                        <input
                            type="checkbox"
                            name="isRatingEnabled"
                            checked={formData.isRatingEnabled || false}
                            onChange={handleCheckboxChange}
                            className="h-4 w-4 text-red-600 focus:ring-red-500 border-gray-300 rounded"
                        />
                        <span className="text-sm font-medium text-gray-700 dark:text-gray-300">Habilitar coleta de avaliações após o pedido</span>
                    </div>
                </div>

                <div className="bg-white dark:bg-gray-800 p-6 rounded-lg shadow-sm border border-gray-200 dark:border-gray-700">
                    <h3 className="text-lg font-bold mb-4 flex items-center gap-2 text-gray-900 dark:text-gray-100">
                        <Link size={20} className="text-red-600 dark:text-red-500" /> Links Úteis
                    </h3>
                    <div>
                        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Módulo Garçom</label>
                        <div className="flex items-center gap-2">
                            <input
                                type="text"
                                readOnly
                                value={`${window.location.origin}/waiter`}
                                className="w-full px-4 py-2 border rounded-lg bg-gray-50 dark:bg-gray-700 text-gray-500 dark:text-gray-400 border-gray-300 dark:border-gray-600"
                            />
                            <button
                                type="button"
                                onClick={() => {
                                    navigator.clipboard.writeText(`${window.location.origin}/waiter`);
                                    alert('Link copiado!');
                                }}
                                className="bg-gray-200 dark:bg-gray-600 hover:bg-gray-300 dark:hover:bg-gray-500 text-gray-800 dark:text-gray-100 px-4 py-2 rounded-lg font-bold transition-colors"
                            >
                                Copiar
                            </button>
                        </div>
                        <p className="text-xs text-gray-500 mt-1">Envie este link para seus garçons acessarem o módulo de pedidos.</p>
                    </div>
                </div>

                <div className="bg-white dark:bg-gray-800 p-6 rounded-lg shadow-sm border border-gray-200 dark:border-gray-700">
                    <h3 className="text-lg font-bold mb-4 flex items-center gap-2 text-gray-900 dark:text-gray-100">
                        <SettingsIcon size={20} className="text-red-600 dark:text-red-500" /> Status da Loja
                    </h3>
                    <div>
                        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Controle Manual (Loja Aberta/Fechada)</label>
                        <select
                            name="manualStatus"
                            value={formData.manualStatus}
                            onChange={handleChange}
                            className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-red-500 text-gray-900 dark:text-gray-100 bg-white dark:bg-gray-700 border-gray-300 dark:border-gray-600"
                        >
                            <option value="auto">Automático (Baseado no Horário)</option>
                            <option value="open">Sempre Aberto</option>
                            <option value="closed">Sempre Fechado</option>
                        </select>
                    </div>
                </div>

                {/* Numeracao de pedido -- 28/09/2026. Diario (padrao): reinicia
                    sozinho toda meia-noite. Mensal: so' zera no botao manual. */}
                <div className="bg-white dark:bg-gray-800 p-6 rounded-lg shadow-sm border border-gray-200 dark:border-gray-700">
                    <h3 className="text-lg font-bold mb-4 flex items-center gap-2 text-gray-900 dark:text-gray-100">
                        <SettingsIcon size={20} className="text-red-600 dark:text-red-500" /> Numeração dos Pedidos
                    </h3>
                    <div>
                        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                            Quando o número do pedido (#1, #2...) reinicia?
                        </label>
                        <select
                            name="orderNumberingMode"
                            value={formData.orderNumberingMode || 'diario'}
                            onChange={handleChange}
                            className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-red-500 text-gray-900 dark:text-gray-100 bg-white dark:bg-gray-700 border-gray-300 dark:border-gray-600"
                        >
                            <option value="diario">Diariamente (reinicia sozinho toda meia-noite)</option>
                            <option value="mensal">Mensalmente (só reinicia quando eu clicar em "Zerar")</option>
                        </select>
                        <p className="text-xs text-gray-500 mt-1">
                            {formData.orderNumberingMode === 'mensal'
                                ? 'A contagem NÃO reinicia sozinha — os pedidos vão acumulando até você clicar em "Zerar numeração agora".'
                                : 'A contagem reinicia sozinha toda meia-noite (horário de Brasília) — comportamento padrão.'}
                        </p>
                    </div>

                    {formData.orderNumberingMode === 'mensal' && (
                        <div className="mt-4 pt-4 border-t border-gray-100 dark:border-gray-700">
                            <button
                                type="button"
                                onClick={handleZerarNumeracao}
                                disabled={zerandoNumeracao}
                                className="px-4 py-2 bg-amber-600 hover:bg-amber-700 disabled:opacity-60 text-white rounded-lg font-bold text-sm transition-all active:scale-95"
                            >
                                {zerandoNumeracao ? 'Zerando...' : 'Zerar numeração agora'}
                            </button>
                            {numeracaoZerada && (
                                <span className="ml-3 text-sm font-bold text-green-600 dark:text-green-400">
                                    Zerado! O próximo pedido começa do #1. ✅
                                </span>
                            )}
                            <p className="text-xs text-gray-500 mt-2">
                                Use no início do mês (ou quando quiser reiniciar a contagem manualmente).
                            </p>
                        </div>
                    )}
                </div>

                <div className="bg-white dark:bg-gray-800 p-6 rounded-lg shadow-sm border border-gray-200 dark:border-gray-700">
                    <h3 className="text-lg font-bold mb-4 flex items-center gap-2 text-gray-900 dark:text-gray-100">
                        <ExternalLink size={20} className="text-red-600 dark:text-red-500" /> Webhooks
                    </h3>
                    <div className="space-y-4">
                        <div>
                            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Novo Pedido</label>
                            <input
                                type="url"
                                name="webhookNewOrderUrl"
                                value={formData.webhookNewOrderUrl || ''}
                                onChange={handleChange}
                                placeholder="https://..."
                                className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-red-500 text-gray-900 dark:text-gray-100 bg-white dark:bg-gray-700 border-gray-300 dark:border-gray-600"
                            />
                        </div>
                        <div>
                            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Em Produção</label>
                            <input
                                type="url"
                                name="webhookInProductionUrl"
                                value={formData.webhookInProductionUrl || ''}
                                onChange={handleChange}
                                placeholder="https://..."
                                className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-red-500 text-gray-900 dark:text-gray-100 bg-white dark:bg-gray-700 border-gray-300 dark:border-gray-600"
                            />
                        </div>
                        <div>
                            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Saiu para Entrega</label>
                            <input
                                type="url"
                                name="webhookOutForDeliveryUrl"
                                value={formData.webhookOutForDeliveryUrl || ''}
                                onChange={handleChange}
                                placeholder="https://..."
                                className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-red-500 text-gray-900 dark:text-gray-100 bg-white dark:bg-gray-700 border-gray-300 dark:border-gray-600"
                            />
                        </div>
                        <div>
                            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Entregue</label>
                            <input
                                type="url"
                                name="webhookArrivedAtDoorUrl"
                                value={formData.webhookArrivedAtDoorUrl || ''}
                                onChange={handleChange}
                                placeholder="https://..."
                                className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-red-500 text-gray-900 dark:text-gray-100 bg-white dark:bg-gray-700 border-gray-300 dark:border-gray-600"
                            />
                        </div>
                    </div>
                </div>

                <div className="flex justify-end">
                    <button
                        type="submit"
                        disabled={loading}
                        className="px-6 py-3 bg-red-600 dark:bg-red-700 text-white rounded-lg hover:bg-red-700 dark:hover:bg-red-800 font-bold disabled:opacity-50 transition-colors"
                    >
                        {loading ? 'Salvando...' : 'Salvar Alterações'}
                    </button>
                </div>
            </form>
        </div>
    );
};
