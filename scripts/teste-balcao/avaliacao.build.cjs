// Monta o teste da avaliacao (avaliacao.tsx) com o stub próprio do supabaseService.
const path = require("path");
const proj = path.resolve(__dirname, "..", "..");
const esbuild = require(path.join(proj, "node_modules", "esbuild"));
const h = __dirname;
esbuild.build({
  entryPoints: [path.join(h, "avaliacao.tsx")], bundle: true, platform: "node", outfile: path.join(h, "avaliacao.cjs"), jsx: "automatic", logLevel: "error",
  external: ["jsdom"], nodePaths: [path.join(proj, "node_modules")],
  alias: { "@novo": path.join(proj, "src") },
  plugins: [{ name: "stubs", setup(b) {
    b.onResolve({ filter: /(services\/|^\.\/)supabaseService$/ }, () => ({ path: path.join(h, "stub-avaliar.ts") }));
    b.onResolve({ filter: /services\/impulso$/ }, () => ({ path: path.join(h, "stub-vitrine-impulso.ts") }));
  } }],
}).then(() => console.log("build ok")).catch(() => process.exit(1));
