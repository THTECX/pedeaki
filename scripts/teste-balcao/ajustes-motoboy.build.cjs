// Monta o teste dos ajustes (ajustes-motoboy.tsx) com o stub próprio do supabaseService.
const path = require("path");
const proj = path.resolve(__dirname, "..", "..");
const esbuild = require(path.join(proj, "node_modules", "esbuild"));
const h = __dirname;
esbuild.build({
  entryPoints: [path.join(h, "ajustes-motoboy.tsx")], bundle: true, platform: "node", outfile: path.join(h, "ajustes-motoboy.cjs"), jsx: "automatic", logLevel: "error",
  external: ["jsdom"], nodePaths: [path.join(proj, "node_modules")],
  alias: { "@novo": path.join(proj, "src") },
  plugins: [{ name: "stubs", setup(b) {
    b.onResolve({ filter: /(services\/|^\.\/)supabaseService$/ }, () => ({ path: path.join(h, "stub-qr.ts") }));
  } }],
}).then(() => console.log("build ok")).catch(() => process.exit(1));
