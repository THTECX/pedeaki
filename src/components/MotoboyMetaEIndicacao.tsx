import React, { useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { Trophy, Share2, Copy, Check } from 'lucide-react';
import { metaDaSemana, NIVEIS } from '../utils/niveisMotoboy';
import { linkDeIndicacao, mensagemDeIndicacao } from '../utils/indicacao';

/**
 * Perfil do motoboy: meta da semana (níveis) e código pessoal de indicação (etapa 1, 02/12/2026).
 * A meta é selo e motivação por enquanto. A indicação só conta clientes novos; o bônus em dinheiro vem depois.
 */
export const MetaDaSemana: React.FC<{ entregas: number }> = ({ entregas }) => {
    const m = metaDaSemana(entregas);
    return (
        <section className="rounded-xl bg-white p-4 space-y-2" aria-label="Meta da semana">
            <div className="flex items-center gap-2">
                <Trophy size={20} style={{ color: m.atual?.cor || '#9CA3AF' }} />
                <p className="flex-1 text-sm font-bold">Meta da semana</p>
                <p className="text-xs font-bold" style={{ color: m.atual?.cor || '#6B7280' }}>{m.atual ? `Nível ${m.atual.nome}` : 'Sem nível ainda'}</p>
            </div>
            <div className="h-3 overflow-hidden rounded-full bg-gray-200" role="progressbar" aria-valuenow={m.progresso} aria-valuemin={0} aria-valuemax={100}>
                <div className="h-full rounded-full bg-[#F26B1D] transition-all" style={{ width: `${m.progresso}%` }} />
            </div>
            <p className="text-sm text-gray-700">
                <b>{entregas}</b> entrega(s) nesta semana.{' '}
                {m.proximo ? <>Faltam <b>{m.faltam}</b> para o nível {m.proximo.nome}.</> : 'Você chegou ao nível mais alto. Parabéns!'}
            </p>
            <p className="text-[11px] text-gray-500">
                {NIVEIS.map(n => `${n.nome} ${n.entregas}`).join(' · ')} entregas. A semana vai de segunda a domingo.
            </p>
        </section>
    );
};

export const CartaoDeIndicacao: React.FC<{ codigo: string; nome: string; indicados: number }> = ({ codigo, nome, indicados }) => {
    const [copiou, setCopiou] = useState(false);
    const link = linkDeIndicacao(codigo);
    const mensagem = mensagemDeIndicacao(codigo, nome);
    const copiar = async () => {
        try { await navigator.clipboard.writeText(mensagem); setCopiou(true); setTimeout(() => setCopiou(false), 2000); }
        catch { window.prompt('Copie a mensagem:', mensagem); }
    };
    return (
        <section className="rounded-xl bg-white p-4 space-y-3" aria-label="Seu código de indicação">
            <div className="flex items-center gap-2">
                <Share2 size={20} className="text-[#F26B1D]" />
                <p className="flex-1 text-sm font-bold">Seu código</p>
                <p className="text-xs text-gray-500">{indicados} cliente(s) novo(s) indicado(s)</p>
            </div>
            <div className="flex items-center gap-4">
                <div className="shrink-0 rounded-lg border border-gray-200 bg-white p-2"><QRCodeSVG value={link} size={96} /></div>
                <div className="min-w-0">
                    <p className="text-2xl font-black tracking-widest text-[#1F1F1F]">{codigo}</p>
                    <p className="break-all text-[11px] text-gray-500">{link}</p>
                </div>
            </div>
            <p className="text-sm text-gray-700">Mostre o QR para o cliente ou mande o link. Todo cliente novo que pedir pelo seu link fica registrado no seu nome.</p>
            <div className="flex gap-2">
                <a href={`https://wa.me/?text=${encodeURIComponent(mensagem)}`} target="_blank" rel="noreferrer"
                    className="flex-1 rounded-xl bg-[#1F1F1F] p-3 text-center text-sm font-bold text-white">Mandar no WhatsApp</a>
                <button onClick={copiar} className="flex items-center justify-center gap-2 rounded-xl bg-gray-100 px-4 py-3 text-sm font-bold text-gray-800">
                    {copiou ? <><Check size={16} />Copiado</> : <><Copy size={16} />Copiar</>}
                </button>
            </div>
        </section>
    );
};
