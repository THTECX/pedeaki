/**
 * Som do aviso do motoboy, só do Pede Aki. Vale com o aplicativo aberto ou minimizado; com ele fechado quem toca é o
 * celular (o navegador não deixa escolher). Os sons são gerados aqui, sem arquivo; ele também pode usar um áudio dele.
 * A escolha fica no aparelho.
 */
export const SONS = [
    { id: 'campainha', nome: 'Campainha' },
    { id: 'sirene', nome: 'Sirene' },
    { id: 'buzina', nome: 'Buzina' },
    { id: 'telefone', nome: 'Telefone' },
    { id: 'apito', nome: 'Apito curto' },
] as const;

const ESCOLHA = 'pedeaki_motoboy_som';
const ARQUIVO = 'pedeaki_motoboy_audio';
export const LIMITE_DO_AUDIO = 700 * 1024;

// [frequencia, quando comeca (s), duracao (s), forma da onda]
type Nota = [number, number, number, OscillatorType];
const repetir = (vezes: number, passo: number, notas: Nota[]): Nota[] =>
    Array.from({ length: vezes }, (_, i) => notas.map(([f, t, d, o]) => [f, t + i * passo, d, o] as Nota)).flat();

const MELODIAS: Record<string, Nota[]> = {
    campainha: repetir(3, 0.7, [[988, 0, 0.25, 'sine'], [784, 0.27, 0.35, 'sine']]),
    sirene: repetir(4, 0.6, [[650, 0, 0.3, 'sawtooth'], [950, 0.3, 0.3, 'sawtooth']]),
    buzina: repetir(3, 0.55, [[311, 0, 0.4, 'square'], [370, 0, 0.4, 'square']]),
    telefone: repetir(2, 1.2, repetir(6, 0.1, [[1200, 0, 0.05, 'square'], [900, 0.05, 0.05, 'square']])),
    apito: [[880, 0, 0.18, 'sine'], [1100, 0.25, 0.18, 'sine'], [880, 0.5, 0.18, 'sine']],
};

const ler = (chave: string) => { try { return localStorage.getItem(chave); } catch { return null; } };

export const somEscolhido = (): string => {
    const s = ler(ESCOLHA);
    if (s === 'arquivo') return ler(ARQUIVO) ? 'arquivo' : 'campainha';
    return s && MELODIAS[s] ? s : 'campainha';
};
export const escolherSom = (id: string) => { try { localStorage.setItem(ESCOLHA, id); } catch { /* sem armazenamento */ } };
export const temAudioProprio = () => !!ler(ARQUIVO);

/** Guarda o áudio do motoboy no aparelho. Devolve o motivo quando não dá. */
export const guardarAudioProprio = (arquivo: File): Promise<string | null> => new Promise(resolver => {
    if (!arquivo.type.startsWith('audio/')) { resolver('Escolha um arquivo de áudio.'); return; }
    if (arquivo.size > LIMITE_DO_AUDIO) { resolver('Áudio grande demais. Use um de até 700 KB (poucos segundos).'); return; }
    const leitor = new FileReader();
    leitor.onerror = () => resolver('Não foi possível ler o arquivo.');
    leitor.onload = () => {
        try { localStorage.setItem(ARQUIVO, String(leitor.result)); escolherSom('arquivo'); resolver(null); }
        catch { resolver('Não há espaço no aparelho para guardar esse áudio.'); }
    };
    leitor.readAsDataURL(arquivo);
});

let contexto: AudioContext | null = null;
const abrirContexto = () => {
    const Classe = window.AudioContext || (window as any).webkitAudioContext;
    if (!Classe) return null;
    contexto = contexto || new Classe();
    if (contexto!.state === 'suspended') void contexto!.resume();
    return contexto;
};

/** Chamar num toque na tela: o navegador só deixa tocar sozinho depois que a pessoa interagiu. */
export const liberarSom = () => { try { abrirContexto(); } catch { /* sem audio */ } };

let ultimo = 0;
/** Toca o som escolhido. Dois avisos colados (aviso do celular e atualização da tela) tocam uma vez só. */
export const tocarSom = (id: string = somEscolhido(), forcar = false) => {
    const agora = Date.now();
    if (!forcar && agora - ultimo < 4000) return;
    ultimo = agora;
    try { navigator.vibrate?.([400, 150, 400, 150, 400]); } catch { /* tudo bem */ }
    try {
        if (id === 'arquivo') {
            const dados = ler(ARQUIVO);
            if (dados) { void new Audio(dados).play()?.catch(() => { /* bloqueado ate o primeiro toque */ }); return; }
        }
        const ctx = abrirContexto();
        if (!ctx) return;
        (MELODIAS[id] || MELODIAS.campainha).forEach(([freq, quando, dura, onda]) => {
            const o = ctx.createOscillator(); const g = ctx.createGain();
            o.type = onda; o.frequency.value = freq; o.connect(g); g.connect(ctx.destination);
            g.gain.value = onda === 'sine' ? 0.5 : 0.25;
            o.start(ctx.currentTime + quando); o.stop(ctx.currentTime + quando + dura);
        });
    } catch { /* sem audio: a tela avisa */ }
};
