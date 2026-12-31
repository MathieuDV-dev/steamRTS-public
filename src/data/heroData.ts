/*
 * DONNÉES DES HÉROS — fusion et validation.
 *
 * Un héros = un fichier data/json/heroes/<id>.json : une définition d'UNITÉ (comme units.json) + « hero » + « items ».
 *   mergeHeroes : verse chaque héros dans `units` et ses `items` dans `tools`, AVANT le validateur général (loader.ts) :
 *                 un héros est donc validé comme n'importe quelle unité, et son équipement comme n'importe quel objet.
 *   withHeroData : valide ce que loader.ts ne connaît pas (skills.json, progression.json, le bloc « hero » de chaque héros,
 *                 le champ « gender » de toutes les unités)
 *                 et les ajoute aux données du jeu. Les erreurs sont listées d'un coup, avec le fichier et le champ.
 */
import { isGenderSpec } from "../engine/gender";
import { STATS } from "../engine/systems/stats";
import type { GameData, HeroDef } from "../engine/types";
import { stripComments } from "./heroMerge";
export { mergeHeroes, mergePatch } from "./heroMerge";
import { localizeSkills } from "./localize";
import { DataError } from "./loader";

const isNum = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);

/** Valide et ajoute `skills` et `progression` aux données du jeu (déjà validées par loadGameData). */
export function withHeroData(data: GameData, raw: { skills: unknown; progression: unknown }): GameData {
	const errors: string[] = [];
	const need = (ok: unknown, message: string) => void (ok || errors.push(message));
	const skills = stripComments(raw.skills) as GameData["skills"];
	localizeSkills(skills);
	const progression = stripComments(raw.progression) as GameData["progression"];

	// progression.json
	const where = "progression.json";
	need(isNum(progression.maxLevel) && progression.maxLevel >= 1, `${where} : maxLevel doit être un nombre d'au moins 1.`);
	need(isNum(progression.xpFirstLevel) && progression.xpFirstLevel > 0, `${where} : xpFirstLevel doit être un nombre positif.`);
	need(isNum(progression.xpGrowth) && progression.xpGrowth >= 1, `${where} : xpGrowth doit être un nombre d'au moins 1.`);
	need(isNum(progression.pointsPerLevel) && progression.pointsPerLevel >= 0, `${where} : pointsPerLevel doit être un nombre positif ou nul.`);
	need(isNum(progression.xp?.combatPerFoe) && isNum(progression.xp?.discovery), `${where} : xp.combatPerFoe et xp.discovery doivent être des nombres.`);
	for (const id of progression.heroSkills ?? []) need(skills[id], `${where} : heroSkills « ${id} » n'existe pas dans skills.json.`);

	// skills.json
	for (const [id, s] of Object.entries(skills)) {
		const at = `skills.json > ${id}`;
		need(typeof s.label === "string" && s.label, `${at} : label manquant.`);
		need(s.cost?.stamina === undefined || (isNum(s.cost.stamina) && s.cost.stamina >= 0), `${at} : cost.stamina doit être un nombre positif ou nul.`);
		const e = s.effect as { type?: string; target?: string; power?: number; stat?: string; fraction?: number } | undefined;
		if (e?.type === "damage") {
			need(["single", "row", "all"].includes(e.target ?? ""), `${at} : effect.target doit être « single », « row » ou « all ».`);
			need(e.power === undefined || (isNum(e.power) && e.power > 0), `${at} : effect.power doit être un nombre positif.`);
		} else if (e?.type === "restore") {
			need(e.stat === "stamina", `${at} : effect.stat doit être « stamina ».`);
			need(isNum(e.fraction) && e.fraction > 0 && e.fraction <= 1, `${at} : effect.fraction doit être entre 0 (exclu) et 1.`);
		} else errors.push(`${at} : effect.type inconnu « ${e?.type} » (damage ou restore).`);
	}

	// genre des unités (units.json et heroes/*.json) : « random », « male », « female », « neutral » ou une liste
	for (const [kind, def] of Object.entries(data.units)) {
		const at = `${def.hero ? `heroes/${kind}.json` : `units.json > ${kind}`}`;
		need(
			def.gender === undefined || isGenderSpec(def.gender),
			`${at} : gender doit être « random », « male », « female », « neutral » ou une liste de ces genres (reçu ${JSON.stringify(def.gender)}).`,
		);
		for (const key of ["labelFemale", "labelNeutral"] as const) {
			const v = (def as unknown as Record<string, unknown>)[key];
			need(v === undefined || (typeof v === "string" && v !== ""), `${at} : ${key} doit être un texte.`);
		}
	}

	// bloc « hero » de chaque héros
	for (const [kind, def] of Object.entries(data.units)) {
		const hero = def.hero as HeroDef | undefined;
		if (!hero) continue;
		const at = `heroes/${kind}.json > hero`;
		need(isNum(hero.stamina) && hero.stamina > 0, `${at} : stamina doit être un nombre positif.`);
		need(isNum(hero.levelUp?.hp) && isNum(hero.levelUp?.attack), `${at} : levelUp.hp et levelUp.attack doivent être des nombres.`);
		for (const id of hero.skills ?? []) need(skills[id], `${at} : skills « ${id} » n'existe pas dans skills.json.`);
		const nodes = Object.values(hero.tree ?? {}).flatMap((b) => Object.entries(b.nodes ?? {}));
		const ids = nodes.map(([id]) => id);
		need(new Set(ids).size === ids.length, `${at} : un id de compétence est utilisé deux fois dans l'arbre.`);
		for (const [branchId, b] of Object.entries(hero.tree ?? {})) need(b.label, `${at} > tree > ${branchId} : label manquant.`);
		for (const [id, n] of nodes) {
			const nat = `${at} > ${id}`;
			need(n.label, `${nat} : label manquant.`);
			need(Number.isInteger(n.maxLevel) && n.maxLevel >= 1, `${nat} : maxLevel doit être un entier d'au moins 1.`);
			need(n.cost === undefined || (Number.isInteger(n.cost) && n.cost >= 1), `${nat} : cost doit être un entier d'au moins 1.`);
			need(Array.isArray(n.effects) && n.effects.length > 0, `${nat} : au moins un effet est nécessaire.`);
			for (const r of n.requires ?? []) {
				const target = nodes.find(([rid]) => rid === r.node);
				need(target, `${nat} : requires « ${r.node} » n'existe pas dans l'arbre.`);
				need(
					!target || (Number.isInteger(r.level) && r.level >= 1 && r.level <= target[1].maxLevel),
					`${nat} : requires « ${r.node} » demande un niveau impossible.`,
				);
			}
			for (const e of n.effects ?? []) {
				if ("unlockSkill" in e) {
					need(skills[e.unlockSkill], `${nat} : unlockSkill « ${e.unlockSkill} » n'existe pas dans skills.json.`);
					continue;
				}
				need(["self", "group", "supervised"].includes(e.target), `${nat} : target doit être « self », « group » ou « supervised ».`);
				need(STATS[e.stat], `${nat} : statistique inconnue « ${e.stat} » (connues : ${Object.keys(STATS).join(", ")}).`);
				need(e.op === "add" || e.op === "mul", `${nat} : op doit être « add » ou « mul ».`);
				need(isNum(e.value), `${nat} : value doit être un nombre.`);
				for (const res of e.resources ?? []) need(data.resources[res], `${nat} : ressource inconnue « ${res} ».`);
			}
		}
	}

	if (errors.length) throw new DataError(`Données de héros invalides :\n- ${errors.join("\n- ")}`);
	return { ...data, skills, progression };
}
