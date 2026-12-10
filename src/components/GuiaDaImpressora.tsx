import { useEffect, useState } from 'react';
import { CheckCircle2, Download, X } from 'lucide-react';
import { arquivoDoVigia, consultarVigia } from '../services/agenteImpressao';

/**
 * Passo a passo que abre ao baixar a Impressora Pede Aki. O navegador não pode executar o programa por conta própria,
 * então a tela mostra onde clicar e fica esperando o vigia ligar para confirmar sozinha.
 */
const Passo = ({ n, titulo, children }: { n: number; titulo: string; children: React.ReactNode }) => (
    <li className="flex gap-3">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-orange-600 text-sm font-black text-white">{n}</span>
        <div className="min-w-0 flex-1 space-y-1.5"><p className="font-bold">{titulo}</p>{children}</div>
    </li>
);

export const GuiaDaImpressora = ({ onFechar }: { onFechar: () => void }) => {
    const [ligou, setLigou] = useState(false);
    useEffect(() => {
        let vivo = true, t: ReturnType<typeof setTimeout>;
        // uma conferência de cada vez: com o Chrome perguntando a permissão, o pedido fica parado esperando a resposta
        const conferir = async () => {
            const e = await consultarVigia();
            if (!vivo) return;
            if (e.situacao === 'ligado' && e.ehVigia) {
                setLigou(true);
                window.dispatchEvent(new Event('pedeaki-conferir-vigia')); // o painel vincula a loja na hora
                return;
            }
            t = setTimeout(conferir, 3000);
        };
        t = setTimeout(conferir, 3000);
        return () => { vivo = false; clearTimeout(t); };
    }, []);

    return (
        <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true" aria-label="Como instalar a impressora">
            <div className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-5 text-gray-900">
                <div className="mb-3 flex items-start justify-between gap-3">
                    <h3 className="text-lg font-black">Instalar a Impressora Pede Aki</h3>
                    <button type="button" onClick={onFechar} aria-label="Fechar" className="p-1 text-gray-500"><X size={20} /></button>
                </div>

                <ol className="space-y-4 text-sm">
                    <Passo n={1} titulo="Abra o arquivo que baixou">
                        <p>No Chrome, ele aparece no canto de cima, à direita. Clique no nome do arquivo.</p>
                        <div className="flex items-center justify-end gap-2 rounded-lg border bg-gray-100 p-2">
                            <span className="flex items-center gap-2 rounded-md border-2 border-orange-500 bg-white px-2 py-1 text-xs"><Download size={14} /> ImpressoraPedeaki.exe</span>
                        </div>
                        <p className="text-xs text-gray-500">Se o Chrome perguntar, escolha "Manter".</p>
                    </Passo>
                    <Passo n={2} titulo="Se aparecer uma tela azul do Windows">
                        <div className="rounded-lg bg-[#0063B1] p-3 text-white">
                            <p className="text-sm font-bold">O Windows protegeu o computador</p>
                            <p className="mt-1 text-xs"><span className="rounded border-2 border-yellow-300 px-1 underline">Mais informações</span></p>
                            <p className="mt-2 text-right text-xs"><span className="rounded border-2 border-yellow-300 bg-white/20 px-2 py-0.5">Executar assim mesmo</span></p>
                        </div>
                        <p className="text-xs text-gray-500">Clique primeiro em "Mais informações" e depois em "Executar assim mesmo".</p>
                    </Passo>
                    <Passo n={3} titulo="Se o Chrome pedir acesso a este computador">
                        <p>Clique em "Permitir". É assim que o painel conversa com a impressora.</p>
                    </Passo>
                </ol>

                {ligou ? (
                    <div className="mt-4 space-y-3 rounded-xl bg-green-50 p-4 text-center">
                        <CheckCircle2 size={34} className="mx-auto text-green-600" />
                        <p className="font-black text-green-800">Impressora instalada!</p>
                        <p className="text-sm text-green-900">Ela já liga junto com o computador. Faça um teste de impressão no quadro logo abaixo.</p>
                        <button type="button" onClick={onFechar} className="w-full rounded-lg bg-green-600 py-2.5 font-bold text-white">Pronto</button>
                    </div>
                ) : (
                    <div className="mt-4 space-y-2 rounded-xl bg-orange-50 p-3 text-center text-sm">
                        <p className="animate-pulse font-bold text-orange-800">Esperando a impressora ligar...</p>
                        <p className="text-xs text-orange-900">Quando ela ligar, esta tela avisa sozinha.</p>
                        <a href={arquivoDoVigia()} download className="inline-block text-xs font-bold text-orange-700 underline">Não baixou? Baixar de novo</a>
                    </div>
                )}
            </div>
        </div>
    );
};
