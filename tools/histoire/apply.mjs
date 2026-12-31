/*
 * APPLIQUE « L'HISTOIRE DE LA BASE » (tuto de combat, rebouteux, phases 2 et 3, dispensaire) à ton dépôt.
 * Voir src/data/docs/HISTOIRE-DE-BASE.md.
 *
 * Usage : dézipper le paquet à la racine du dépôt, puis `node tools/histoire/apply.mjs`.
 * Tout le dossier tools/histoire/ peut être supprimé ensuite (il ne sert qu'une fois).
 *
 * Ce que fait le script :
 *  1. RETOUCHES DU MOTEUR (quelques lignes dans 8 fichiers .ts) : un joker peut enchaîner un évènement (`then.joker`) ; une attaque
 *     à 0 fait 0 dégât ; un bâtiment peut exiger une condition d'histoire (`requires.if`) ; un nouvel effet de bâtiment `heal` (déclaré,
 *     décrit et validé : le système qui soigne reste à écrire).
 *  2. FUSION DES JSON : tools/histoire/merge/<chemin du fichier> est fusionné DANS ton fichier existant. Tes valeurs sont conservées ;
 *     seules les clés absentes sont ajoutées. Deux préfixes dans un fragment : « !clé » remplace la valeur, « +clé » ajoute à une liste
 *     (sans doublon). Les fichiers sont réécrits avec LEUR indentation et LEURS fins de ligne.
 *  3. town.json : un emplacement de dispensaire à chaque niveau de campement.
 *  4. data.test.ts : la liste des scénarios du jeu (deux de plus).
 *
 * Sécurité : TOUT OU RIEN (une retouche impossible = rien n'est écrit, et le message dit laquelle) ; on peut le relancer sans risque
 * (ce qui est déjà fait est reconnu et sauté).
 */
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));

function findRoot() {
	for (const start of [HERE, process.cwd()]) {
		let dir = resolve(start);
		for (;;) {
			if (existsSync(join(dir, "package.json")) && existsSync(join(dir, "src", "engine"))) return dir;
			const up = dirname(dir);
			if (up === dir) break;
			dir = up;
		}
	}
	return null;
}

const root = findRoot();
if (!root) {
	console.error("Dépôt introuvable : lancez le script depuis le dépôt (dossier avec package.json et src/engine).");
	process.exit(1);
}

/* ---------- Fichiers lus une fois, retouchés en mémoire (fins de ligne « \n » le temps du calcul) ---------- */

const files = new Map(); // chemin relatif -> { original, text, crlf }
const problems = [];
let done = 0;
let skipped = 0;

function open(rel) {
	if (files.has(rel)) return files.get(rel);
	const path = join(root, rel);
	if (!existsSync(path)) {
		problems.push(`${rel} : fichier introuvable`);
		files.set(rel, null);
		return null;
	}
	const original = readFileSync(path, "utf8");
	const crlf = original.includes("\r\n");
	const f = { original, text: crlf ? original.replace(/\r\n/g, "\n") : original, crlf };
	files.set(rel, f);
	return f;
}

/** Remplace UNE occurrence d'une ligne (ou d'un morceau court). `done` : repère qui dit « c'est déjà fait ». */
function edit(rel, find, replace, doneMarker) {
	const f = open(rel);
	if (!f) return;
	if (f.text.includes(doneMarker)) return void skipped++;
	const count = f.text.split(find).length - 1;
	if (count !== 1) return void problems.push(`${rel} : ${count === 0 ? "texte à retoucher introuvable" : `texte présent ${count} fois`} : ${find.split("\n")[0]}`);
	f.text = f.text.replace(find, () => replace);
	done++;
}

/* ---------- 1. Le moteur ---------- */

edit(
	"src/engine/systems/events.ts",
	`				ctx.say(t("eventPrompts:jokerUsed", { label: joker.label, left: left > 0 ? t("eventPrompts:jokerLeft", { n: left }) : t("eventPrompts:jokerNone") }));
			},`,
	`				ctx.say(t("eventPrompts:jokerUsed", { label: joker.label, left: left > 0 ? t("eventPrompts:jokerLeft", { n: left }) : t("eventPrompts:jokerNone") }));
				if (def.then?.joker) chain(ctx, def.then.joker); // le joker « gagne » comme un combat : la suite de l'histoire peut s'enchaîner
			},`,
	"def.then?.joker",
);

edit("src/engine/types.ts", "then?: { victory?: Id; defeat?: Id; fled?: Id };", "then?: { victory?: Id; defeat?: Id; fled?: Id; joker?: Id };", "fled?: Id; joker?: Id");
edit(
	"src/engine/types.ts",
	`	/** Condition pour que le bâtiment soit proposé (ex. { townLevel: 2 }). */
	requires?: { townLevel?: number };`,
	`	/** Condition pour que le bâtiment soit proposé : niveau du campement ({ townLevel: 2 }) et/ou condition d'histoire ({ if: { choice: "dispensaire" } }). */
	requires?: { townLevel?: number; if?: Condition };`,
	"requires?: { townLevel?: number; if?: Condition }",
);
edit(
	"src/engine/types.ts",
	`	| { type: "reopen"; amount: number; gatherSeconds?: number }
	| ({ type: "modifier" } & Modifier);`,
	`	| { type: "reopen"; amount: number; gatherSeconds?: number }
	/** Soigne \`amount\` PV toutes les \`everySeconds\` secondes les unités qui sont sur le campement. Le système qui le lit n'existe pas encore (les PV ne durent pas hors combat). */
	| { type: "heal"; amount: number; everySeconds: number }
	| ({ type: "modifier" } & Modifier);`,
	'type: "heal"; amount: number',
);

edit("src/data/loader.ts", 'for (const k of ["victory", "defeat", "fled"]) {', 'for (const k of ["victory", "defeat", "fled", "joker"]) {', '"fled", "joker"');

edit(
	"src/engine/systems/effects.ts",
	`import type { BuildingDef, BuildingEffect, Id, World } from "../types";
import { t } from "../../i18n";`,
	`import type { BuildingDef, BuildingEffect, Id, World } from "../types";
import { holds } from "./conditions";
import { t } from "../../i18n";`,
	'import { holds } from "./conditions";',
);
edit(
	"src/engine/systems/effects.ts",
	`/** Pourquoi ce bâtiment n'est pas encore accessible (null = il l'est). Ex. la trésorerie exige un campement de niveau 2. */
export function requirementProblem(ctx: GameContext, key: Id, w: World = ctx.world): string | null {
	const def = ctx.data.buildings[key];
	const level = def?.requires?.townLevel;
	if (level !== undefined && w.townLevel < level) return t("construction:locked", { label: def.label, level });
	return null;
}`,
	`/**
 * Pourquoi ce bâtiment n'est pas encore accessible (null = il l'est). Ex. la trésorerie exige un campement de niveau 2 ;
 * le dispensaire exige un choix d'histoire (\`requires.if\`, même grammaire que les conditions des évènements : voir conditions.ts).
 */
export function requirementProblem(ctx: GameContext, key: Id, w: World = ctx.world): string | null {
	const def = ctx.data.buildings[key];
	const level = def?.requires?.townLevel;
	if (level !== undefined && w.townLevel < level) return t("construction:locked", { label: def.label, level });
	if (def?.requires?.if && !holds({ state: ctx.state, world: w }, def.requires.if)) return t("construction:lockedStory", { label: def.label });
	return null;
}`,
	"construction:lockedStory",
);

edit(
	"src/engine/systems/expeditions.ts",
	".filter(([id, b]) => (slots[id] ?? 0) > 0 && (b.requires?.townLevel ?? 1) <= 1)",
	".filter(([id, b]) => (slots[id] ?? 0) > 0 && (b.requires?.townLevel ?? 1) <= 1 && holds(ctx, b.requires?.if))",
	"holds(ctx, b.requires?.if)",
);
edit(
	"src/engine/systems/expeditions.ts",
	'import { normalizeGroups } from "./groups";',
	'import { holds } from "./conditions";\nimport { normalizeGroups } from "./groups";',
	'import { holds } from "./conditions";',
);

edit(
	"src/data/checkContent.ts",
	'const EFFECT_TYPES = ["storage", "food", "recruit", "modifier", "expedition", "craft", "reopen"];',
	'const EFFECT_TYPES = ["storage", "food", "recruit", "modifier", "expedition", "craft", "reopen", "heal"];',
	'"reopen", "heal"]',
);
edit(
	"src/data/checkContent.ts",
	`			case "expedition":
				break;
			default:`,
	`			case "expedition":
				break;
			case "heal":
				if (!(e.amount > 0)) out.push(\`\${where} : heal demande amount > 0\`);
				if (!(e.everySeconds > 0)) out.push(\`\${where} : heal demande everySeconds > 0\`);
				break;
			default:`,
	"heal demande amount",
);
edit(
	"src/data/checkContent.ts",
	'		if (level !== undefined && typeof level !== "number") out.push(`buildings.json : "${id}".requires.townLevel doit être un nombre`);',
	'		if (level !== undefined && typeof level !== "number") out.push(`buildings.json : "${id}".requires.townLevel doit être un nombre`);\n		if (b.requires?.if !== undefined) checkCondition(b.requires.if, `buildings.json : "${id}".requires.if`, (ok, message) => ok || out.push(message));',
	"requires.if`, (ok, message)",
);
edit("src/data/checkContent.ts", 'import { STATS } from "../engine/systems/stats";', 'import { STATS } from "../engine/systems/stats";\nimport { checkCondition } from "./validateStory";', 'import { checkCondition } from "./validateStory";');

edit(
	"src/engine/systems/effectText.ts",
	`		case "food":
			return null;
	}
}`,
	`		case "heal":
			return t("effects:heal", { amount: e.amount, every: t("common:seconds", { count: e.everySeconds }) });
		case "food":
			return null;
	}
}`,
	'"effects:heal"',
);

edit(
	"src/engine/combat.ts",
	"const damage = (base: number, s: Settings, rng: Rng): number => Math.max(1, Math.round(base * (1 + (rng() * 2 - 1) * s.variance)));",
	"/** Une attaque de 0 fait 0 dégât (un ennemi inoffensif, comme l'ours malade du tuto) ; sinon au moins 1. */\nconst damage = (base: number, s: Settings, rng: Rng): number => (base <= 0 ? 0 : Math.max(1, Math.round(base * (1 + (rng() * 2 - 1) * s.variance))));",
	"Une attaque de 0 fait 0 dégât",
);
edit(
	"src/engine/combat.ts",
	"const afterDefense = (raw: number, target: Fighter): number => Math.max(1, raw - (target.defense ?? 0));",
	"const afterDefense = (raw: number, target: Fighter): number => (raw <= 0 ? 0 : Math.max(1, raw - (target.defense ?? 0)));",
	"(raw <= 0 ? 0",
);
edit("src/engine/combat.ts", "if (victim.defending) d = Math.max(1, Math.round(d * s.defendFactor));", "if (victim.defending && d > 0) d = Math.max(1, Math.round(d * s.defendFactor));", "victim.defending && d > 0");

edit(
	"src/engine/__tests__/data.test.ts",
	'["base", "carriere", "convoi", "survie"]',
	'["base", "carriere", "convoi", "rebouteux", "survie", "tuto-combat"]',
	'"rebouteux", "survie", "tuto-combat"',
);

/* ---------- 2. Fusion des JSON ---------- */

const isObj = (x) => x && typeof x === "object" && !Array.isArray(x);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** Fusionne `frag` dans `target` : on ajoute ce qui manque, on ne remplace rien, sauf « !clé » ; « +clé » ajoute à une liste. */
function merge(target, frag) {
	for (const [raw, value] of Object.entries(frag)) {
		const mode = raw[0] === "!" || raw[0] === "+" ? raw[0] : "";
		const key = mode ? raw.slice(1) : raw;
		if (mode === "+") {
			const list = (target[key] ??= []);
			for (const item of value) if (!list.some((x) => same(x, item))) list.push(item);
		} else if (mode === "!") target[key] = value;
		else if (isObj(value) && isObj(target[key])) merge(target[key], value);
		else if (!(key in target)) target[key] = value;
	}
}

function walk(dir) {
	return readdirSync(dir).flatMap((name) => {
		const p = join(dir, name);
		return statSync(p).isDirectory() ? walk(p) : [p];
	});
}

const mergeDir = join(HERE, "merge");
const jsonChanged = new Map(); // chemin relatif -> texte JSON final
for (const fragPath of walk(mergeDir)) {
	const rel = relative(mergeDir, fragPath).split("\\").join("/");
	const f = open(rel);
	if (!f) continue;
	const frag = JSON.parse(readFileSync(fragPath, "utf8"));
	let data;
	try {
		data = JSON.parse(f.text);
	} catch (e) {
		problems.push(`${rel} : JSON illisible (${e.message})`);
		continue;
	}
	merge(data, frag);
	const indent = /^\n?(\t+|( {2,}))\S/m.exec(f.text)?.[1];
	const unit = !indent ? "\t" : indent[0] === "\t" ? "\t" : " ".repeat(indent.length);
	const out = JSON.stringify(data, null, unit) + (f.text.endsWith("\n") ? "\n" : "");
	if (out === f.text) skipped++;
	else {
		f.text = out;
		done++;
	}
}

/* ---------- 3. town.json : un emplacement de dispensaire par niveau ---------- */
{
	const f = open("src/data/json/town.json");
	if (f) {
		const data = JSON.parse(f.text);
		let changed = false;
		for (const level of data.levels ?? []) {
			level.slots ??= {};
			if (!("dispensaire" in level.slots)) {
				level.slots.dispensaire = 1;
				changed = true;
			}
		}
		if (changed) {
			const indent = /^\n?(\t+|( {2,}))\S/m.exec(f.text)?.[1];
			const unit = !indent || indent[0] === "\t" ? "\t" : " ".repeat(indent.length);
			f.text = JSON.stringify(data, null, unit) + (f.text.endsWith("\n") ? "\n" : "");
			done++;
		} else skipped++;
	}
}


/* ---------- 4. Documentation : index et BATIMENTS.md ---------- */

edit(
	"src/data/docs/README.md",
	"| `../json/heroes/*.json`",
	"| `../json/scenarios/tuto-combat.json`, `rebouteux.json` | L'histoire de la base (tuto de combat, rebouteux, dispensaire) : voir [HISTOIRE-DE-BASE.md](./HISTOIRE-DE-BASE.md) |\n| `../json/heroes/*.json`",
	"HISTOIRE-DE-BASE.md",
);
{
	const f = open("src/data/docs/BATIMENTS.md");
	const marker = "## Débloquer un bâtiment par l'histoire";
	if (f && !f.text.includes(marker)) {
		f.text = `${f.text.replace(/\n*$/, "\n")}
${marker} (requires.if) et soigner (heal)

\`requires\` accepte, en plus de \`townLevel\`, une **condition d'histoire** \`if\` : la même grammaire que les conditions des évènements
(\`choice\`, \`score\`, \`phase\`, \`all\` / \`any\` / \`not\` : voir « HISTOIRE - choix éthiques et conséquences.md »).
Tant qu'elle est fausse, le bâtiment n'est proposé ni dans le menu Construire ni dans la cargaison d'une expédition.

\`\`\`json
"dispensaire": {
	"cost": { "gold": 40, "wood": 30 }, "seconds": 20,
	"requires": { "if": { "choice": "dispensaire" } },
	"effects": [{ "type": "heal", "amount": 1, "everySeconds": 8 }],
	"category": "soins"
}
\`\`\`

- Un « fait » d'histoire est un choix à une seule option dans \`story.json\`, posé par une récompense \`setChoice\` d'un scénario, d'une phase ou d'un évènement.
- \`heal\` : \`amount\` PV toutes les \`everySeconds\` secondes pour les unités du campement (1 jour de jeu = 8 secondes). L'effet est déclaré,
  validé et décrit, mais **le système qui soigne n'existe pas encore** (les PV ne durent pas hors combat) : voir « Ce qui demande du code ».
- Une catégorie nouvelle (\`soins\`) se nomme dans \`locales/<langue>/buildMenu.json\` > \`categories\`.
`;
		done++;
	} else if (f) skipped++;
}

/* ---------- Écriture (tout ou rien) ---------- */

if (problems.length) {
	console.error("Rien n'a été modifié. Problèmes :\n- " + [...new Set(problems)].join("\n- "));
	console.error("\nEnvoyez ce message tel quel : la retouche sera adaptée au fichier réel.");
	process.exit(1);
}
for (const [rel, f] of files) {
	if (!f) continue;
	const text = f.crlf ? f.text.replace(/\n/g, "\r\n") : f.text;
	if (text !== f.original) writeFileSync(join(root, rel), text, "utf8");
}
console.log(`Histoire de la base : ${done} retouche(s) faite(s), ${skipped} déjà en place.`);
