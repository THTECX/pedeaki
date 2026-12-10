import { useEffect, useState } from 'react';
import QRCode from 'qrcode';

export const QrImagem = ({ texto, tamanho = 220 }: { texto: string; tamanho?: number }) => {
    const [src, setSrc] = useState('');
    useEffect(() => { let vivo = true; QRCode.toDataURL(texto, { width: tamanho * 2, margin: 2 }).then(u => { if (vivo) setSrc(u); }); return () => { vivo = false; }; }, [texto, tamanho]);
    return src ? <img src={src} alt="QR Code" width={tamanho} height={tamanho} className="mx-auto rounded-lg bg-white" /> : null;
};
