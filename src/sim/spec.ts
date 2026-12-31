/*
 * FICHIER DE SIMULATION — la forme d'un fichier simulations/*.json et son découpage en SÉRIES.
 *
 *   {
 *     "runs": 1000, "seed": 1, "ai": "attaque-simple",
 *     "allies": { "fantassin": 2, "garreth": { "level": 5, "ranks": { "lunette-precision": 3 } } },
 *     "foes":   [ { "enemy": "loup", "count": [2, 5, 30] } ],
 *     "set":    { "game.combat.rows.front": 5 },
 *     "vary":   { "tools.epee.attack": [2, 4, 6] }
 *   }
 *
 * Tout ce qui est une LISTE fait varier le cas : une série par valeur (produit de toutes les listes).
 *   - count d'un allié ou d'un ennemi : [2, 5, 30] ;
 *   - vary : { chemin: [valeurs] } ;
 *   - set  : { chemin: valeur } retouche fixe, pour toutes les séries.
 * Un chemin est « points » : soit dans les DONNÉES du jeu (enemies.loup.hp, tools.epee.attack, game.combat.rows.front,
 * skills.tromblon.cost.stamina…), qui doivent exister (une faute de frappe est refusée) ; soit dans le CAS lui-même, quand il
 * commence par allies. ou foes. (allies.fantassin.addTools, allies.garreth.level, foes.0.count, foes.0.row).
 * Les données du jeu ne sont jamais modifiées : chaque série travaille sur une copie.
 */
import type { GameData, Id } from "../engine/types";
import { AIS, SimError, runSeries, type AllySpec, type FoeSpec, type Series, type SeriesResult } from "./simulate";

type Count = number | number[];
type AllyInput = Omit<AllySpec, "count"> & { count?: Count };
type FoeInput = Omit<FoeSpec, "count"> & { count?: Count };

export interface SimSpec {
	name?: string;
	runs?: number;
	seed?: number;
	ai?: string;
	allies: Record<Id, Count | AllyInput>;
	foes: FoeInput[];
	set?: Record<string, unknown>;
	vary?: Record<string, unknown[]>;
}

export interface SpecResult {
	name: string;
	ai: string;
	runs: number;
	seed: number;
	results: SeriesResult[];
}

/** Garde-fou : un produit de listes qui explose lancerait des heures de calcul. */
const MAX_SERIES = 200;

/** Écrit `value` au bout d'un chemin « a.b.c ». `allowNew` : la dernière clé peut ne pas exister encore (cas) ; sinon c'est une faute de frappe. */
function setPath(root: unknown, path: string, value: unknown, allowNew: boolean): void {
	const keys = path.split(".");
	let node = root as Record<string, unknown>;
	for (const k of keys.slice(0, -1)) {
		const next = node[k];
		if (next === null || typeof next !== "object") throw new SimError(`« ${path} » : « ${k} » n'existe pas.`);
		node = next as Record<string, unknown>;
	}
	const last = keys[keys.length - 1];
	if (!allowNew && !(last in node)) throw new SimError(`« ${path} » : « ${last} » n'existe pas (faute de frappe ?).`);
	node[last] = value;
}

/** Une copie des données avec ces retouches ; sans retouche, les données elles-mêmes (rien à copier). */
function patchData(data: GameData, patches: Record<string, unknown>): GameData {
	if (Object.keys(patches).length === 0) return data;
	const copy = structuredClone(data);
	for (const [path, value] of Object.entries(patches)) setPath(copy, path, value, false);
	return copy;
}

const isCasePath = (path: string): boolean => path.startsWith("allies.") || path.startsWith("foes.");

function normalizeAllies(allies: SimSpec["allies"]): Record<Id, AllyInput> {
	return Object.fromEntries(
		Object.entries(allies).map(([kind, v]) => [kind, typeof v === "number" || Array.isArray(v) ? { count: v } : { ...v, count: v.count ?? 1 }]),
	);
}

interface Dim {
	path: string;
	values: unknown[];
}

const show = (v: unknown): string => (Array.isArray(v) ? v.join("+") : typeof v === "string" ? v : JSON.stringify(v));

/** Découpe un fichier en séries (une par combinaison de valeurs des listes). */
export function expandSpec(data: GameData, spec: SimSpec): Series[] {
	if (!spec.allies || typeof spec.allies !== "object" || Object.keys(spec.allies).length === 0) throw new SimError('"allies" doit lister au moins un allié.');
	if (!Array.isArray(spec.foes) || spec.foes.length === 0) throw new SimError('"foes" doit lister au moins un ennemi.');
	const allies = normalizeAllies(spec.allies);
	const foes = spec.foes.map((f) => ({ ...f, count: f.count ?? 1 }));

	const dims: Dim[] = [];
	for (const [kind, a] of Object.entries(allies)) if (Array.isArray(a.count)) dims.push({ path: `allies.${kind}.count`, values: a.count });
	foes.forEach((f, i) => {
		if (Array.isArray(f.count)) dims.push({ path: `foes.${i}.count`, values: f.count });
	});
	for (const [path, values] of Object.entries(spec.vary ?? {})) {
		if (!Array.isArray(values) || values.length === 0) throw new SimError(`vary « ${path} » doit être une liste non vide de valeurs.`);
		dims.push({ path, values });
	}
	const total = dims.reduce((n, d) => n * d.values.length, 1);
	if (total > MAX_SERIES) throw new SimError(`${total} séries : trop (maximum ${MAX_SERIES}). Réduisez les listes.`);

	const series: Series[] = [];
	for (let n = 0; n < total; n++) {
		// Le premier critère varie le plus lentement : les séries sortent dans l'ordre naturel de lecture.
		const chosen: unknown[] = new Array(dims.length);
		let rest = n;
		for (let j = dims.length - 1; j >= 0; j--) {
			chosen[j] = dims[j].values[rest % dims[j].values.length];
			rest = Math.floor(rest / dims[j].values.length);
		}
		const root = structuredClone({ allies, foes });
		const dataPatches: Record<string, unknown> = {};
		const apply = (path: string, value: unknown): void => {
			if (isCasePath(path)) setPath(root, path, value, true);
			else dataPatches[path] = value;
		};
		for (const [path, value] of Object.entries(spec.set ?? {})) apply(path, value);
		dims.forEach((d, j) => apply(d.path, chosen[j]));

		const label = dims.length
			? dims
					.map((d, j) => {
						const ally = /^allies\.(.+)\.count$/.exec(d.path);
						if (ally) return `${chosen[j]} ${ally[1]}`;
						const foe = /^foes\.(\d+)\.count$/.exec(d.path);
						if (foe) return `${chosen[j]} ${foes[Number(foe[1])].enemy}`;
						return `${d.path.replace(/^(allies|foes)\./, "")}=${show(chosen[j])}`;
					})
					.join(" | ")
			: `${Object.entries(root.allies)
					.map(([k, a]) => `${a.count} ${k}`)
					.join(", ")} contre ${root.foes.map((f) => `${f.count} ${f.enemy}`).join(", ")}`;

		series.push({ label, allies: root.allies as Record<Id, AllySpec>, foes: root.foes as FoeSpec[], data: patchData(data, dataPatches) });
	}
	return series;
}

export function runSpec(data: GameData, spec: SimSpec): SpecResult {
	const aiId = spec.ai ?? "attaque-simple";
	const ai = AIS[aiId];
	if (!ai) throw new SimError(`IA inconnue « ${aiId} » (disponibles : ${Object.keys(AIS).join(", ")}).`);
	const runs = spec.runs ?? 1000;
	if (!Number.isInteger(runs) || runs < 1) throw new SimError('"runs" doit être un entier >= 1.');
	const seed = spec.seed ?? 1;
	const results = expandSpec(data, spec).map((s) => runSeries(s, ai, runs, seed));
	return { name: spec.name ?? "simulation", ai: aiId, runs, seed, results };
}
