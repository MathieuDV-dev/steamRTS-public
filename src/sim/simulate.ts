/*
 * SIMULATEUR DE COMBAT — joue des centaines de combats automatiques pour régler l'équilibrage.
 *
 * Aucune règle de combat n'est écrite ici : tout passe par engine/combat.ts (createCombat, answerCombat…), avec les VRAIES
 * données (units.json, tools.json, enemies.json, skills.json…). Changer un PV ou une arme dans un JSON change donc la
 * simulation sans toucher à ce fichier.
 *
 * Contenu :
 *   makeUnits    fabrique les alliés (sans carte) : équipement, niveau et rangs de l'arbre d'un héros
 *   makeCombat   fabrique le combat ; accepte PLUSIEURS types d'ennemis (createCombat n'en prend qu'un)
 *   AIS          les « IA » : elles choisissent une intention (attaquer, compétence, défendre…)
 *   perform      traduit une intention en réponses de menu (answerCombat répond par des index)
 *   runCombat    un combat de bout en bout ; runSeries : N combats d'un même cas, avec statistiques
 *
 * Les ennemis en réserve (au-delà des places de la ligne) entrent tout seuls quand un ennemi actif tombe : c'est
 * activeFoes() de combat.ts qui s'en charge, le simulateur n'a rien à faire.
 */
import {
	activeFoes,
	alive,
	answerCombat,
	combatPrompt,
	createCombat,
	targetsFor,
	type CombatOutcome,
	type CombatState,
	type Fighter,
	type Rng,
} from "../engine/combat";
import { pickUnitGender } from "../engine/gender";
import { heroSkillIds } from "../engine/systems/heroes/skills";
import { heroDef, heroInit, unitName } from "../engine/systems/heroes/state";
import { treeNodes } from "../engine/systems/heroes/tree";
import { startKit } from "../engine/systems/inventory";
import type { GameData, Id, SkillDef, Unit } from "../engine/types";

/** Une erreur dans un fichier de simulation (message lisible, affiché tel quel). */
export class SimError extends Error {}

type Settings = GameData["game"]["combat"];
export type Outcome = CombatOutcome | "timeout";

/* ---------- Générateur aléatoire à graine (mêmes résultats à chaque lancement) ---------- */

export function seeded(seed: number): Rng {
	let a = seed >>> 0;
	return () => {
		a = (a + 0x6d2b79f5) >>> 0;
		let x = a;
		x = Math.imul(x ^ (x >>> 15), x | 1);
		x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
		return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
	};
}

/* ---------- Alliés et ennemis ---------- */

export interface AllySpec {
	/** Nombre d'unités de ce type (0 : absent de ce cas). */
	count: number;
	/** Héros seulement : niveau (1 par défaut). */
	level?: number;
	/** Héros seulement : rangs de l'arbre, { "lunette-precision": 3 }. */
	ranks?: Record<Id, number>;
	/** Remplace TOUT l'équipement (ids de tools.json). Absent : l'équipement de départ. */
	tools?: Id[];
	/** Ajoute ces objets à l'équipement ; un objet remplace celui du même emplacement (slot). */
	addTools?: Id[];
}

export interface FoeSpec {
	enemy: Id;
	count: number;
	/** Force la ligne de ces ennemis (sinon celle de enemies.json). */
	row?: "front" | "back";
}

const withSlot = (data: GameData, tools: Id[], id: Id): Id[] => {
	const tool = data.tools[id];
	return [...tools.filter((x) => data.tools[x]?.slot !== tool.slot), id];
};

/**
 * Les unités alliées, sans carte. Elles partagent toutes un même groupe : en jeu, un combat est celui d'UN groupe,
 * et les bonus « de groupe » de l'arbre d'un héros profitent à ses coéquipiers.
 */
export function makeUnits(data: GameData, allies: Record<Id, AllySpec>): Unit[] {
	const units: Unit[] = [];
	for (const [kind, a] of Object.entries(allies)) {
		if (!data.units[kind]) throw new SimError(`allié inconnu « ${kind} » (units.json ou heroes/).`);
		if (!Number.isInteger(a.count) || a.count < 0) throw new SimError(`allié « ${kind} » : count doit être un entier >= 0.`);
		const hero = heroDef(data, kind);
		if ((a.level !== undefined || a.ranks) && !hero) throw new SimError(`« ${kind} » n'est pas un héros : level et ranks ne servent à rien.`);
		if (a.level !== undefined && (!Number.isInteger(a.level) || a.level < 1 || a.level > data.progression.maxLevel)) {
			throw new SimError(`allié « ${kind} » : level doit être un entier de 1 à ${data.progression.maxLevel}.`);
		}
		if (hero) {
			const maxima = new Map(treeNodes(hero).map((n) => [n.id, n.def.maxLevel]));
			for (const [id, rank] of Object.entries(a.ranks ?? {})) {
				const max = maxima.get(id);
				if (max === undefined) throw new SimError(`allié « ${kind} » : compétence inconnue « ${id} » (connues : ${[...maxima.keys()].join(", ")}).`);
				if (!Number.isInteger(rank) || rank < 0 || rank > max) throw new SimError(`allié « ${kind} » : rang de « ${id} » entre 0 et ${max}.`);
			}
		}
		for (const id of [...(a.tools ?? []), ...(a.addTools ?? [])]) if (!data.tools[id]) throw new SimError(`allié « ${kind} » : objet inconnu « ${id} » (tools.json).`);

		for (let i = 1; i <= a.count; i++) {
			const gender = pickUnitGender(data, kind, () => 0.5);
			let tools = a.tools ?? startKit(data, kind);
			for (const id of a.addTools ?? []) tools = withSlot(data, tools, id);
			const unit: Unit = {
				id: `${kind}-${i}`,
				kind,
				name: unitName(data, kind, i, gender),
				gender,
				cell: { x: 0, y: 0 },
				path: [],
				stepLeft: 0,
				carrying: null,
				task: null,
				tools: [...tools],
				groupId: "groupe-sim",
				...heroInit(data, kind),
			};
			if (unit.hero) {
				unit.hero.level = a.level ?? 1;
				unit.hero.ranks = { ...a.ranks };
			}
			units.push(unit);
		}
	}
	return units;
}

/**
 * Le combat. createCombat ne gère qu'UN type d'ennemi : on en fabrique un par type, puis on met leurs combattants bout à bout
 * (l'ordre de la liste est l'ordre d'arrivée de la réserve).
 */
export function makeCombat(data: GameData, units: Unit[], foes: FoeSpec[]): CombatState {
	let combat: CombatState | undefined;
	for (const f of foes) {
		if (!data.enemies[f.enemy]) throw new SimError(`ennemi inconnu « ${f.enemy} » (enemies.json).`);
		if (!Number.isInteger(f.count) || f.count < 1) throw new SimError(`ennemi « ${f.enemy} » : count doit être un entier >= 1.`);
		if (f.row !== undefined && f.row !== "front" && f.row !== "back") throw new SimError(`ennemi « ${f.enemy} » : row doit valoir "front" ou "back".`);
		const made = createCombat(units, data, f.enemy, f.count);
		if (f.row) for (const x of made.foes) x.row = f.row;
		if (combat) combat.foes.push(...made.foes);
		else combat = made;
	}
	if (!combat) throw new SimError("il faut au moins un ennemi.");
	return combat;
}

/* ---------- Intentions et IA ---------- */

export type Intent =
	| { type: "attack"; target: Fighter }
	| { type: "skill"; id: Id; target?: Fighter }
	| { type: "defend" }
	| { type: "flee" };

/** Ce que voit l'IA quand c'est le tour d'un allié. */
export interface Turn {
	c: CombatState;
	s: Settings;
	actor: Fighter;
	/** Les ennemis qu'il peut viser (portée et lignes comprises). */
	reachable: Fighter[];
	rng: Rng;
}

export interface Ai {
	id: string;
	describe: string;
	decide(t: Turn): Intent;
}

const cost = (sk: SkillDef): number => sk.cost?.stamina ?? 0;
const weakest = (list: Fighter[]): Fighter => list.reduce((a, b) => (b.hp < a.hp ? b : a));
const rowsOf = (list: Fighter[]): Fighter[][] => [list.filter((f) => f.row === "front"), list.filter((f) => f.row === "back")].filter((r) => r.length > 0);
const bestRow = (list: Fighter[]): Fighter[] => rowsOf(list).reduce((a, b) => (b.length > a.length ? b : a));

/** Les compétences de l'acteur qu'il peut payer maintenant. */
function affordable(t: Turn): { id: Id; def: SkillDef }[] {
	return (t.actor.skills ?? []).flatMap((id) => {
		const def = t.c.skillDefs?.[id];
		return def && (t.actor.stamina ?? 0) >= cost(def) ? [{ id, def }] : [];
	});
}

/** Dégâts attendus d'une compétence (dégâts du lanceur x puissance x nombre de cibles touchées). */
function expected(t: Turn, def: SkillDef): number {
	const e = def.effect;
	if (e.type !== "damage") return 0;
	const hits = e.target === "single" ? 1 : e.target === "all" ? t.reachable.length : bestRow(t.reachable).length;
	return t.actor.attack * (e.power ?? 1) * hits;
}

function skillTarget(t: Turn, def: SkillDef): Fighter | undefined {
	const e = def.effect;
	if (e.type !== "damage") return undefined;
	return weakest(e.target === "row" ? bestRow(t.reachable) : t.reachable);
}

export const AIS: Record<string, Ai> = {
	"attaque-simple": {
		id: "attaque-simple",
		describe: "toujours Attaquer, en visant l'ennemi le plus faible",
		decide: (t) => ({ type: "attack", target: weakest(t.reachable) }),
	},
	hasard: {
		id: "hasard",
		describe: "une action possible au hasard (jamais Fuir)",
		decide: (t) => {
			const options: Intent[] = [
				{ type: "attack", target: t.reachable[Math.floor(t.rng() * t.reachable.length)] },
				{ type: "defend" },
				...affordable(t).map((sk): Intent => ({ type: "skill", id: sk.id, target: skillTarget(t, sk.def) })),
			];
			return options[Math.floor(t.rng() * options.length)];
		},
	},
	"meilleure-competence": {
		id: "meilleure-competence",
		describe: "la compétence qui fait le plus de dégâts si elle bat l'attaque normale, se repose quand l'endurance manque, sinon Attaquer",
		decide: (t) => {
			const usable = affordable(t);
			const best = usable
				.filter((sk) => sk.def.effect.type === "damage")
				.map((sk) => ({ sk, value: expected(t, sk.def) }))
				.sort((a, b) => b.value - a.value)[0];
			if (best && best.value > t.actor.attack) return { type: "skill", id: best.sk.id, target: skillTarget(t, best.sk.def) };
			// Une compétence de dégâts existe mais l'endurance manque : se reposer (si le héros sait le faire).
			const hasDamageSkill = (t.actor.skills ?? []).some((id) => t.c.skillDefs?.[id]?.effect.type === "damage");
			const rest = usable.find((sk) => sk.def.effect.type === "restore");
			if (hasDamageSkill && !best && rest) return { type: "skill", id: rest.id };
			return { type: "attack", target: weakest(t.reachable) };
		},
	},
};

/* ---------- Traduire une intention en réponses de menu ---------- */

type RootChoice = "attack" | "skills" | "defend" | "flee";
/** Le menu du tour, comme dans combat.ts (rootChoices) : « Compétences » seulement pour qui en a. Un test garde les deux d'accord. */
export const rootChoices = (actor: Fighter): RootChoice[] => (actor.skills?.length ? ["attack", "skills", "defend", "flee"] : ["attack", "defend", "flee"]);

export function perform(c: CombatState, s: Settings, rng: Rng, intent: Intent): { outcome: CombatOutcome | null; used: string } {
	const actor = c.allies[c.actor];
	const reachable = targetsFor(actor, activeFoes(c, s));
	if (reachable.length === 0) throw new SimError(`${actor.name} ne peut viser personne (game.json > combat.rows trop petit pour les ennemis ?).`);
	const root = rootChoices(actor);
	const index = (k: RootChoice): number => {
		const i = root.indexOf(k);
		if (i < 0) throw new SimError(`${actor.name} n'a pas l'action « ${k} » dans son menu.`);
		return i;
	};

	if (intent.type === "flee") return { outcome: answerCombat(c, index("flee"), s, rng), used: "flee" };
	if (intent.type === "defend") return { outcome: answerCombat(c, index("defend"), s, rng), used: "defend" };

	if (intent.type === "attack") {
		const outcome = answerCombat(c, index("attack"), s, rng);
		if (!c.choosingTarget) return { outcome, used: "attack" };
		return { outcome: answerCombat(c, Math.max(0, reachable.indexOf(intent.target)), s, rng), used: "attack" };
	}

	const ids = actor.skills ?? [];
	const at = ids.indexOf(intent.id);
	if (at < 0) throw new SimError(`${actor.name} ne connaît pas la compétence « ${intent.id} ».`);
	answerCombat(c, index("skills"), s, rng); // ouvre le sous-menu
	let outcome = answerCombat(c, at, s, rng);
	if (c.choosingTarget) {
		const sk = c.skillDefs?.[intent.id];
		const byRow = sk?.effect.type === "damage" && sk.effect.target === "row";
		const target = intent.target;
		let pick = 0;
		if (target) pick = byRow ? rowsOf(reachable).findIndex((r) => r.includes(target)) : reachable.indexOf(target);
		outcome = answerCombat(c, Math.max(0, pick), s, rng);
		return { outcome, used: intent.id };
	}
	if (c.menu === "skills") {
		// Refusée (endurance insuffisante) : « Retour », puis on attaque à la place.
		answerCombat(c, ids.length, s, rng);
		return perform(c, s, rng, { type: "attack", target: weakest(reachable) });
	}
	return { outcome, used: intent.id };
}

/* ---------- Un combat ---------- */

export interface RunResult {
	outcome: Outcome;
	turns: number;
	hpLeft: number;
	hpMax: number;
	standing: number;
	foesKilled: number;
	foesTotal: number;
	/** Par action (« attack », « defend », id d'une compétence) : combien de fois, et les dégâts infligés. */
	usage: Record<string, { uses: number; damage: number }>;
	/** Dégâts infligés par chaque allié (nom). */
	dealt: Record<string, number>;
}

const foeHp = (c: CombatState): number => c.foes.reduce((n, f) => n + f.hp, 0);

export function runCombat(c: CombatState, s: Settings, ai: Ai, rng: Rng, maxDecisions = 2000): RunResult {
	const foesTotal = c.foes.length;
	const usage: RunResult["usage"] = {};
	const dealt: RunResult["dealt"] = {};
	let outcome: Outcome = "timeout";
	for (let n = 0; n < maxDecisions; n++) {
		combatPrompt(c, s); // vide les messages du tour, comme le jeu
		const actor = c.allies[c.actor];
		const before = foeHp(c);
		const intent = ai.decide({ c, s, actor, reachable: targetsFor(actor, activeFoes(c, s)), rng });
		const { outcome: out, used } = perform(c, s, rng, intent);
		const damage = before - foeHp(c);
		const entry = (usage[used] ??= { uses: 0, damage: 0 });
		entry.uses++;
		entry.damage += damage;
		dealt[actor.name] = (dealt[actor.name] ?? 0) + damage;
		if (out) {
			outcome = out;
			break;
		}
	}
	return {
		outcome,
		turns: c.turn,
		hpLeft: c.allies.reduce((n, f) => n + f.hp, 0),
		hpMax: c.allies.reduce((n, f) => n + f.maxHp, 0),
		standing: alive(c.allies).length,
		foesKilled: c.foes.filter((f) => f.hp <= 0).length,
		foesTotal,
		usage,
		dealt,
	};
}

/* ---------- Une série : N combats d'un même cas ---------- */

/** Un cas à simuler : qui se bat, contre qui, avec quelles données (éventuellement retouchées). */
export interface Series {
	label: string;
	allies: Record<Id, AllySpec>;
	foes: FoeSpec[];
	data: GameData;
}

export interface SeriesResult {
	label: string;
	runs: number;
	outcomes: Record<Outcome, number>;
	turnsSum: number;
	turnsWinSum: number;
	/** Somme (sur les combats) de la part de PV restants des alliés, 0 à 1. */
	hpSum: number;
	standingSum: number;
	/** Somme (sur les combats) de la part d'ennemis tombés, 0 à 1. */
	killedSum: number;
	usage: Record<string, { uses: number; damage: number }>;
	dealt: Record<string, number>;
	/** Les compétences de combat que ces alliés ont (pour repérer celles qui ne servent jamais). */
	available: Id[];
	notes: string[];
}

export function runSeries(series: Series, ai: Ai, runs: number, seed: number): SeriesResult {
	const units = makeUnits(series.data, series.allies);
	if (units.length === 0) throw new SimError(`« ${series.label} » : aucun allié.`);
	const s = series.data.game.combat;
	const res: SeriesResult = {
		label: series.label,
		runs,
		outcomes: { victory: 0, defeat: 0, fled: 0, timeout: 0 },
		turnsSum: 0,
		turnsWinSum: 0,
		hpSum: 0,
		standingSum: 0,
		killedSum: 0,
		usage: {},
		dealt: {},
		available: [...new Set(units.flatMap((u) => heroSkillIds(series.data, u)))],
		notes: [],
	};
	for (let i = 0; i < runs; i++) {
		const c = makeCombat(series.data, units, series.foes);
		if (i === 0) {
			if (c.allies.length < units.length) res.notes.push(`${units.length - c.allies.length} allié(s) sans place (game.json > combat.rows) : ils ne combattent pas.`);
			const reserve = alive(c.foes).length - activeFoes(c, s).length;
			if (reserve > 0) res.notes.push(`${reserve} ennemi(s) en réserve au départ : ils entrent à mesure que les ennemis actifs tombent.`);
		}
		const r = runCombat(c, s, ai, seeded(seed + i));
		res.outcomes[r.outcome]++;
		res.turnsSum += r.turns;
		if (r.outcome === "victory") res.turnsWinSum += r.turns;
		res.hpSum += r.hpMax > 0 ? r.hpLeft / r.hpMax : 0;
		res.standingSum += r.standing;
		res.killedSum += r.foesTotal > 0 ? r.foesKilled / r.foesTotal : 0;
		for (const [k, v] of Object.entries(r.usage)) {
			const e = (res.usage[k] ??= { uses: 0, damage: 0 });
			e.uses += v.uses;
			e.damage += v.damage;
		}
		for (const [k, v] of Object.entries(r.dealt)) res.dealt[k] = (res.dealt[k] ?? 0) + v;
	}
	return res;
}
