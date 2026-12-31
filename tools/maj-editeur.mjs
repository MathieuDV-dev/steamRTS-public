// À lancer depuis la racine du projet : node maj-editeur.mjs
// Recopie dans editeur-scenarios.html les règles actuelles du jeu (src/data/loader.ts).
import fs from "node:fs";
import path from "node:path";
import { build } from "esbuild";

const here = import.meta.dirname;
const HTML = path.join(here, "editeur-scenarios.html");
const SRC = [path.join(here, "src"), path.join(here, "..", "src")].find((d) => fs.existsSync(d));
const entry = `
import { mergeHeroes, withHeroData } from "./data/heroData";
import { loadGameData } from "./data/loader";
declare const __J: any;
export function check() {
  const dir = (p: string) => Object.fromEntries(Object.keys(__J).filter((k) => k.startsWith(p)).map((k) => [k.slice(p.length, -5), __J[k]]));
  const phases: any = {};
  for (const [k, v] of Object.entries(dir("phases/"))) { const [s, n] = k.split("/"); (phases[s] ??= {})[n] = v; }
  const raw: any = {}; for (const n of "game help resources enemies buildings town jokers events music".split(" ")) raw[n] = __J[n + ".json"];
  const m = mergeHeroes(__J["units.json"], __J["tools.json"], dir("heroes/"));
  withHeroData(loadGameData({ ...raw, units: m.units, tools: m.tools, scenarios: dir("scenarios/"), phases }), { skills: __J["skills.json"], progression: __J["progression.json"] });
}
`;

const r = await build({
  stdin: { contents: entry, resolveDir: SRC, loader: "ts" },
  bundle: true, format: "iife", globalName: "G", write: false, minify: true,
  define: { "import.meta.env.DEV": "false" },
plugins:[{name:'j',setup(b){
 b.onResolve({filter:/\.json$/},a=>{const p=path.join(a.resolveDir,a.path).split(path.sep).join('/').split('data/json/')[1];if(p)return{path:p,namespace:'j'}});
 b.onResolve({filter:/^\.\/resources$/},a=>/[\\/]i18n[\\/]/.test(a.importer)?{path:'L',namespace:'l'}:undefined);
 b.onLoad({filter:/.*/,namespace:'j'},a=>({contents:`module.exports=__J[${JSON.stringify(a.path)}]`}));
 b.onLoad({filter:/.*/,namespace:'l'},()=>({contents:'export const RESOURCES=__L'}));}}]
});
const code = `<script>function gameCheck(__J,__L){${r.outputFiles[0].text};G.check()}</script>`.replace(/<\/script(?=.)(?!>$)/g, "<\\/script");
const html = fs.readFileSync(HTML, "utf8");
const old = /<script>function gameCheck[\s\S]*?<\/script>/;
if (!old.test(html)) throw new Error("Bloc des règles introuvable dans " + HTML);
fs.writeFileSync(HTML, html.replace(old, () => code));
console.log("Règles de l'éditeur mises à jour.");
