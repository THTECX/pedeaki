import React, { useState, useEffect } from 'react';
import { X } from 'lucide-react';
import { Addon, Category, TipoComplemento } from '../types';
import { chaveOpcao } from '../utils/variacoes';

interface AddonModalProps {
    isOpen: boolean;
    onClose: () => void;
    onSave: (addon: Partial<Addon>) => Promise<void>;
    initialData?: Addon;
    /** Tipo já escolhido ao criar um item novo (o filtro aberto na biblioteca). */
    tipoPadrao?: TipoComplemento;
    storeId: string;
    categories: Category[];
    /** Nomes dos tamanhos usados nos produtos da loja (grupo que define o preço), para o preço por tamanho. */
    tamanhos?: string[];
}

export const AddonModal: React.FC<AddonModalProps> = ({
    isOpen,
    onClose,
    onSave,
    initialData,
    tipoPadrao,
    storeId,
    categories,
    tamanhos = []
}) => {
    const [formData, setFormData] = useState<Partial<Addon>>({
        name: '',
        price: 0,
        isAvailable: true,
        categoryId: undefined
    });
    const [loading, setLoading] = useState(false);
    // Preço por tamanho (borda de 20 cm R$ 5, de 30 cm R$ 8...). Texto livre por linha; vazio = preço normal.
    const [porTamanho, setPorTamanho] = useState(false);
    const [precosTam, setPrecosTam] = useState<Record<string, string>>({});
    const [tamanhoNovo, setTamanhoNovo] = useState('');

    useEffect(() => {
        if (!isOpen) return;
        const mapa = initialData?.precosPorTamanho || {};
        setPorTamanho(Object.keys(mapa).length > 0);
        setPrecosTam(Object.fromEntries(Object.entries(mapa).map(([k, v]) => [k, String(v).replace('.', ',')])));
        setTamanhoNovo('');
        if (initialData) {
            setFormData(initialData);
        } else {
            setFormData({
                name: '',
                price: 0,
                isAvailable: true,
                categoryId: undefined,
                tipoComplemento: tipoPadrao
            });
        }
    }, [initialData, isOpen, tipoPadrao]);

    const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
        const { name, value } = e.target;
        setFormData(prev => ({
            ...prev,
            [name]: name === 'price' ? parseFloat(value) : name === 'categoryId' ? parseInt(value) : value
        }));
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        const mapa: Record<string, number> = {};
        if (porTamanho) {
            for (const [k, v] of Object.entries(precosTam)) {
                if (String(v).trim() === '') continue;
                const n = Number(String(v).replace(',', '.'));
                if (!Number.isFinite(n) || n < 0) { alert(`Preço inválido no tamanho "${k}".`); return; }
                mapa[chaveOpcao(k)] = Math.round(n * 100) / 100;
            }
        }
        setLoading(true);
        try {
            const tinha = Object.keys(initialData?.precosPorTamanho || {}).length > 0;
            await onSave({
                ...formData,
                // Só manda a coluna nova quando há preço por tamanho (ou quando tinha e foi tirado).
                ...(Object.keys(mapa).length || tinha ? { precosPorTamanho: Object.keys(mapa).length ? mapa : null } : { precosPorTamanho: undefined }),
                store_id: storeId
            });
            onClose();
        } catch (error) {
            console.error("Error saving addon:", error);
            alert("Erro ao salvar adicional");
        } finally {
            setLoading(false);
        }
    };

    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 overflow-y-auto">
            <div className="bg-white dark:bg-gray-800 rounded-lg w-full max-w-md p-6 relative my-8">
                <button onClick={onClose} className="absolute top-4 right-4 text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200">
                    <X size={24} />
                </button>
                <h2 className="text-xl font-bold mb-4 text-gray-900 dark:text-white">{initialData ? 'Editar Adicional' : 'Novo Adicional'}</h2>

                <form onSubmit={handleSubmit} className="space-y-4">
                    <div>
                        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Nome</label>
                        <input
                            type="text"
                            name="name"
                            value={formData.name}
                            onChange={handleChange}
                            placeholder="Ex: Limão, Gelo, Bacon Extra"
                            className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-red-500 dark:bg-gray-700 dark:border-gray-600 dark:text-white"
                            required
                        />
                    </div>

                    <div>
                        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Preço (R$)</label>
                        <input
                            type="number"
                            name="price"
                            value={formData.price}
                            onChange={handleChange}
                            step="0.01"
                            className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-red-500 dark:bg-gray-700 dark:border-gray-600 dark:text-white"
                            required
                        />
                    </div>

                    <div className="rounded-lg border border-gray-200 p-3 dark:border-gray-600">
                        <label className="flex items-center gap-2 text-sm font-medium text-gray-800 dark:text-gray-200">
                            <input type="checkbox" checked={porTamanho} onChange={e => setPorTamanho(e.target.checked)} className="h-4 w-4" />
                            Este adicional custa diferente em cada tamanho
                        </label>
                        {porTamanho && (
                            <div className="mt-2 space-y-2">
                                <p className="text-xs text-gray-500">Ex.: borda de catupiry R$ 5 na de 20 cm, R$ 8 na de 30 cm, R$ 10 na de 35 cm. Tamanho em branco usa o preço acima.</p>
                                {Array.from(new Set([...tamanhos.map(chaveOpcao), ...Object.keys(precosTam)])).map(k => (
                                    <div key={k} className="flex items-center gap-2">
                                        <span className="flex-1 text-sm text-gray-800 dark:text-gray-200">{tamanhos.find(t => chaveOpcao(t) === k) || k}</span>
                                        <span className="text-sm text-gray-500">R$</span>
                                        <input inputMode="decimal" value={precosTam[k] ?? ''} onChange={e => setPrecosTam(p => ({ ...p, [k]: e.target.value }))} placeholder={String(formData.price ?? '')}
                                            className="w-24 px-2 py-1 border rounded-lg text-right dark:bg-gray-700 dark:border-gray-600 dark:text-white" aria-label={`Preço no tamanho ${k}`} />
                                    </div>
                                ))}
                                <div className="flex gap-2">
                                    <input value={tamanhoNovo} onChange={e => setTamanhoNovo(e.target.value)} placeholder="Outro tamanho (ex.: Família)"
                                        className="flex-1 px-2 py-1 border rounded-lg text-sm dark:bg-gray-700 dark:border-gray-600 dark:text-white" />
                                    <button type="button" onClick={() => { const k = chaveOpcao(tamanhoNovo); if (k) { setPrecosTam(p => ({ ...p, [k]: p[k] ?? '' })); setTamanhoNovo(''); } }}
                                        className="px-3 py-1 rounded-lg bg-gray-200 text-sm dark:bg-gray-600 dark:text-white">Incluir</button>
                                </div>
                                <p className="text-[11px] text-gray-500">O nome tem que ser igual ao do tamanho no produto (ex.: "30 cm").</p>
                            </div>
                        )}
                    </div>

                    <div>
                        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Categoria (Opcional)</label>
                        <select
                            name="categoryId"
                            value={formData.categoryId || ''}
                            onChange={(e) => setFormData(prev => ({ ...prev, categoryId: e.target.value ? parseInt(e.target.value) : undefined }))}
                            className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-red-500 dark:bg-gray-700 dark:border-gray-600 dark:text-white"
                        >
                            <option value="">Todas as categorias</option>
                            {categories.map(cat => (
                                <option key={cat.id} value={cat.id}>{cat.name}</option>
                            ))}
                        </select>
                        <p className="text-xs text-gray-500 mt-1">Se selecionado, aparecerá apenas para itens desta categoria.</p>
                    </div>

                    <div>
                        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Tipo no cardápio</label>
                        <select
                            value={formData.tipoComplemento || ''}
                            onChange={(e) => setFormData(prev => ({ ...prev, tipoComplemento: (e.target.value || null) as any }))}
                            className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-red-500 dark:bg-gray-700 dark:border-gray-600 dark:text-white"
                            data-testid="tipo-complemento"
                        >
                            <option value="">Sem tipo (lista antiga)</option>
                            <option value="sabor">Sabor -- o cliente escolhe 1</option>
                            <option value="opcional">Opcional -- grátis, pode pular</option>
                            <option value="adicional">Adicional -- pago, pode pular</option>
                        </select>
                        <p className="text-xs text-gray-500 mt-1">
                            Produto que tiver item com tipo abre no site em passos: Sabor, depois Opcionais, depois Adicionais.
                        </p>
                    </div>

                    <div>
                        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Passos do Milkshake (antigo)</label>
                        <select
                            name="addonGroup"
                            value={formData.addonGroup || ''}
                            onChange={(e) => setFormData(prev => ({ ...prev, addonGroup: (e.target.value || undefined) as 'sabor' | 'calda' | undefined }))}
                            className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-red-500 dark:bg-gray-700 dark:border-gray-600 dark:text-white"
                        >
                            <option value="">Genérico (lista única, como sempre foi)</option>
                            <option value="sabor">Sabor</option>
                            <option value="calda">Calda</option>
                        </select>
                        <p className="text-xs text-gray-500 mt-1">
                            Marque Sabor/Calda só nos complementos do Milkshake -- o cliente escolhe 1 sabor,
                            depois 1 calda, em 2 passos. Deixe em branco para continuar como lista única.
                        </p>
                    </div>

                    <div className="flex items-center">
                        <input
                            type="checkbox"
                            id="isAvailable"
                            name="isAvailable"
                            checked={formData.isAvailable}
                            onChange={(e) => setFormData(prev => ({ ...prev, isAvailable: e.target.checked }))}
                            className="h-4 w-4 text-red-600 focus:ring-red-500 border-gray-300 rounded"
                        />
                        <label htmlFor="isAvailable" className="ml-2 block text-sm text-gray-900 dark:text-gray-300">
                            Disponível
                        </label>
                    </div>

                    <div className="flex justify-end gap-2 pt-4 border-t border-gray-100 dark:border-gray-700">
                        <button type="button" onClick={onClose} className="px-4 py-2 text-gray-600 hover:bg-gray-100 rounded-lg dark:text-gray-300 dark:hover:bg-gray-700">Cancelar</button>
                        <button type="submit" disabled={loading} className="px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 disabled:opacity-50">
                            {loading ? 'Salvando...' : 'Salvar'}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
};
