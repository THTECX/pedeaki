// Teste do vigia de impressao sem gastar papel:  node impressora/teste.cjs [win7|win10]
// Abre o exe em modo --teste noutra porta, com dados numa pasta temporaria, e confere todas as rotas.
const { spawn, execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const net = require('net');
const http = require('http');
const path = require('path');

const raiz = path.join(__dirname, '..');
const alvo = process.argv[2] === 'win7' ? 'win7' : 'win10';
const PORTA = alvo === 'win7' ? 5078 : 5077;
const PASTA = fs.mkdtempSync(path.join(os.tmpdir(), 'vigia-'));
const EXE = path.join(PASTA, 'ImpressoraPedeaki.exe');
const ORIGEM = 'https://pedeaki.tecx.pro';
const dormir = ms => new Promise(r => setTimeout(r, ms));
let ok = 0, falhas = 0;
const conferir = (nome, cond, extra) => { if (cond) ok++; else { falhas++; console.log('FALHOU: ' + nome, extra === undefined ? '' : JSON.stringify(extra)); } };

function pedir(metodo, caminho, corpo, cab = {}) {
    return new Promise((resolve, reject) => {
        const dados = corpo === undefined ? null : Buffer.from(typeof corpo === 'string' ? corpo : JSON.stringify(corpo), 'utf8');
        const headers = { Origin: ORIGEM, ...cab };
        if (headers.Origin === null) delete headers.Origin;
        if (dados) headers['Content-Length'] = dados.length;
        const req = http.request({ host: '127.0.0.1', port: PORTA, method: metodo, path: caminho, headers, agent: false, timeout: 40000 }, res => {
            let t = ''; res.setEncoding('utf8'); res.on('data', c => t += c);
            res.on('end', () => { let j = null; try { j = JSON.parse(t); } catch { } resolve({ status: res.statusCode, j, t, h: res.headers }); });
        });
        req.on('error', reject);
        req.on('timeout', () => req.destroy(new Error('timeout')));
        if (dados) req.write(dados);
        req.end();
    });
}
async function esperarVersao(v, ms = 45000) {
    const fim = Date.now() + ms;
    while (Date.now() < fim) {
        try { const r = await pedir('GET', '/health'); if (r.j && (!v || r.j.version === v)) return r.j; } catch { }
        await dormir(500);
    }
    return null;
}

// compila uma variante do fonte (para testar atualizacao) e assina com a chave de verdade
function compilar(versao, mexer, destino) {
    let fonte = fs.readFileSync(path.join(__dirname, 'ImpressoraPedeaki.cs'), 'utf8').replace(/VERSAO = "[0-9.]+"/, `VERSAO = "${versao}"`);
    if (mexer) fonte = mexer(fonte);
    const cs = destino + '.cs';
    fs.writeFileSync(cs, fonte);
    const csc = path.join(process.env.WINDIR, 'Microsoft.NET', 'Framework', alvo === 'win7' ? 'v3.5' : 'v4.0.30319', 'csc.exe');
    execFileSync(csc, ['-nologo', '-target:winexe', alvo === 'win7' ? '-define:NET35' : '-define:NET4', '-out:' + destino,
        '-r:System.dll', '-r:System.Drawing.dll', '-r:System.Windows.Forms.dll', cs], { stdio: 'pipe' });
    const assinar = `$r=New-Object System.Security.Cryptography.RSACryptoServiceProvider((New-Object System.Security.Cryptography.CspParameters(24)));$r.PersistKeyInCsp=$false;$r.FromXmlString([IO.File]::ReadAllText("$env:USERPROFILE\\PedeakiChaves\\vigia-chave-privada.xml"));[Convert]::ToBase64String($r.SignData([IO.File]::ReadAllBytes($env:ALVO),[System.Security.Cryptography.CryptoConfig]::MapNameToOID('SHA256')))`;
    const assinatura = execFileSync('powershell', ['-NoProfile', '-Command', assinar], { env: { ...process.env, ALVO: destino } }).toString().trim();
    return { content_b64: fs.readFileSync(destino).toString('base64'), assinatura_b64: assinatura };
}

(async () => {
    fs.copyFileSync(path.join(raiz, 'public', 'agente-impressora', alvo === 'win7' ? 'ImpressoraPedeaki-Win7.exe' : 'ImpressoraPedeaki.exe'), EXE);
    const recebido = [];
    const impressoraRede = net.createServer(s => { const p = []; s.on('data', d => p.push(d)); s.on('end', () => recebido.push(Buffer.concat(p))); });
    await new Promise(r => impressoraRede.listen(0, '127.0.0.1', r));
    const portaRede = impressoraRede.address().port;

    spawn(EXE, ['--teste', '--porta=' + PORTA, '--pasta=' + PASTA], { detached: true, stdio: 'ignore' }).unref();
    const saude = await esperarVersao(null, 15000);
    conferir('ligou', saude && saude.status === 'online' && saude.variante === alvo, saude);
    if (!saude) return fim();
    const VERSAO = saude.version;

    // seguranca
    let r = await pedir('GET', '/health');
    conferir('CORS devolve a origem permitida', r.h['access-control-allow-origin'] === ORIGEM, r.h);
    r = await pedir('POST', '/print', { content: 'x' }, { Origin: 'https://site-ruim.com' });
    conferir('pagina estranha nao imprime', r.status === 403 && !r.h['access-control-allow-origin'], r.status);
    r = await pedir('GET', '/log', undefined, { Origin: 'https://pedeaki.tecx.pro.site-ruim.com' });
    conferir('origem parecida e recusada', r.status === 403, r.status);
    r = await pedir('GET', '/status', undefined, { Host: 'atacante.com:' + PORTA });
    conferir('host estranho e recusado (rebinding)', r.status === 403, r.status);
    r = await pedir('POST', '/print', { content: 'x' }, { Origin: 'null' });
    conferir('origem null e recusada', r.status === 403, r.status);
    r = await pedir('OPTIONS', '/print', undefined, { 'Access-Control-Request-Private-Network': 'true' });
    conferir('preflight 204 com PNA', r.status === 204 && r.h['access-control-allow-private-network'] === 'true', r.status);
    r = await pedir('POST', '/encerrar', undefined);
    conferir('pagina nao consegue encerrar', r.status === 403, r.status);

    // impressoras
    r = await pedir('GET', '/printers');
    conferir('lista impressoras', r.status === 200 && Array.isArray(r.j), r.t);
    console.log('  impressoras deste PC: ' + (r.j || []).map(i => i.Name + (i.IsDefault ? ' (padrao)' : '') + (i.Offline ? ' [offline]' : '')).join(', '));
    r = await pedir('POST', '/extras', { texto: 'linha errada' });
    conferir('cadastro invalido recusado', r.status === 400, r.t);
    const arquivo = path.join(PASTA, 'papel.bin');
    r = await pedir('POST', '/extras', { texto: `# comentario\nCozinha = tcp:127.0.0.1:${portaRede}\nPapel = arquivo:${arquivo}\nDesligada = tcp:127.0.0.1:1\n` });
    conferir('cadastro de impressora de rede', r.status === 200, r.t);
    r = await pedir('GET', '/printers');
    conferir('extras aparecem na lista', r.j.some(i => i.Name === 'Cozinha' && i.Extra), r.j);

    // impressao
    const texto = '\x1b\x40CAFÉ COM PÃO é ç\n\x1d\x56\x42\x00';
    r = await pedir('POST', '/print', { content: texto, printer_name: 'cozinha', job_id: 'a1' });
    await dormir(300);
    conferir('imprime na rede', r.status === 200 && r.j.impressora === 'Cozinha', r.t);
    conferir('bytes chegam iguais (latin1 e ESC/POS)', recebido.length === 1 && recebido[0].equals(Buffer.from(texto, 'latin1')), recebido[0] && recebido[0].toString('hex'));
    r = await pedir('POST', '/print', { content: texto, printer_name: 'Cozinha', job_id: 'a1' });
    await dormir(300);
    conferir('mesmo job_id nao sai de novo', r.status === 200 && r.j.repetido === true && recebido.length === 1, r.t);
    const bruto = Buffer.from([27, 64, 0, 1, 2, 255, 200, 10]);
    r = await pedir('POST', '/print', { content_b64: bruto.toString('base64'), printer_name: 'Papel', copies: 2 });
    conferir('bytes puros (logo/QR no futuro) e 2 copias', r.status === 200 && fs.readFileSync(arquivo).equals(Buffer.concat([bruto, bruto])), r.t);
    r = await pedir('POST', '/print', { content: 'x', printer_name: 'Nao Existe' });
    conferir('impressora inexistente da erro', r.status === 500 && r.j.codigo === 'impressora_nao_encontrada', r.t);
    r = await pedir('POST', '/print', { content: 'x', printer_name: 'Desligada', job_id: 'b1' });
    conferir('impressora desligada da erro', r.status === 500 && r.j.codigo === 'nao_imprimiu', r.t);
    r = await pedir('POST', '/print', { content: 'x', printer_name: 'Desligada', job_id: 'b1' });
    conferir('falha nao marca como impresso (tenta de novo)', r.status === 500, r.t);
    r = await pedir('POST', '/print', { printer_name: 'Papel' });
    conferir('sem content = 400', r.status === 400, r.t);
    const antes = fs.statSync(arquivo).size;
    const varios = await Promise.all(Array.from({ length: 20 }, (_, i) => pedir('POST', '/print', { content: `cupom ${i}\n`, printer_name: 'Papel', job_id: 'v' + i })));
    conferir('20 cupons ao mesmo tempo', varios.every(x => x.status === 200) && fs.statSync(arquivo).size > antes, varios.map(x => x.status));
    const iguais = await Promise.all(Array.from({ length: 5 }, () => pedir('POST', '/print', { content: 'UNICO\n', printer_name: 'Papel', job_id: 'mesmo' })));
    conferir('5 envios iguais juntos saem 1 vez', iguais.every(x => x.status === 200) && fs.readFileSync(arquivo, 'latin1').split('UNICO').length === 2);

    // painel
    r = await pedir('POST', '/vincular', { loja_id: 'abc', loja_nome: 'Casa "do" Luís' });
    r = await pedir('GET', '/status');
    conferir('status com loja, erros e impressoras', r.j && r.j.loja_nome === 'Casa "do" Luís' && r.j.erros.length > 0 && r.j.impressoras.length > 0, r.t);
    r = await pedir('POST', '/config', { confirmar: false, espera: 15 });
    conferir('config pelo painel', r.j && r.j.confirmar === false && r.j.espera === 15, r.t);
    r = await pedir('POST', '/comando', { tipo: 'teste', impressora: 'Papel' });
    conferir('comando teste', r.status === 200, r.t);
    r = await pedir('POST', '/comando', { tipo: 'formatar_o_pc' });
    conferir('comando fora da lista e recusado', r.status === 400, r.t);
    r = await pedir('GET', '/log');
    conferir('log pelo painel', r.j && r.j.linhas.length > 3, r.t);

    // lixo na porta nao derruba
    await new Promise(res => { const s = net.connect(PORTA, '127.0.0.1', () => { s.end('LIXO\r\n\r\n'); }); s.on('close', res); s.on('error', res); s.resume(); });
    await new Promise(res => { const s = net.connect(PORTA, '127.0.0.1', () => { s.write('POST /print HTTP/1.1\r\nHost: 127.0.0.1:' + PORTA + '\r\nContent-Length: 500\r\n\r\n{"content":"meio'); setTimeout(() => { s.destroy(); res(); }, 300); }); });
    r = await pedir('GET', '/health');
    conferir('continua de pe depois de lixo e pedido cortado', r.status === 200);

    // atualizacao
    const nova = compilar('1.0.1', null, path.join(PASTA, 'n101.exe'));
    r = await pedir('POST', '/atualizar', { ...nova, assinatura_b64: Buffer.alloc(256, 7).toString('base64') });
    conferir('assinatura falsa recusada', r.status === 403, r.t);
    const alterado = Buffer.from(nova.content_b64, 'base64'); alterado[alterado.length - 10] ^= 1;
    r = await pedir('POST', '/atualizar', { content_b64: alterado.toString('base64'), assinatura_b64: nova.assinatura_b64 });
    conferir('arquivo mexido recusado', r.status === 403, r.t);
    r = await pedir('POST', '/atualizar', compilar(VERSAO, null, path.join(PASTA, 'mesma.exe')));
    conferir('mesma versao recusada', r.status === 409, r.t);
    r = await pedir('POST', '/atualizar', nova);
    conferir('versao nova aceita', r.status === 200, r.t);
    let h = await esperarVersao('1.0.1');
    conferir('trocou sozinho para 1.0.1', !!h, h);
    await dormir(4000);

    const quebrada = compilar('1.0.2', f => f.replace('static void Main(string[] args)\r\n        {', 'static void Main(string[] args)\r\n        {\r\n            return;').replace('static void Main(string[] args)\n        {', 'static void Main(string[] args)\n        {\n            return;'), path.join(PASTA, 'n102.exe'));
    r = await pedir('POST', '/atualizar', quebrada);
    conferir('versao defeituosa assinada e aceita para troca', r.status === 200, r.t);
    await dormir(40000);
    h = await esperarVersao('1.0.1', 20000);
    conferir('voltou sozinho para 1.0.1', !!h, h);
    r = await pedir('GET', '/log');
    conferir('log conta a volta', r.j.linhas.some(l => l.includes('voltando para 1.0.1')), r.j.linhas.slice(-5));
    r = await pedir('GET', '/status');
    conferir('configuracao sobreviveu a atualizacao', r.j.loja_id === 'abc' && r.j.confirmar === false, r.t);

    fim();
    async function dummy() { }
    function fim() {
        pedir('POST', '/encerrar', undefined, { Origin: null }).catch(() => { }).then(async () => {
            await dormir(1500);
            impressoraRede.close();
            console.log(`[${alvo}] ${ok} OK, ${falhas} falha(s). Pasta: ${PASTA}`);
            process.exit(falhas ? 1 : 0);
        });
    }
})();
