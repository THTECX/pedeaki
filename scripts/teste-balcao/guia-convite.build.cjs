// Monta o teste da QR (guia-convite.tsx) com o stub próprio do supabaseService.
const path = require("path");
const proj = path.resolve(__dirname, "..", "..");
const esbuild = require(path.join(proj, "node_modules", "esbuild"));
const h = __dirname;
esbuild.build({
  entryPoints: [path.join(h, "guia-convite.tsx")], bundle: true, platform: "node", outfile: path.join(h, "guia-convite.cjs"), jsx: "automatic", logLevel: "error",
  external: ["jsdom"], nodePaths: [path.join(proj, "node_modules")],
  alias: { "@novo": path.join(proj, "src") },
  plugins: [{ name: "stubs", setup(b) {
    b.onResolve({ filter: /(services\/|^\.\/)supabaseService$/ }, () => ({ path: path.join(h, "stub-qr.ts") }));
    b.onResolve({ filter: /services\/pushMotoboy$/ }, () => ({ path: path.join(h, "stub-push.ts") }));
  } }],
}).then(() => console.log("build ok")).catch(() => process.exit(1));
