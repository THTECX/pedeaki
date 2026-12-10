const path = require("path");
const proj = path.resolve(__dirname, "..", "..");
const esbuild = require(path.join(proj, "node_modules", "esbuild"));
const h = __dirname;
const stubs = {
  banco: "const q = (t) => { const r = { select: () => r, order: () => r, limit: () => r, insert: async (x) => { globalThis.banco.inseridos.push(x); return { error: null }; }, then: (ok) => ok({ data: globalThis.banco[t], error: null }) }; return r; }; export const supabase = { from: q };",
  dados: "export const usePlataforma = () => ({ lojaPorId: (id) => ({ name: 'Loja ' + id }) });",
};
esbuild.build({
  entryPoints: [path.join(h, "admin-impressoras.tsx")], bundle: true, platform: "node", outfile: path.join(h, "admin-impressoras.cjs"), jsx: "automatic", logLevel: "error",
  external: ["jsdom"], nodePaths: [path.join(proj, "node_modules")],
  plugins: [{ name: "stubs", setup(b) {
    b.onResolve({ filter: /services\/supabaseService$/ }, () => ({ path: "banco", namespace: "x" }));
    b.onResolve({ filter: /^\.\/dados$/ }, () => ({ path: "dados", namespace: "x" }));
    b.onLoad({ filter: /.*/, namespace: "x" }, (a) => ({ contents: stubs[a.path] }));
  } }],
}).then(() => console.log("build ok")).catch(() => process.exit(1));
