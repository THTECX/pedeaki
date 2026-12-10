import { useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';

/** Câmera em tela cheia que lê um QR. Funciona no Android e no iPhone, dentro do app instalado. */
export const LeitorQr = ({ onLer, onFechar }: { onLer: (texto: string) => void; onFechar: () => void }) => {
    const video = useRef<HTMLVideoElement>(null);
    const [erro, setErro] = useState('');
    const avisar = useRef(onLer);
    avisar.current = onLer;
    useEffect(() => {
        let fluxo: MediaStream | null = null, timer: ReturnType<typeof setTimeout>, parado = false;
        const tela = document.createElement('canvas');
        const ler = () => {
            if (parado) return;
            const v = video.current;
            if (v && v.videoWidth) {
                const largura = Math.min(640, v.videoWidth), altura = Math.round(v.videoHeight * largura / v.videoWidth);
                tela.width = largura; tela.height = altura;
                const ctx = tela.getContext('2d', { willReadFrequently: true });
                if (ctx) {
                    ctx.drawImage(v, 0, 0, largura, altura);
                    const achou = jsQR(ctx.getImageData(0, 0, largura, altura).data, largura, altura, { inversionAttempts: 'dontInvert' });
                    if (achou?.data) { parado = true; avisar.current(achou.data); return; }
                }
            }
            timer = setTimeout(ler, 200);
        };
        if (!navigator.mediaDevices?.getUserMedia) setErro('Este aparelho não deixa o site usar a câmera.');
        else navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false })
            .then(async s => {
                if (parado) { s.getTracks().forEach(t => t.stop()); return; }
                fluxo = s;
                if (video.current) { video.current.srcObject = s; await video.current.play().catch(() => { /* o autoPlay cuida */ }); }
                ler();
            })
            .catch(() => setErro('Não consegui abrir a câmera. Libere a câmera para este site, ou use o botão ou o código.'));
        return () => { parado = true; clearTimeout(timer); fluxo?.getTracks().forEach(t => t.stop()); };
    }, []);
    return (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-4 bg-black p-4 text-white">
            {erro ? <p className="max-w-xs text-center text-sm">{erro}</p> : (
                <>
                    <p className="text-sm font-bold">Aponte a câmera para o QR</p>
                    <video ref={video} autoPlay muted playsInline className="max-h-[70vh] w-full max-w-md rounded-xl object-cover" />
                </>
            )}
            <button onClick={onFechar} className="rounded-lg bg-white px-6 py-2.5 text-sm font-bold text-gray-900">Fechar</button>
        </div>
    );
};
