import { Order, CashSummary } from '../types';
import { estacaoDeveImprimir, aplicarEstacao, estacaoAtiva } from './estacaoService';
import { nomeDaLoja, MARCA } from './marcaService';
import { memoriaDasVias } from './viasImpressas';
import { consultarVigia, urlDeImpressao } from './agenteImpressao';
import { qrEscPos, linkRetirada } from '../utils/qrEntrega';

class PrinterService {
  private static processedOrderIds = new Set<string>();
  
  // Cache for performance
  /** Nome da impressora ja resolvido no Windows, POR impressora pedida (chave = nome em maiusculas). */
  private static printerCache = new Map<string, { name: string; at: number }>();
  private static readonly PRINTER_CACHE_TTL = 300000; // 5 minutes cache
  
  private hasUnprintedItems(order: Order): boolean {
    return order.items.some(item => !item.printed);
  }

  
  private normalizeText(text: string): string {
    if (!text) return "";
    return text
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "") // Remove accents
      .replace(/[^\x00-\x7F]/g, "");   // Remove non-ASCII, but KEEP control chars (\x1b, \x1d, etc.)
  }

  private async fetchWithTimeout(url: string, options: any = {}, timeout = 5000): Promise<Response> {
    const controller = new AbortController();
    const id = setTimeout(() => controller.abort(), timeout);
    try {
      const response = await fetch(url, {
        ...options,
        signal: controller.signal
      });
      clearTimeout(id);
      return response;
    } catch (e) {
      clearTimeout(id);
      throw e;
    }
  }

  /** Acha quem imprime neste computador (vigia novo ou servidor do exe) e guarda o endereço. */
  private async checkLocalServer(): Promise<boolean> {
    return (await consultarVigia()).situacao === 'ligado';
  }

  generateReceiptHtml(order: Order): string {
    const text = this.generateReceiptText(order);
    return `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="UTF-8">
        <style>
          @page { margin: 0; size: 58mm auto; }
          body { 
            margin: 0; 
            padding: 0; 
            font-family: 'Courier New', Courier, monospace;
            font-size: 12px;
            width: 58mm;
            background: white;
          }
          pre { 
            margin: 0; 
            padding: 0;
            white-space: pre-wrap;
            word-wrap: break-word;
            line-height: 1.2;
          }
        </style>
      </head>
      <body>
        <pre>${text}</pre>
      </body>
      </html>
    `;
  }

  generateReceiptText(order: Order, settings?: any, itemsOverride?: any[], titleOverride?: string, bottomPadding = 2, rodape = ''): string {
    const paperWidth = settings?.printerPaperWidth || '58mm';
    const WIDTH = paperWidth === '80mm' ? 48 : 30; // 30 is safer for all 58mm printers
    const isCompat = settings?.printerCompatibilityMode || false;
    
    // ESC/POS Commands (Standard RAW)
    const RESET = "\x1b\x21\x00"; 
    const BOLD = "\x1b\x21\x08";
    const BIG_BOLD = isCompat ? BOLD : "\x1b\x21\x38";


    const center = (text: string) => {
      // Manual centering by padding spaces to avoid ESC/POS 'ESC a' compatibility issues (e.g. printing 'a' and misalignment)
      // We need to calculate visible length ignoring ESC codes
      const visibleText = text.replace(/\x1b\x21[\x00-\xff]/g, '') // Strip \x1b\x21n (Status/Size)
                              .replace(/\x1b\x61[\x00-\xff]/g, '') // Strip \x1b\x61n (Alignment)
                              .replace(/\x1d\x21[\x00-\xff]/g, ''); // Strip \x1d\x21n (Double height/width)
      
      const padding = Math.max(0, Math.floor((WIDTH - visibleText.length) / 2));
      return " ".repeat(padding) + text;
    };

    const line = () => "-".repeat(WIDTH);
    const doubleLine = () => "=".repeat(WIDTH);

    let content = "";
    
    // Header
    if (titleOverride) {
      content += center(BOLD + `--- ${titleOverride} ---` + RESET) + "\n";
    }
    content += center(this.normalizeText(nomeDaLoja()).toUpperCase()) + "\n";
    content += line() + "\n";

    // Sequence Number and Type (PROMINENT)
    const seqLabel = order.subOrderIndex !== undefined 
      ? `#${order.dailyOrderNumber}-${order.subOrderIndex}` 
      : `#${order.dailyOrderNumber || '??'}`;

    if (order.orderType === 'Entrega') {
      content += center("ENTREGA") + "\n";
      content += center(BIG_BOLD + `PEDIDO ${seqLabel}` + RESET) + "\n";
    } else if (order.orderType === 'Balcão' && order.table_number) {
      content += center(BIG_BOLD + `MESA ${order.table_number}` + RESET) + "\n";
      content += center(`SEQ: ${seqLabel}`) + "\n";
    } else if (order.orderType === 'Retirada') {
      content += center("RETIRADA") + "\n";
      content += center(BIG_BOLD + `PEDIDO ${seqLabel}` + RESET) + "\n";
      if (order.customerName) {
        content += center(this.normalizeText(order.customerName).toUpperCase()) + "\n";
      }
    } else {
      // General Balcão
      content += center("BALCAO") + "\n";
      content += center(BIG_BOLD + `PEDIDO ${seqLabel}` + RESET) + "\n";
    }

    const orderDate = order.timestamp ? new Date(order.timestamp) : new Date();
    const formattedDate = isNaN(orderDate.getTime()) ? new Date().toLocaleString('pt-BR') : orderDate.toLocaleString('pt-BR');
    content += formattedDate + "\n";
    let originLabel = order.origin ? this.normalizeText(order.origin).toUpperCase() : 'WEB';
    if (originLabel === 'IA') originLabel = 'ROBÔ IA';
    if (originLabel === 'APP') {
        originLabel = order.table_number ? 'GARÇOM' : 'BALCÃO';
    }
    if (order.observation?.toLowerCase().includes('fidelidade') || (order.discount && order.discount > 0)) {
        originLabel = 'FIDELIDADE';
    }
    content += center(BOLD + originLabel + RESET) + "\n";
    content += line() + "\n";

    // CLIENT INFO BOX
    content += BOLD + `CLIENTE: ${this.normalizeText(order.customerName).toUpperCase()}` + RESET + "\n";
    if (order.phone) content += `TEL: ${order.phone}` + "\n";
    
    if (order.address) {
      content += "END: " + this.normalizeText(order.address).toUpperCase() + "\n";
    }
    if (order.referencePoint) {
      content += "REF: " + this.normalizeText(order.referencePoint).toUpperCase() + "\n";
    }

    if (titleOverride === "VIA MOTOBOY" && order.courier_name) {
      content += BOLD + "MOTOBOY: " + this.normalizeText(order.courier_name).toUpperCase() + RESET + "\n";
    }
    
    content += line() + "\n";
    content += "QTD ITEM              VALOR" + "\n";

    const itemsToPrint = itemsOverride || order.items;

    itemsToPrint.forEach(item => {
      const qtyStr = `${item.quantity}x `.padEnd(3);
      let name = this.normalizeText(item.name).toUpperCase();
      if (item.isCombo) name += " (COMBO)";

      // Subtotal do item -- CORRIGIDO 23/09/2026 (Ikarus: "cada produto
      // apareceu seu valor e seu subtotal... o 3 nao mostrou seu
      // subtotal"). O calculo antigo so multiplicava preco base + combo,
      // ESQUECENDO os adicionais -- por isso o subtotal batia certo so nos
      // itens sem adicional caro. Agora usa a MESMA formula do carrinho
      // (CustomerPageModern.tsx): (base + soma dos adicionais + combo) * qtd.
      const addonsTotal = (item.selectedAddons || []).reduce((s: number, a: any) => s + (Number(a.price) || 0), 0);
      const unitPrice = (Number(item.price) || 0) + addonsTotal + (item.isCombo ? (Number(order.comboPrice) || 13) : 0);
      const price = (unitPrice * item.quantity).toFixed(2);

      const maxNameWidth = WIDTH - 12;
      if (name.length > maxNameWidth) {
        content += qtyStr + name.substring(0, maxNameWidth) + "\n";
        content += " ".repeat(3) + name.substring(maxNameWidth).padEnd(maxNameWidth) + " R$ " + price.padStart(5) + "\n";
      } else {
        content += qtyStr + name.padEnd(maxNameWidth) + " R$ " + price.padStart(5) + "\n";
      }

      // Espaco entre o nome do produto e seus adicionais/combo/obs -- pedido
      // do Ikarus, 21/09/2026 ("dar um espaço de 2 px"). Em impressora
      // termica (texto monoespacado) isso vira uma linha em branco, o
      // equivalente visual mais proximo de um respiro entre as duas partes.
      const temExtras = item.isCombo || (item.selectedAddons && item.selectedAddons.length > 0) || item.notes;
      if (temExtras) content += "\n";

      if (item.isCombo) {
        content += "  + BATATA FRITA DE 200G\n";
        content += "  + REFRI LATA 350ML\n";
      }

      // Adicionais agora mostram o proprio preco -- pedido do Ikarus,
      // 23/09/2026: "mostrar mais informacoes na impressao final". Sem
      // preco na linha do adicional, nao dava pra conferir de onde vinha
      // a diferenca no subtotal do item.
      if (item.selectedAddons && item.selectedAddons.length > 0) {
        item.selectedAddons.forEach((addon: any) => {
          const addonName = "  + " + this.normalizeText(addon.name).toUpperCase();
          const addonPrice = Number(addon.price) || 0;
          if (addonPrice > 0) {
            const addonPriceStr = "R$ " + addonPrice.toFixed(2);
            const espacos = Math.max(1, WIDTH - addonName.length - addonPriceStr.length);
            content += addonName + " ".repeat(espacos) + addonPriceStr + "\n";
          } else {
            content += addonName + "\n";
          }
        });
      }

      if (item.notes) {
        content += "  * OBS: " + this.normalizeText(item.notes).toUpperCase() + "\n";
      }

      // Subtotal do item, discriminado -- so aparece quando ha adicional
      // com preco ou combo, para nao poluir o cupom de itens simples (sem
      // extras, o valor da linha do produto ja e' auto-explicativo).
      if (addonsTotal > 0 || item.isCombo) {
        const baseStr = `  Produto: R$ ${(Number(item.price) || 0).toFixed(2)}`;
        content += baseStr + "\n";
        if (addonsTotal > 0) {
          content += `  Adicionais: R$ ${addonsTotal.toFixed(2)}` + "\n";
        }
        if (item.isCombo) {
          content += `  Combo: R$ ${(Number(order.comboPrice) || 13).toFixed(2)}` + "\n";
        }
        if (item.quantity > 1) {
          content += `  Subtotal (${item.quantity}x): R$ ${price}` + "\n";
        }
      }

      // Linha tracejada separando um produto do proximo -- pedido do
      // Ikarus, 21/09/2026: facilitar a leitura de pedidos com varios itens.
      // "- " repetido (nao "-" solido) para diferenciar visualmente da
      // linha cheia usada entre SECOES (cabecalho/subtotal/total).
      content += "- ".repeat(Math.floor(WIDTH / 2)) + "\n";
    });

    const subtotal = order.total - (order.deliveryFee || 0);
    content += line() + "\n";
    content += `SUBTOTAL:`.padEnd(WIDTH - 10) + `R$ ${Number(subtotal).toFixed(2).padStart(6)}` + "\n";
    if (order.deliveryFee && Number(order.deliveryFee) > 0) {
      content += BOLD + `TAXA ENTREGA:`.padEnd(WIDTH - 10) + `R$ ${Number(order.deliveryFee).toFixed(2).padStart(6)}` + RESET + "\n";
    }
    content += center(BOLD + `TOTAL : R$ ${Number(order.total).toFixed(2)}` + RESET) + "\n";
    content += doubleLine() + "\n";

    content += `PAGAMENTO: ${this.normalizeText(order.paymentMethod)}` + "\n";
    
    if (order.paymentMethod === 'Dinheiro' && order.changeFor) {
      const tendered = parseFloat(order.changeFor) || 0;
      if (tendered > 0) {
        const change = tendered - order.total;
        content += BOLD + `RECEBER:`.padEnd(WIDTH - 10) + `R$ ${tendered.toFixed(2).padStart(6)}` + RESET + "\n";
        content += BOLD + `TROCO:`.padEnd(WIDTH - 10) + `R$ ${Math.max(0, change).toFixed(2).padStart(6)}` + RESET + "\n";
      }
    }

    if (order.paymentMethod === 'PIX') {
      if (order.orderType === 'Entrega') {
        // Trocado de "QRCODE OU CHAVE PIX GERADA PELO MOTOBOY NA ENTREGA"
        // para "PAGAMENTO ONLINE PIX" -- pedido do Ikarus, 21/09/2026.
        content += center(BIG_BOLD + "PAGAMENTO ONLINE PIX" + RESET) + "\n";
      } else {
        content += center(BOLD + "PAGAMENTO VIA PIX") + "\n";
        content += center("SOLICITE O QRCODE NO BALCAO" + RESET) + "\n";
      }
    }

    if (order.observation) {
      content += BOLD + "OBS: " + this.normalizeText(order.observation).toUpperCase() + RESET + "\n";
    }

    content += line() + "\n";
    content += center(BOLD + this.normalizeText(MARCA.produto).toUpperCase() + RESET) + "\n";
    content += center(MARCA.site.toUpperCase()) + "\n";
    
    content += rodape;
    // Final Feed (Customizable padding)
    content += "\n".repeat(bottomPadding);

    // Conditional Cut (Only if likely not a mobile printer AND not in compat mode)
    const printerName = settings?.preferredPrinter?.toUpperCase() || "";
    const isMobile = printerName.includes("HPRT") || printerName.includes("MPT") || printerName.includes("MOBILE") || printerName.includes("BT-") || printerName.includes("BLUETOOTH");
    
    if (!isMobile && !isCompat) {
      // Standard Cut command (GS V 66 0) + Legacy ESC i
      content += "\x1d\x56\x42\x00"; 
      content += "\x1b\x69"; 
    }

    return content;
  }

  generateCourierReceiptText(order: Order, settings?: any): string {
    return this.generateReceiptText(order, settings, undefined, "VIA MOTOBOY");
  }

  generateCashReportHtml(summary: CashSummary): string {
    return `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="UTF-8">
        <style>
          body { font-family: Courier, monospace; width: 58mm; padding: 2mm; }
          pre { font-size: 10px; }
        </style>
      </head>
      <body>
        <div class="header">
          <h1>${nomeDaLoja().toUpperCase().replace(/[<>&]/g, '')}</h1>
          <p>Relatório de Fechamento de Caixa</p>
          <p>${new Date().toLocaleString('pt-BR')}</p>
        </div>

        <div class="row">
          <span>Total de Vendas Esperado:</span>
          <span>R$ ${summary.expected.toFixed(2)}</span>
        </div>
        <div class="row">
          <span>Vendas em Dinheiro:</span>
          <span>R$ ${summary.cashSales.toFixed(2)}</span>
        </div>
        <div class="row">
          <span>Vendas em PIX:</span>
          <span>R$ ${(summary.pixSales || 0).toFixed(2)}</span>
        </div>
        <div class="row">
          <span>Vendas em Cartão:</span>
          <span>R$ ${(summary.cardSales || 0).toFixed(2)}</span>
        </div>
        <div class="row">
          <span>Suprimentos:</span>
          <span>R$ ${summary.supplies.toFixed(2)}</span>
        </div>
        <div class="row">
          <span>Sangrias:</span>
          <span>R$ ${summary.withdrawals.toFixed(2)}</span>
        </div>

        <div class="row total">
          <span>SALDO FINAL EM CAIXA:</span>
          <span>R$ ${summary.closingFloat.toFixed(2)}</span>
        </div>
        <div class="row">
          <span>Diferença (contado - esperado):</span>
          <span>R$ ${summary.difference.toFixed(2)}</span>
        </div>
        
        <script>
          window.onload = () => { window.print(); setTimeout(() => window.close(), 500); };
        </script>
      </body>
      </html>
    `;
  }

  async print(order: Order, force = false): Promise<{ success: boolean; message: string }> {
    (order as any).forceFullPrint = force;

    if (!force && order.id && PrinterService.processedOrderIds.has(order.id) && !this.hasUnprintedItems(order)) {
      return { success: true, message: "Já impresso e sem novos itens" };
    }

    try {
      // ── CONFIGURACAO DESTA MAQUINA (estacaoService) ──────────────
      // Com salao e cozinha em PCs diferentes, cada um tem a sua impressora
      // e decide o que imprime. Quando a estacao nao esta configurada, tudo
      // segue como antes (configuracao do banco, vale para todos).
      if (estacaoAtiva() && !estacaoDeveImprimir(order.origin)) {
        console.log(`[Printer] Pedido #${order.id} fora do escopo desta estacao (origem: ${order.origin || 'n/d'}). Nao imprime aqui.`);
        // success:false de proposito. Se voltasse true, o chamador marcaria o
        // pedido como printed=true no banco — e a maquina que DEVIA imprimir
        // (a cozinha) veria o pedido como ja impresso. Foi o que fez o pedido
        // sair duas vezes com o salao em "Nao imprimir".
        return { success: false, message: 'Fora do escopo desta estacao', foraDeEscopo: true } as any;
      }

      const settings = aplicarEstacao((order as any).settings || {});
      const itemsToPrint = (order as any).itemsToPrint || order.items;
      const html = this.generateReceiptHtml({ ...order, items: itemsToPrint });
      
      // Cada via é independente: a cozinha travada não segura o cupom do cliente nem o do motoboy. As vias
      // que já saíram ficam lembradas, para a nova tentativa não repetir o que já está no papel.
      const memoria = memoriaDasVias(order.id, force);
      const falhas: string[] = [];
      const pendentes: Promise<void>[] = [];
      // QR da retirada vai no cupom que sai com a sacola: o do motoboy se houver impressora dele, senao o principal.
      // Fica fora da memoria das vias para uma falha ao buscar o QR nao repetir o cupom.
      const token = (order as any).qrRetirada as string | undefined;
      const rodapeQr = (papel: any) => token
          ? `\n   QR DO MOTOBOY: ler ao pegar\n${qrEscPos(linkRetirada(token), papel === '80mm' ? '80mm' : '58mm')}\n`
          : '';
      const temViaMotoboy = !!(settings?.courierPrinter || '').trim();
      const enviar = (via: string, content: string, config: any, comQr = content) => {
          const marca = memoria.preparar(via, content);
          if (marca.jaSaiu) return;
          pendentes.push(
              this.printSilently(html, comQr, { ...config, jobId: marca.jobId })
                  .then(() => marca.saiu())
                  .catch((e: any) => { falhas.push(`${via}: ${e?.message || e}`); })
          );
      };

      // 1. Customer Receipt (Primary/Principal). Em branco ("Automático") = impressora padrão do Windows.
      const primaryPrinter = (settings?.preferredPrinter || '').trim();
      const skipPrimary = (order as any).skipPrimary || (order.observation && order.observation.includes('[SO_COZINHA]')) || order.origin === 'WAITER_KITCHEN';
      if (!skipPrimary) {
          enviar('VIA PRINCIPAL', this.generateReceiptText(order, settings, itemsToPrint, "VIA PRINCIPAL", 1), { ...settings, isPrimary: true },
              this.generateReceiptText(order, settings, itemsToPrint, "VIA PRINCIPAL", 1, temViaMotoboy ? '' : rodapeQr(settings?.printerPaperWidth)));
      }

      // 2. Kitchen Receipt (Produção). Pedido "só cozinha" em loja sem impressora de cozinha nem de bar
      // sai na principal (antes não saía em lugar nenhum e ficava marcado como impresso).
      const isFinalization = order.status === 'Entregue' || order.status === 'Conta Solicitada';
      const kitchenPrinter = (settings?.kitchenPrinter || '').trim();
      const barPrinter = (settings?.barPrinter || '').trim();
      const caiNaPrincipal = !!skipPrimary && !kitchenPrinter && !barPrinter;

      if ((kitchenPrinter || caiNaPrincipal) && !isFinalization) {
          enviar('VIA COZINHA', this.generateReceiptText(order, settings, itemsToPrint, "VIA COZINHA", 5), {
              ...settings,
              preferredPrinter: caiNaPrincipal ? primaryPrinter : kitchenPrinter,
              printerPaperWidth: caiNaPrincipal ? (settings.printerPaperWidth || '58mm') : (settings.kitchenPrinterPaperWidth || '58mm'),
              isPrimary: caiNaPrincipal
          });
      }

      // 3. Bar Receipt (Bar / Balcão)
      if (barPrinter && !isFinalization) {
          enviar('VIA BAR', this.generateReceiptText(order, settings, itemsToPrint, "VIA BAR", 5), {
              ...settings,
              preferredPrinter: barPrinter,
              printerPaperWidth: settings.barPrinterPaperWidth || '58mm',
              isPrimary: false
          });
      }

      // 4. Courier Receipt (Motoboy)
      const courierPrinter = (settings?.courierPrinter || '').trim();
      if (courierPrinter && order.orderType === 'Entrega') {
          enviar('VIA MOTOBOY', this.generateReceiptText(order, settings, itemsToPrint, "VIA MOTOBOY", 5), {
              ...settings,
              preferredPrinter: courierPrinter,
              printerPaperWidth: settings.courierPrinterPaperWidth || '58mm',
              isPrimary: false
          }, this.generateReceiptText(order, settings, itemsToPrint, "VIA MOTOBOY", 5, rodapeQr(settings?.courierPrinterPaperWidth)));
      }

      await Promise.all(pendentes);
      if (falhas.length) return { success: false, message: falhas.join(' | ') };
      memoria.concluir();

      if (order.id) {
        PrinterService.processedOrderIds.add(order.id);
        setTimeout(() => PrinterService.processedOrderIds.delete(order.id!), 60000);
      }
      return { success: true, message: "Enviado para impressão" };
    } catch (e: any) {
      console.error(e);
      return { success: false, message: "Erro ao imprimir: " + e.message };
    }
  }

  async printCashReport(summary: CashSummary): Promise<{ success: boolean; message: string }> {
    try {
      const html = this.generateCashReportHtml(summary);
      const printWindow = window.open('', '_blank', 'width=800,height=600');
      if (printWindow) {
        printWindow.document.write(html);
        printWindow.document.close();
        return { success: true, message: "Relatório enviado para impressão" };
      } else {
        throw new Error("Bloqueador de pop-ups impediu a impressão.");
      }
    } catch (e: any) {
      console.error(e);
      return { success: false, message: "Erro ao imprimir: " + e.message };
    }
  }

  // --- Fila de impressão -------------------------------------------------
  // Uma fila POR IMPRESSORA (chave = nome da impressora pedido): papéis para a
  // mesma impressora saem em ordem, um por vez; impressoras diferentes
  // (cliente, cozinha, motoboy) imprimem em paralelo. Antes era UMA fila para
  // tudo, com 800 ms de pausa fixa depois de cada papel e um cache de UM nome
  // só (que forçava reconsultar a lista de impressoras quase a cada papel).
  private static queues = new Map<string, {
    html: string; content: string; resolve: () => void; reject: (err: any) => void; settings?: any; isPrimary: boolean
  }[]>();
  private static processing = new Set<string>();
  /** Pausa entre papéis da MESMA impressora (era 800 ms; a térmica do cliente não tem guilhotina). */
  private static readonly PAUSA_ENTRE_PAPEIS_MS = 100;

  private static chaveDaFila(settings?: any): string {
    return (settings?.preferredPrinter || '').trim().toUpperCase() || '__PADRAO__';
  }

  private async printSilently(html: string, content: string, settings?: any): Promise<void> {
    return new Promise((resolve, reject) => {
      const isPrimary = settings?.isPrimary || false;
      const chave = PrinterService.chaveDaFila(settings);
      const fila = PrinterService.queues.get(chave) ?? [];
      fila.push({ html, content, resolve, reject, settings, isPrimary });
      PrinterService.queues.set(chave, fila);
      this.processQueue(chave);
    });
  }

  private async processQueue(chave: string) {
    if (PrinterService.processing.has(chave)) return;
    const fila = PrinterService.queues.get(chave);
    if (!fila || fila.length === 0) return;
    PrinterService.processing.add(chave);

    try {
      while (fila.length > 0) {
        const job = fila.shift();
        if (!job) continue;

        let attempts = 0;
        const maxAttempts = 2;
        let success = false;

        while (attempts < maxAttempts && !success) {
          try {
            const cached = PrinterService.printerCache.get(chave);
            const cacheValido = !!cached && (Date.now() - cached.at) <= PrinterService.PRINTER_CACHE_TTL;
            let selectedPrinter: string | null = cacheValido ? cached!.name : null;

            if (!selectedPrinter) {
              const isOnline = await this.checkLocalServer();
              if (!isOnline) throw new Error("Servidor de impressão offline.");

              const printerRes = await this.fetchWithTimeout(`${urlDeImpressao()}/printers`, { method: 'GET' }, 10000);
              const printerList = await printerRes.json();

              const preferred = job.settings?.preferredPrinter;
              if (preferred && preferred.trim() !== '') {
                  const found = printerList.find((p: any) => p.Name.toUpperCase() === preferred.toUpperCase());
                  if (found) {
                      selectedPrinter = found.Name;
                  } else {
                      // CRÍTICO (achado 02/10/2026, relato do Ikarus: "se eu
                      // reinstalar por cima e esquecer de reselecionar a
                      // impressora, para de imprimir e ninguém percebe"): o
                      // nome salvo no banco não bate com NENHUMA impressora
                      // que o Windows reconhece agora (reinstalação, driver
                      // reinstalado, outro nome). Antes isso falhava em
                      // silêncio (só console.error) -- agora dispara um
                      // evento que o AdminPage escuta pra mostrar um banner
                      // bem visível, persistente, até o operador ir em
                      // Configurações e reselecionar.
                      window.dispatchEvent(new CustomEvent('impressora-nao-encontrada', {
                          detail: { nomeConfigurado: preferred, isPrimary: job.isPrimary }
                      }));
                  }
              }

              if (!selectedPrinter && job.isPrimary) {
                  const defaultPrinter = printerList.find((p: any) => p.IsDefault);
                  selectedPrinter = defaultPrinter ? defaultPrinter.Name : printerList[0]?.Name || "";
              }

              if (selectedPrinter) {
                  PrinterService.printerCache.set(chave, { name: selectedPrinter, at: Date.now() });
              }
            }

            if (!selectedPrinter) throw new Error("Nenhuma impressora encontrada.");

            const rawContent = '\x1b\x40' + job.content + '\n\n\n';
            // 60 s: o vigia só responde depois de o cupom sair da fila do Windows.
            const resposta = await this.fetchWithTimeout(`${urlDeImpressao()}/print`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ content: rawContent, printer_name: selectedPrinter, job_id: job.settings?.jobId })
            }, 60000);
            if (!resposta.ok) {
              const detalhe = await resposta.json().catch(() => null);
              throw new Error(detalhe?.message || `A impressora "${selectedPrinter}" recusou (${resposta.status}).`);
            }

            job.resolve();
            success = true;
          } catch (err: any) {
            // Esquece o nome em cache: a próxima tentativa (e o próximo papel)
            // reconfere a lista de impressoras do Windows.
            PrinterService.printerCache.delete(chave);
            attempts++;
            if (attempts >= maxAttempts) job.reject(err);
            else await new Promise(r => setTimeout(r, 1000));
          }
        }
        await new Promise(r => setTimeout(r, PrinterService.PAUSA_ENTRE_PAPEIS_MS));
      }
    } finally {
      PrinterService.processing.delete(chave);
      // Algum papel pode ter entrado no instante em que o laço terminava.
      if ((PrinterService.queues.get(chave)?.length ?? 0) > 0) this.processQueue(chave);
    }
  }
}

export const printerService = new PrinterService();
export const printOrder = (order: Order, force = false) => printerService.print(order, force);
export const printCashReport = (summary: CashSummary) => printerService.printCashReport(summary);
export const generateReceiptText = (order: Order, settings?: any, itemsOverride?: any[], titleOverride?: string, bottomPadding?: number) => printerService.generateReceiptText(order, settings, itemsOverride, titleOverride, bottomPadding);