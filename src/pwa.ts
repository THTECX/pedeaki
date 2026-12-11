import { registerSW } from 'virtual:pwa-register'

// Atualização do app instalado.
// Cliente: aplica a versão nova na hora (como sempre foi).
// Painel do lojista: NUNCA recarrega sozinho no meio de um pedido; avisa na tela (AvisoVersaoNova) e o
// lojista toca para atualizar, ou o painel atualiza quando fica parado.

type Aplicar = () => void
let aplicar: Aplicar | null = null
const ouvintes = new Set<(a: Aplicar) => void>()

export function assinarVersaoNova(f: (a: Aplicar) => void) {
  ouvintes.add(f)
  if (aplicar) f(aplicar)
  return () => { ouvintes.delete(f) }
}

const noPainel = () => /\/(admin|garcom)\/?$/.test(window.location.pathname)

const dormir = (ms: number) => new Promise<void>(r => setTimeout(r, ms))

// Um arquivo da versão antiga não existe mais no site (houve publicação). Recarregar só não resolve: o aparelho
// continuaria servindo a versão guardada, que pede o mesmo arquivo. Aqui a versão nova assume antes de recarregar.
export async function atualizarEReiniciar() {
  try {
    const registro = await navigator.serviceWorker?.getRegistration()
    if (registro) {
      await Promise.race([registro.update(), dormir(5000)])
      const novo = registro.installing
      if (novo) await Promise.race([new Promise<void>(r => novo.addEventListener('statechange', () => { if (novo.state !== 'installing') r() })), dormir(15000)])
      if (registro.waiting) {
        const trocou = new Promise<void>(r => navigator.serviceWorker.addEventListener('controllerchange', () => r(), { once: true }))
        registro.waiting.postMessage({ type: 'SKIP_WAITING' })
        await Promise.race([trocou, dormir(4000)])
      }
    }
  } catch { /* sem internet ou sem service worker: recarrega assim mesmo */ }
  window.location.reload()
}

export const ehArquivoDeVersaoAntiga = (erro: unknown) =>
  /dynamically imported module|Importing a module script failed|Unable to preload|ChunkLoadError/i.test(String((erro as Error)?.message || erro))

/** Tenta sozinho uma vez por minuto, para não entrar em ciclo quando o problema é a internet. */
export function recuperarDeVersaoAntiga() {
  try {
    const ultimo = Number(sessionStorage.getItem('pedeaki_recarregou_em') || 0)
    if (Date.now() - ultimo < 60000) return
    sessionStorage.setItem('pedeaki_recarregou_em', String(Date.now()))
  } catch { /* sem armazenamento: tenta mesmo assim */ }
  void atualizarEReiniciar()
}

export function registerPWA() {
  if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
    const atualizar = registerSW({
      onNeedRefresh() {
        if (!noPainel()) { atualizar(true); return }
        aplicar = () => { atualizar(true) }
        ouvintes.forEach(f => f(aplicar!))
      },
      onRegistered(registro?: ServiceWorkerRegistration) {
        // o painel fica aberto o dia inteiro: sem isto ele só procuraria versão nova ao ser reaberto
        if (registro) setInterval(() => { registro.update().catch(() => {}) }, 15 * 60 * 1000)
      },
      onOfflineReady() {
        console.log('Aplicativo pronto para trabalhar offline.');
      },
    })
  }
}
