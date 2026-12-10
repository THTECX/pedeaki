// Monta o teste do painel: o supabaseService vira um banco de mentira (stub-painel.ts), o resto é o código real.
// Rodar: node scripts/teste-balcao/painel-vigia.build.cjs && node scripts/teste-balcao/painel-vigia.cjs
const path = require("path"), fs = require("fs");
const proj = path.resolve(__dirname, "..", "..");
const esbuild = require(path.join(proj, "node_modules", "esbuild"));
const h = __dirname;
// toda função exportada pelo serviço real ganha um substituto vazio; as que importam estão em stub-painel-base.ts
const real = fs.readFileSync(path.join(proj, "src/services/supabaseService.ts"), "utf8");
const proprios = fs.readFileSync(path.join(h, "stub-painel-base.ts"), "utf8");
const nomes = [...new Set([...real.matchAll(/^export (?:const|async function|function|let) (\w+)/gm)].map(m => m[1]))]
  .filter(n => !new RegExp(`export (const|function|async function) ${n}\\b`).test(proprios));
fs.writeFileSync(path.join(h, "stub-painel.ts"), "// gerado por painel-vigia.build.cjs\nexport * from './stub-painel-base';\n" + nomes.map(n => `export const ${n} = async (..._a: any[]): Promise<any> => [];`).join("\n") + "\n");
esbuild.build({
  entryPoints: [path.join(h, "painel-vigia.tsx")], bundle: true, platform: "node", outfile: path.join(h, "painel-vigia.cjs"), jsx: "automatic", logLevel: "error",
  external: ["jsdom"], nodePaths: [path.join(proj, "node_modules")], loader: { ".css": "empty", ".png": "empty", ".webp": "empty", ".svg": "empty" },
  define: { "import.meta.env": "{}" },
  plugins: [{ name: "stubs", setup(b) {
    b.onResolve({ filter: /(services\/|^\.\/)supabaseService$/ }, () => ({ path: path.join(h, "stub-painel.ts") }));
    b.onResolve({ filter: /contexts\/StoreContext$/ }, () => ({ path: "loja", namespace: "x" }));
    b.onResolve({ filter: /^virtual:pwa-register$/ }, () => ({ path: "pwa", namespace: "x" }));
    b.onLoad({ filter: /.*/, namespace: "x" }, (a) => ({ contents: a.path === "pwa" ? "export const registerSW = () => () => {};" : "const v = { currentStore: { id: 'loja-1', name: 'Loja Teste', slug: 'loja' }, loading: false }; export const useStore = () => v; export const StoreProvider = ({ children }) => children;" }));
  } }],
}).then(() => console.log("build ok")).catch(() => process.exit(1));
