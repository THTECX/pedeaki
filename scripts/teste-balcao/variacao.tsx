// Balcao V2 com produto de VARIACAO (fase 2, 30/11/2026): o codigo abre a janelinha; enquanto ela esta aberta
// os atalhos ficam calados (digito nao abre comanda, Enter nao envia); Esc fecha; escolher e adicionar lanca
// UMA linha com o nome completo e o preco do tamanho; produto normal continua entrando direto.
import "./prelude";
import React, { useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { act } from "react";
import { CounterTab } from "@proj/components/CounterTab";
import { banco, criarNoBanco, updateOrder } from "./stub-supabase";

const g: any = globalThis; const w: any = g.window;
const _err = console.error; console.error = (...a: any[]) => { if (String(a[0]).includes("not wrapped in act")) return; _err(...a); };
const dormir = (ms: number) => new Promise(r => setTimeout(r, ms));
const clone = (x: any) => JSON.parse(JSON.stringify(x));
let falhas = 0;
const ok = (nome: string, cond: boolean, extra?: any) => { console.log((cond ? "OK    " : "FALHA ") + nome + (cond ? "" : "  -> " + JSON.stringify(extra))); if (!cond) falhas++; };

const categories: any[] = [{ id: 1, name: "Pizzas" }, { id: 3, name: "Acai" }];
const base = { isAvailable: true, eligibleForCombo: false, isCombo: false, selectedAddons: [], store_id: "s1", description: "" };
const tam = (p: number[]) => [{ id: "g1", nome: "Tamanho", modo: "define", opcoes: [
  { id: "a", nome: "20 cm", preco: p[0], maxSabores: 1 }, { id: "b", nome: "30 cm", preco: p[1], maxSabores: 2 }] }];
const menuItems: any[] = [
  { ...base, id: 500, name: "Calabresa", price: 30, categoryId: 1, codigo: 500, allowedAddons: ["b1"], variacoes: tam([30, 50]) },
  { ...base, id: 501, name: "Frango", price: 35, categoryId: 1, codigo: 501, allowedAddons: ["b1"], variacoes: tam([35, 55]) },
  { ...base, id: 333, name: "ADD 3", price: 3, categoryId: 3, codigo: 333, allowedAddons: [] },
];
const addons: any[] = [{ id: "b1", name: "Borda catupiry", price: 5, isAvailable: true, categoryId: 1, store_id: "s1", precosPorTamanho: { "30 cm": 8 } }];
const settings: any = { balcaoV2: true, isScaleEnabled: false, scalePricePerKg: 60, comboPrice: 13, defaultDDD: "32", mostrarDicasAtalho: false, deliveryFee: 0 };

const Parent = () => {
  const [active, setActive] = useState<any[]>([]);
  const enviarRef = useRef<any>(null);
  const onOrderComplete = async (order: any) => {
    if (order.id) await updateOrder(order.id, order); else await criarNoBanco(order);
    await dormir(200);
    setActive(clone(banco.orders.filter((o: any) => !["Entregue", "Cancelado"].includes(o.status))));
  };
  return <CounterTab categories={categories} menuItems={menuItems} addons={addons} settings={settings} storeId="s1" onOrderComplete={onOrderComplete}
    activeOrders={active} enviarComandaAtivaRef={enviarRef} />;
};

const press = (key: string) => w.dispatchEvent(new w.KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
const passo = async (ms = 60, fn?: () => void) => { await act(async () => { fn && fn(); await dormir(ms); }); };
const linhas = () => Array.from(document.querySelectorAll('button[title="Remover item"]')).map(b => (b.parentElement?.querySelector("span")?.textContent || "").trim());
const modal = () => document.querySelector('[data-testid="modal-variacoes"]');
const clicar = async (sel: string) => { const el = document.querySelector(sel) as any; if (!el) throw new Error("nao achei " + sel); await passo(30, () => el.click()); };
const digitar = async (cod: string) => { for (const c of cod) await passo(5, () => press(c)); await passo(40); };

(async () => {
  banco.orders = []; banco.seq = 0; banco.falhas = 0; g.__alertas = []; w.localStorage.clear();
  const root = createRoot(document.getElementById("root")!);
  await act(async () => { root.render(<Parent />); await dormir(50); });
  await passo(10, () => press("1")); await passo(500, () => press("Enter"));

  await digitar("500");
  ok("codigo 500 abre a janelinha de variacao", !!modal());
  ok("nada entrou na comanda ainda", linhas().length === 0, linhas());
  await digitar("12"); await passo(300, () => press("Enter"));
  ok("com a janelinha aberta, digito e Enter nao fazem nada", !!modal() && linhas().length === 0 && banco.orders.length === 0, { linhas: linhas(), banco: banco.orders.length });
  await passo(30, () => press("Escape"));
  ok("Esc fecha a janelinha", !modal());

  await digitar("500");
  await clicar('[data-testid="var-b"]');
  await clicar('[data-testid="partes-2"]');
  await clicar('[data-testid="sabor-501"]');
  await clicar('[data-testid="adicional-b1"]');
  ok("resumo mostra o nome completo", (document.querySelector('[data-testid="resumo-variacao"]')?.textContent || "") === "1/2 Calabresa + 1/2 Frango (30 cm)");
  await clicar('[data-testid="adicionar-variacao"]');
  ok("adicionar fecha a janelinha", !modal());
  ok("entrou UMA linha com o nome completo", linhas().length === 1 && linhas()[0].includes("1/2 Calabresa + 1/2 Frango (30 cm)"), linhas());

  await digitar("333");
  ok("produto normal continua entrando direto", linhas().length === 2 && !modal(), linhas());
  ok("atalhos voltaram depois de fechar (333 entrou)", linhas().some(l => l.includes("ADD 3")));

  await passo(1200);
  await passo(1500, () => press("Enter"));
  if (!banco.orders.length) await passo(1500, () => press("Enter"));
  console.log("   banco:", JSON.stringify(banco.orders.map((o: any) => o.items.map((i: any) => i.name))));
  const pedido = banco.orders[0];
  const pizza = pedido && pedido.items.find((i: any) => String(i.name).startsWith("1/2"));
  ok("comanda enviada com a pizza no preco do mais caro (55) e borda do 30 cm (8)",
    !!pizza && pizza.price === 55 && pizza.selectedAddons[0].price === 8 && JSON.stringify(pizza.sabores) === "[501]", pedido && pedido.items);
  ok("a lista de opcoes nao vai junto no pedido", !!pizza && pizza.variacoes === undefined);
  await act(async () => { root.unmount(); });
  console.log(`\nFALHAS: ${falhas}`);
  process.exit(falhas ? 1 : 0);
})();
