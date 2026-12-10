// Monta o teste da impressão pelo vigia. A porta do servidor antigo (5050) é trocada no pacote do teste para
// nunca mandar nada a um PDV que esteja aberto nesta máquina. Rodar: node scripts/teste-balcao/impressao-vigia.build.cjs
const path = require("path"), fs = require("fs");
const proj = path.resolve(__dirname, "..", "..");
const esbuild = require(path.join(proj, "node_modules", "esbuild"));
const h = __dirname;
esbuild.build({
  entryPoints: [path.join(h, "impressao-vigia.ts")], bundle: true, platform: "node", outfile: path.join(h, "impressao-vigia.cjs"), logLevel: "error",
  external: ["jsdom"], nodePaths: [path.join(proj, "node_modules")],
  plugins: [{ name: "stubs", setup(b) {
    b.onResolve({ filter: /(services\/|^\.\/)supabaseService$/ }, () => ({ path: "vazio", namespace: "vazio" }));
    b.onResolve({ filter: /marcaService$/ }, () => ({ path: "marca", namespace: "vazio" }));
    b.onLoad({ filter: /.*/, namespace: "vazio" }, (a) => ({ contents: a.path === "marca" ? "export const nomeDaLoja = () => 'Loja Teste'; export const MARCA = { produto: 'Pede Aki', site: 'pedeaki.tecx.pro' };" : "export const supabase = {};" }));
    b.onLoad({ filter: /agenteImpressao\.ts$/ }, (a) => ({ contents: fs.readFileSync(a.path, "utf8").replace("127.0.0.1:5050", "127.0.0.1:5076"), loader: "ts" }));
  } }],
}).then(() => console.log("build ok")).catch(() => process.exit(1));
