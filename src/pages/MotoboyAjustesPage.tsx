import { useState, type ChangeEvent } from 'react';
import { Navigate } from 'react-router-dom';
import { BarraDoMotoboy } from '../components/BarraDoMotoboy';
import { lerTokenMotoboy } from '../utils/motoboySessao';
import { ativarPushMotoboy, testarAvisoMotoboy } from '../services/pushMotoboy';
import { SONS, somEscolhido, escolherSom, temAudioProprio, guardarAudioProprio, tocarSom } from '../utils/somDoMotoboy';
import { querTelaLigada, definirTelaLigada, telaLigadaSuportada } from '../utils/telaLigada';

const caixa = 'rounded-xl bg-white p-3 space-y-2';
const botao = 'rounded-lg px-4 py-2.5 text-sm font-bold disabled:opacity-50 active:scale-95';

const MotoboyAjustesPage = () => {
    const token = lerTokenMotoboy();
    const [som, setSom] = useState(somEscolhido);
    const [temArquivo, setTemArquivo] = useState(temAudioProprio);
    const [tela, setTela] = useState(querTelaLigada);
    const [recado, setRecado] = useState('');
    const [testando, setTestando] = useState(false);
    if (!token) return <Navigate to="/perfil" replace />;

    const escolher = (id: string) => { escolherSom(id); setSom(id); tocarSom(id, true); };
    const escolherArquivo = async (e: ChangeEvent<HTMLInputElement>) => {
        const arquivo = e.target.files?.[0];
        e.target.value = '';
        if (!arquivo) return;
        const erro = await guardarAudioProprio(arquivo);
        if (erro) { setRecado(erro); return; }
        setRecado(''); setTemArquivo(true); setSom('arquivo'); tocarSom('arquivo', true);
    };
    const testar = async () => {
        setTestando(true); setRecado('');
        const ligou = await ativarPushMotoboy(token);
        const r = ligou.ok ? await testarAvisoMotoboy(token) : ligou;
        setTestando(false);
        setRecado(r.ok ? 'Aviso enviado. Se não tocar em alguns segundos, confira se as notificações do Pede Aki estão ligadas no celular.' : r.motivo);
    };

    return (
        <div className="min-h-screen bg-[#F3F3F1] text-[#1A1A1A] pb-24" style={{ fontFamily: '"Space Grotesk", sans-serif' }}>
            <header className="sticky top-0 z-10 bg-[#F26B1D] px-4 py-3 text-[#1F1F1F]">
                <p className="mx-auto max-w-md text-lg font-bold">Ajustes</p>
            </header>
            <main className="mx-auto max-w-md space-y-4 p-4">
                <section className={caixa}>
                    <h2 className="text-sm font-bold uppercase tracking-wide text-gray-600">Som do aviso</h2>
                    <div className="grid grid-cols-2 gap-2">
                        {SONS.map(s => (
                            <button key={s.id} onClick={() => escolher(s.id)} aria-pressed={som === s.id}
                                className={`${botao} ${som === s.id ? 'bg-[#F26B1D] text-[#1F1F1F]' : 'bg-gray-100 text-gray-800'}`}>{s.nome}</button>
                        ))}
                        {temArquivo && (
                            <button onClick={() => escolher('arquivo')} aria-pressed={som === 'arquivo'}
                                className={`${botao} ${som === 'arquivo' ? 'bg-[#F26B1D] text-[#1F1F1F]' : 'bg-gray-100 text-gray-800'}`}>Meu áudio</button>
                        )}
                    </div>
                    <label className="block cursor-pointer text-sm font-bold text-blue-700 underline">
                        {temArquivo ? 'Trocar o meu áudio' : 'Usar um áudio do meu celular'}
                        <input type="file" accept="audio/*" onChange={escolherArquivo} className="sr-only" />
                    </label>
                    <p className="text-xs text-gray-500">Toca com o Pede Aki aberto ou minimizado. Com o app fechado, o celular usa o som dele.</p>
                </section>

                <section className={caixa}>
                    <h2 className="text-sm font-bold uppercase tracking-wide text-gray-600">Aviso de coleta</h2>
                    <button onClick={testar} disabled={testando} className={`${botao} w-full bg-[#1F1F1F] text-white`}>{testando ? 'Enviando...' : 'Testar aviso'}</button>
                    <p className="text-xs text-gray-500">Manda um aviso de teste para este celular. Enquanto uma coleta não for aceita, o aviso se repete.</p>
                </section>

                <section className={caixa}>
                    <label className="flex items-center justify-between gap-3">
                        <span className="text-sm font-bold">Manter a tela ligada</span>
                        <input type="checkbox" className="h-6 w-6 accent-[#F26B1D]" checked={tela} disabled={!telaLigadaSuportada()}
                            onChange={e => { definirTelaLigada(e.target.checked); setTela(e.target.checked); }} />
                    </label>
                    <p className="text-xs text-gray-500">{telaLigadaSuportada() ? 'Bom para quem deixa o celular preso na moto. Gasta mais bateria.' : 'Este celular não permite manter a tela ligada pelo app.'}</p>
                </section>

                {recado && <p role="status" className="rounded-lg bg-yellow-100 p-3 text-sm text-yellow-900">{recado}</p>}
            </main>
            <BarraDoMotoboy ativo="ajustes" />
        </div>
    );
};

export default MotoboyAjustesPage;
