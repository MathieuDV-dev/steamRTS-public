/*
 * FUSION DES HÉROS — versent les fichiers data/json/heroes/<id>.json dans `units` et `tools`, avec héritage (`extends`).
 * Module PUR (aucune connaissance du jeu) : data/heroData.ts le ré-exporte, les tests l'appellent directement.
 *
 * HÉRITAGE. Un héros peut dire "extends": "<id>" : l'id d'un autre héros, ou d'une unité de units.json. Son fichier n'écrit alors
 * que ce qui CHANGE ; le reste vient du parent. La fusion suit JSON Merge Patch (RFC 7386) :
 *   - les objets se fusionnent en profondeur (hero > tree > <branche> > nodes > <nœud> > maxLevel…) ;
 *   - tout le reste REMPLACE le parent, tableaux compris (effects, skills, startTools : écrits en entier) ;
 *   - `null` SUPPRIME la clé du parent : "pied-sur": null retire ce nœud de l'arbre, "hero": null en fait une unité ordinaire.
 * La fusion se fait sur le JSON brut, AVANT la localisation et la validation : le résultat est validé comme n'importe quelle unité.
 *
 * OBJETS (`items`). Un objet est global (tools.json, un seul exemplaire par id). Un enfant hérite des objets de son parent sans
 * les recopier ; il peut en ajouter de nouveaux (ids neufs) ou en retirer ("id": null). Il ne peut PAS en modifier un : ce serait
 * modifier celui du parent (donnez-lui un autre id). Quand l'enfant utilise un objet hérité réservé au parent
 * (tools.json > units: ["garreth"]), son id est ajouté à la liste `units` de l'objet.
 *
 * Le champ `extends` reste sur l'unité fusionnée : data/localize.ts s'en sert pour retrouver les textes du parent.
 */
import { DataError } from "./loader";

type Dict = Record<string, unknown>;
const isObject = (x: unknown): x is Dict => !!x && typeof x === "object" && !Array.isArray(x);
const isString = (x: unknown): x is string => typeof x === "string";
const has = (o: object, k: string): boolean => Object.prototype.hasOwnProperty.call(o, k);

/** Retire récursivement les clés qui commencent par "_" (nos « commentaires » JSON). */
export function stripComments<T>(value: T): T {
	if (Array.isArray(value)) return value.map(stripComments) as unknown as T;
	if (value && typeof value === "object") {
		return Object.fromEntries(
			Object.entries(value)
				.filter(([k]) => !k.startsWith("_"))
				.map(([k, v]) => [k, stripComments(v)]),
		) as T;
	}
	return value;
}

/** JSON Merge Patch (RFC 7386) : fusionne `patch` dans `base` sans les modifier (le résultat est une copie). */
export function mergePatch(base: unknown, patch: unknown): unknown {
	if (!isObject(patch)) return structuredClone(patch); // un scalaire ou un tableau remplace tout
	const out: Dict = isObject(base) ? structuredClone(base) : {};
	for (const [key, value] of Object.entries(patch)) {
		if (key === "__proto__") continue;
		if (value === null) delete out[key];
		else out[key] = mergePatch(out[key], value);
	}
	return out;
}

interface Resolved {
	/** L'unité complète, héritage appliqué, sans `items`. */
	unit: Dict;
	/** Tous les objets du héros : hérités et propres. */
	items: Dict;
	/** Les ids des objets que CE fichier ajoute (les seuls qu'il enregistre dans tools). */
	own: string[];
	/** Les parents, du plus proche au plus lointain. */
	ancestors: string[];
}

/** Sépare chaque fichier héros en unité (avec son bloc hero) et objets, sans écraser units.json ni tools.json. */
export function mergeHeroes(units: object, tools: object, files: Record<string, unknown>): { units: Dict; tools: Dict } {
	const mergedUnits: Dict = { ...units };
	const mergedTools: Dict = { ...tools };
	const errors: string[] = [];
	const clean: Record<string, Dict> = {};
	for (const [id, file] of Object.entries(files)) clean[id] = isObject(file) ? stripComments(file) : {};
	const known = units as Dict;

	/** Les ancêtres d'une unité de units.json qui hérite elle-même (un héros déjà fusionné). */
	const unitLineage = (id: string): string[] => {
		const out: string[] = [];
		let next = (known[id] as Dict | undefined)?.extends;
		while (isString(next) && !out.includes(next) && isObject(known[next])) {
			out.push(next);
			next = (known[next] as Dict).extends;
		}
		return out;
	};

	const done = new Map<string, Resolved>();
	const resolve = (id: string, stack: string[]): Resolved | null => {
		const cached = done.get(id);
		if (cached) return cached;
		const at = `heroes/${id}.json`;
		const { extends: parentId, items, ...own } = clean[id];
		const ownItems: Dict = isObject(items) ? items : {};
		let result: Resolved;
		if (parentId === undefined) {
			result = { unit: structuredClone(own), items: structuredClone(ownItems), own: Object.keys(ownItems), ancestors: [] };
		} else {
			if (!isString(parentId) || parentId === "") {
				errors.push(`${at} : extends doit être l'id d'un autre héros ou d'une unité de units.json.`);
				return null;
			}
			if (parentId === id || stack.includes(parentId)) {
				errors.push(`${at} : héritage en boucle : ${[...stack, id, parentId].join(" -> ")}.`);
				return null;
			}
			let parent: { unit: Dict; items: Dict; ancestors: string[] };
			if (has(clean, parentId)) {
				const r = resolve(parentId, [...stack, id]);
				if (!r) return null; // la raison est déjà notée
				parent = { unit: r.unit, items: r.items, ancestors: [parentId, ...r.ancestors] };
			} else if (isObject(known[parentId])) {
				parent = { unit: stripComments(known[parentId] as Dict), items: {}, ancestors: [parentId, ...unitLineage(parentId)] };
			} else {
				errors.push(`${at} : extends « ${parentId} » n'existe pas (ni dans heroes/, ni dans units.json).`);
				return null;
			}
			for (const [toolId, value] of Object.entries(ownItems)) {
				if (value !== null && has(parent.items, toolId))
					errors.push(`${at} : l'objet « ${toolId} » est hérité de « ${parentId} » : donnez-lui un autre id, ou écrivez "${toolId}": null pour le retirer.`);
			}
			const unit = mergePatch(parent.unit, own) as Dict;
			unit.extends = parentId;
			if (Array.isArray(unit.startTools)) {
				unit.startTools = unit.startTools.filter((toolId) => !(typeof toolId === "string" && ownItems[toolId] === null));
			}
			result = {
				unit,
				items: mergePatch(parent.items, ownItems) as Dict,
				own: Object.keys(ownItems).filter((k) => ownItems[k] !== null && !has(parent.items, k)),
				ancestors: parent.ancestors,
			};
		}
		done.set(id, result);
		return result;
	};

	for (const id of Object.keys(clean)) {
		const r = resolve(id, []);
		if (!r) continue;
		if (id in mergedUnits) errors.push(`heroes/${id}.json : l'id « ${id} » existe déjà dans units.json ou dans un autre héros.`);
		mergedUnits[id] = r.unit;
		for (const toolId of r.own) {
			if (toolId in mergedTools) errors.push(`heroes/${id}.json : l'objet « ${toolId} » existe déjà dans tools.json ou dans un autre héros.`);
			mergedTools[toolId] = r.items[toolId];
		}
	}

	// Un objet réservé au parent (units: ["garreth"]) doit aussi servir à l'enfant qui l'utilise : on y ajoute son id.
	for (const [id, r] of done) {
		if (r.ancestors.length === 0) continue;
		const startTools = Array.isArray(r.unit.startTools) ? r.unit.startTools.filter(isString) : [];
		const used = new Set<string>([...Object.keys(r.items), ...startTools]);
		for (const toolId of used) {
			const tool = mergedTools[toolId];
			if (!isObject(tool) || !Array.isArray(tool.units)) continue;
			const allowed = tool.units as unknown[];
			if (allowed.includes(id) || !r.ancestors.some((a) => allowed.includes(a))) continue;
			mergedTools[toolId] = { ...tool, units: [...allowed, id] };
		}
	}

	if (errors.length) throw new DataError(`Données de héros invalides :\n- ${errors.join("\n- ")}`);
	return { units: mergedUnits, tools: mergedTools };
}
