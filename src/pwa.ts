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
