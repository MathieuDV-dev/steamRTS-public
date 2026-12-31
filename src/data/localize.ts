/*
 * TEXTES DES DONNÉES — les JSON de src/data ne contiennent plus de texte lu par le joueur : noms, descriptions, histoires,
 * évènements, aide… sont dans src/locales/<langue>/<fichier>.json (units.json, tools.json, buildings.json…).
 *
 * Ce fichier les rattache aux données au chargement : chaque champ de texte (`label`, `help`, `lore`, `name`…) devient un
 * ACCESSEUR qui appelle t() à chaque lecture. Le reste du code lit donc toujours `def.label` comme avant, et le texte suit
 * la langue en cours sans rien recharger. Un champ facultatif (help, lore, labelFemale…) n'existe que si la langue de secours
 * (le français) le fournit.
 *
 * Les clés : « fichier:id.champ » (units:ouvrier.label, tools:sac.description, events:attaque-loups.title…).
 * Les textes à trous remplis par le code lui-même (events : {count}, help : {unit}) gardent UNE accolade : ce ne sont pas des
 * {{variables}} de t().
 */
import { bundleOf, hasText, t } from "../i18n";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- le contenu des JSON est validé à la main (voir loader.ts)
type Loose = Record<string, any>;

/** Pose `obj[prop]` comme accesseur du texte `key` (énumérable : JSON.stringify, structuredClone et {...obj} le lisent). */
export function defineText(obj: Loose, prop: string, key: string): void {
	Object.defineProperty(obj, prop, { get: () => t(key), enumerable: true, configurable: true });
}

/** Pour chaque entrée de `table`, attache les champs de `props` (propriété -> fin de clé) quand le français les fournit. */
export function localizeTable(table: Loose, ns: string, props: Record<string, string>, prefix = ""): void {
	for (const [id, entry] of Object.entries(table)) {
		if (!entry || typeof entry !== "object") continue;
		for (const [prop, suffix] of Object.entries(props)) {
			const key = `${ns}:${prefix}${id}.${suffix}`;
			if (hasText(key)) defineText(entry, prop, key);
		}
	}
}

const UNIT_TEXTS = { label: "label", labelFemale: "label_female", labelNeutral: "label_neutral", labelPlural: "label_plural", help: "help", lore: "lore" };

/** Unités et héros (le texte de l'arbre de compétences d'un héros est dans units.json de la langue, sous « tree »). */
export function localizeUnits(units: Loose): void {
	localizeTable(units, "units", UNIT_TEXTS);
	const ancestorsOf = (id: string): string[] => {
		const out: string[] = [];
		let parent = units[id]?.extends;
		while (typeof parent === "string" && !out.includes(parent) && units[parent]) {
			out.push(parent);
			parent = units[parent].extends;
		}
		return out;
	};
	const inheritedKey = (id: string, suffix: string): string | undefined =>
		ancestorsOf(id).map((parent) => `units:${parent}.${suffix}`).find((key) => hasText(key));

	for (const [id, u] of Object.entries<Loose>(units)) {
		if (!u || typeof u !== "object") continue;
		const labelSource = hasText(`units:${id}.label`) ? id : ancestorsOf(id).find((parent) => hasText(`units:${parent}.label`));
		if (labelSource) {
			for (const [prop, suffix] of Object.entries(UNIT_TEXTS)) {
				if (prop !== "label" && prop !== "labelFemale" && prop !== "labelNeutral" && prop !== "labelPlural") continue;
				const key = `units:${labelSource}.${suffix}`;
				if (hasText(key)) defineText(u, prop, key);
				else if (prop !== "label") delete u[prop];
			}
		}
		for (const prop of ["help", "lore"] as const) {
			if (!hasText(`units:${id}.${prop}`)) {
				const key = inheritedKey(id, prop);
				if (key) defineText(u, prop, key);
			}
		}
		for (const [bid, branch] of Object.entries<Loose>(u?.hero?.tree ?? {})) {
			const base = `units:${id}.tree.${bid}`;
			if (hasText(`${base}.label`)) defineText(branch, "label", `${base}.label`);
			else {
				const key = inheritedKey(id, `tree.${bid}.label`);
				if (key) defineText(branch, "label", key);
			}
			const nodes = branch.nodes ?? {};
			localizeTable(nodes, "units", { label: "label", description: "description" }, `${id}.tree.${bid}.nodes.`);
			for (const [nodeId, node] of Object.entries<Loose>(nodes)) {
				for (const prop of ["label", "description"] as const) {
					if (hasText(`units:${id}.tree.${bid}.nodes.${nodeId}.${prop}`)) continue;
					const key = inheritedKey(id, `tree.${bid}.nodes.${nodeId}.${prop}`);
					if (key) defineText(node, prop, key);
				}
			}
		}
	}
}

export const localizeTools = (tools: Loose): void => localizeTable(tools, "tools", { label: "label", description: "description", effectText: "effectText" });
export const localizeBuildings = (b: Loose): void => localizeTable(b, "buildings", { label: "label", lore: "lore" });
export const localizeJokers = (j: Loose): void => localizeTable(j, "jokers", { label: "label", description: "description" });
export const localizeResources = (r: Loose, foods: Loose): void => {
	localizeTable(r, "resources", { label: "label" }, "resource.");
	localizeTable(foods, "resources", { label: "label", plural: "plural" }, "food.");
};
export const localizeEnemies = (e: Loose): void => localizeTable(e, "enemies", { label: "label" });
export const localizeTerrains = (t_: Loose): void => localizeTable(t_, "terrains", { label: "label", blockedText: "blockedText" });
export const localizeVeils = (v: Loose): void => localizeTable(v, "veils", { label: "label", announce: "announce", blockedText: "blockedText" });
export const localizeSkills = (s: Loose): void => localizeTable(s, "skills", { label: "label", description: "description" });

export function localizeEvents(events: Loose): void {
	localizeTable(events, "events", { title: "title", text: "text" });
	for (const [id, e] of Object.entries<Loose>(events)) {
		(e?.options ?? []).forEach((o: Loose, i: number) => {
			for (const f of ["label", "result"]) if (hasText(`events:${id}.options.${i}.${f}`)) defineText(o, f, `events:${id}.options.${i}.${f}`);
		});
	}
}

export function localizeScenarios(scenarios: Loose): void {
	localizeTable(scenarios, "scenarios", { name: "name" });
	for (const [sid, s] of Object.entries<Loose>(scenarios)) {
		for (const r of s?.resources ?? []) {
			const key = `scenarios:${sid}.resources.${r.id}.name`;
			if (hasText(key)) defineText(r, "name", key);
		}
		(s?.objectives ?? []).forEach((o: Loose, i: number) => {
			const key = `scenarios:${sid}.objectives.${o.id ?? i + 1}.text`; // le texte d'un objectif (obligatoire pour `signal`, facultatif ailleurs)
			if (hasText(key)) defineText(o, "text", key);
		});
		for (const tile of s?.tiles ?? []) {
			const key = `scenarios:${sid}.tiles.${tile.id}.text`;
			if (hasText(key)) defineText(tile, "text", key);
		}
	}
}

/* ---------- Documentation F1 (help.json) ---------- */

const indices = (node: unknown): string[] => Object.keys((node ?? {}) as object).sort((a, b) => Number(a) - Number(b));

/**
 * Reconstruit `help` (intro, words, noSelection, unit, general) : la FORME vient des textes du français (sections et lignes),
 * les CONDITIONS de src/data/json/help.json (`conditions` : chemin d'une ligne -> condition). Chaque texte est un accesseur.
 */
export function buildHelp(raw: Loose): Loose {
	const bundle = bundleOf("help") as Loose;
	const conditions: Record<string, string> = raw?.conditions ?? {};
	const help: Loose = {};
	defineText(help, "intro", "help:intro");
	help.words = {};
	for (const w of Object.keys(bundle.words ?? {})) defineText(help.words, w, `help:words.${w}`);

	const sections = (path: string): Loose[] =>
		indices((path.split(".").reduce((n, k) => n?.[k], bundle) as Loose) ?? {}).map((si) => {
			const sp = `${path}.${si}`;
			const node = sp.split(".").reduce((n, k) => n?.[k], bundle) as Loose;
			const section: Loose = {};
			defineText(section, "heading", `help:${sp}.heading`);
			section.lines = indices(node.lines).map((li) => {
				const lp = `${sp}.lines.${li}`;
				const line: Loose = {};
				if (conditions[lp]) line.when = conditions[lp];
				defineText(line, "text", `help:${lp}`);
				return line;
			});
			return section;
		});

	help.noSelection = { sections: sections("noSelection.sections") };
	defineText(help.noSelection, "title", "help:noSelection.title");
	help.unit = { sections: sections("unit.sections") };
	defineText(help.unit, "title", "help:unit.title");
	help.general = sections("general.sections");
	return help;
}
