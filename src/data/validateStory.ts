/*
 * VALIDATION de l'histoire : story.json, les conditions (`if`) et les effets/récompenses.
 * Appelée par data/loader.ts, data/loadPhases.ts et data/validateTriggers.ts. Même principe que le reste du chargeur :
 * toutes les fautes d'un coup, avec le fichier et le champ.
 *
 * checkReward REMPLACE les trois validations de récompenses qui existaient (loader.ts pour les choix d'évènement, loader.ts pour
 * les récompenses de scénario, loadPhases.ts) : un nouveau type d'effet ne s'ajoute plus qu'ICI, dans applyReward et describeReward.
 */
import { ORDERS } from "../engine/systems/ordersConfig";
import { STATS } from "../engine/systems/stats";
import { STORY } from "../engine/systems/story";
import type { MusicData } from "../engine/types";
import { checkPlaylistRef } from "./validateMusic";

type Need = (ok: boolean, message: string) => void;
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- on valide à la main : le contenu est inconnu ici
type Loose = Record<string, any>;

const has = (o: object, k: unknown): boolean => typeof k === "string" && Object.prototype.hasOwnProperty.call(o, k);
const isNum = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const CONDITION_KEYS = ["choice", "score", "phase", "not", "all", "any"];

/** Une condition (voir engine/systems/conditions.ts). `where` : le début des messages. */
export function checkCondition(c: unknown, where: string, need: Need): void {
	if (!c || typeof c !== "object" || Array.isArray(c)) return need(false, `${where} : une condition doit être un objet (ex. { "choice": "garreth", "is": "robot" })`);
	const cond = c as Loose;
	const keys = CONDITION_KEYS.filter((k) => k in cond);
	need(keys.length === 1, `${where} : une condition a UNE clé parmi ${CONDITION_KEYS.join(", ")} (reçu : ${Object.keys(cond).join(", ") || "rien"})`);
	if (keys.length !== 1) return;

	if ("not" in cond) return checkCondition(cond.not, where, need);
	if ("all" in cond || "any" in cond) {
		const list = cond.all ?? cond.any;
		need(Array.isArray(list) && list.length > 0, `${where} : all / any demandent une liste non vide de conditions`);
		for (const x of Array.isArray(list) ? list : []) checkCondition(x, where, need);
		return;
	}
	if ("choice" in cond) {
		const known = has(STORY.choices, cond.choice);
		need(known, `${where} : condition, choix inconnu « ${cond.choice} » (story.json > choices)`);
		if (known && cond.is !== undefined) {
			const options = Object.keys(STORY.choices[cond.choice].options);
			for (const o of Array.isArray(cond.is) ? cond.is : [cond.is])
				need(options.includes(o), `${where} : condition, « ${o} » n'est pas une option de « ${cond.choice} » (${options.join(", ")})`);
		}
		return;
	}
	if ("score" in cond) {
		need(has(STORY.scores, cond.score), `${where} : condition, jauge inconnue « ${cond.score} » (story.json > scores)`);
		need(cond.gte !== undefined || cond.lte !== undefined, `${where} : condition sur la jauge « ${cond.score} » : il faut gte et / ou lte`);
		need(cond.gte === undefined || isNum(cond.gte), `${where} : gte doit être un nombre`);
		need(cond.lte === undefined || isNum(cond.lte), `${where} : lte doit être un nombre`);
		return;
	}
	need(Number.isInteger(cond.phase) && cond.phase >= 1, `${where} : phase doit être un entier >= 1`);
}

/** Les tables dont une récompense peut citer des ids. */
export interface RewardTables {
	resources: Loose;
	jokers: Loose;
	units: Loose;
	music: MusicData;
}

/** Une récompense de scénario ou un effet de choix d'évènement. */
export function checkReward(r: Loose, where: string, tables: RewardTables, need: Need): void {
	switch (r?.type) {
		case "income":
			return need(has(tables.resources, r.resource), `${where} : récompense income, ressource inconnue "${r.resource}"`);
		case "joker":
			return need(has(tables.jokers, r.joker), `${where} : récompense joker, joker inconnu "${r.joker}"`);
		case "music":
			return checkPlaylistRef(tables.music, `${where} : récompense music`, r.playlist, need);
		case "xp":
			return need(isNum(r.amount), `${where} : récompense xp, amount doit être un nombre`);
		case "skipEvents":
			return need(typeof r.prefix === "string", `${where} : récompense skipEvents, prefix doit être un texte`);
		case "setChoice": {
			const known = has(STORY.choices, r.choice);
			need(known, `${where} : récompense setChoice, choix inconnu "${r.choice}" (story.json > choices)`);
			if (known) {
				const options = Object.keys(STORY.choices[r.choice].options);
				need(options.includes(r.option), `${where} : récompense setChoice, "${r.option}" n'est pas une option de "${r.choice}" (${options.join(", ")})`);
			}
			return;
		}
		case "addScore":
			need(has(STORY.scores, r.score), `${where} : récompense addScore, jauge inconnue "${r.score}" (story.json > scores)`);
			return need(isNum(r.amount), `${where} : récompense addScore, amount doit être un nombre`);
		case "order":
			return need(has(ORDERS, r.order), `${where} : récompense order, commande inconnue "${r.order}" (orders.json)`);
		case "units":
			need(has(tables.units, r.kind), `${where} : récompense units, unité inconnue "${r.kind}" (kind)`);
			return need(Number.isInteger(r.count) && r.count >= 1, `${where} : récompense units, count doit être un entier >= 1`);
		case "transformUnit":
			need(has(tables.units, r.from), `${where} : récompense transformUnit, unité inconnue "${r.from}" (from)`);
			return need(has(tables.units, r.to), `${where} : récompense transformUnit, unité inconnue "${r.to}" (to)`);
		default:
			return need(false, `${where} : type de récompense inconnu "${r?.type}"`);
	}
}

/** story.json lui-même : options, valeur par défaut, modificateurs, jauges. */
export function checkStory(tables: { units: Loose; resources: Loose }, need: Need): void {
	for (const [id, c] of Object.entries(STORY.choices)) {
		const at = `story.json : choix "${id}"`;
		const options = Object.keys(c.options ?? {});
		need(options.length > 0, `${at} : "options" doit lister au moins une option`);
		need(c.default === undefined || options.includes(c.default), `${at} : default "${c.default}" n'est pas une de ses options (${options.join(", ")})`);
		for (const [oid, o] of Object.entries(c.options ?? {})) {
			(o.modifiers ?? []).forEach((m, i) => {
				const mat = `${at} > ${oid} > modificateur ${i + 1}`;
				need(has(STATS, m.stat), `${mat} : statistique inconnue "${m.stat}" (disponibles : ${Object.keys(STATS).join(", ")})`);
				need(m.op === "add" || m.op === "mul", `${mat} : op doit être "add" ou "mul" (reçu "${m.op}")`);
				need(isNum(m.value), `${mat} : value doit être un nombre`);
				for (const k of m.units ?? []) need(has(tables.units, k), `${mat} : unité inconnue "${k}"`);
				for (const k of m.resources ?? []) need(has(tables.resources, k), `${mat} : ressource inconnue "${k}"`);
			});
		}
	}
	for (const [id, s] of Object.entries(STORY.scores)) {
		const at = `story.json : jauge "${id}"`;
		for (const f of ["start", "min", "max"] as const) need(s[f] === undefined || isNum(s[f]), `${at} : ${f} doit être un nombre`);
		need(s.min === undefined || s.max === undefined || s.min <= s.max, `${at} : min doit être <= max`);
	}
}
