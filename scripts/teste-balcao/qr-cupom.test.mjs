// O QR impresso no cupom é legível? Desenha os bytes ESC/POS e lê com o mesmo leitor do motoboy.  node scripts/teste-balcao/qr-cupom.test.mjs
import esbuild from 'esbuild';
import jsQR from 'jsqr';
const r = await esbuild.build({ entryPoints: ['src/utils/qrEntrega.ts'], bundle: true, platform: 'node', format: 'cjs', write: false });
const m = { exports: {} }; new Function('module', 'exports', 'require', r.outputFiles[0].text)(m, m.exports, (await import('module')).createRequire(import.meta.url));
const { qrEscPos, linkRetirada, lerLink } = m.exports;
let ok = 0, falhas = 0; const conferir = (n, c) => { if (c) ok++; else { falhas++; console.log('FALHOU', n); } };
const token = '0123456789abcdef01234567';
for (const papel of ['58mm', '80mm']) {
    const s = qrEscPos(linkRetirada(token), papel);
    const colunas = s.charCodeAt(4) + 256 * s.charCodeAt(5), linhas = s.charCodeAt(6) + 256 * s.charCodeAt(7);
    conferir(`${papel} tamanho`, s.length === 8 + colunas * linhas && colunas * 8 <= (papel === '80mm' ? 576 : 384) && [...s].every(c => c.charCodeAt(0) < 256));
    const w = colunas * 8, img = new Uint8ClampedArray(w * linhas * 4).fill(255);
    for (let y = 0; y < linhas; y++) for (let x = 0; x < w; x++) if (s.charCodeAt(8 + y * colunas + (x >> 3)) & (0x80 >> (x & 7))) img.set([0, 0, 0, 255], (y * w + x) * 4);
    const lido = jsQR(img, w, linhas);
    conferir(`${papel} lido`, lido?.data === linkRetirada(token) && lerLink(lido.data).tipo === 'retirada');
}
conferir('QR de outra coisa é recusado', lerLink('https://pedeaki.tecx.pro/q/ABC123') === null);
console.log(`qr-cupom: ${ok} OK, ${falhas} falha(s)`);
process.exit(falhas ? 1 : 0);
