/*
 * SYSTÈME : STATISTIQUES ET MODIFICATEURS — le principe de Songs of Syx.
 *
 * Une statistique (vitesse de déplacement, capacité de portage…) n'est JAMAIS stockée déjà modifiée :
 * on la recalcule à la demande, à partir d'une valeur de base et des modificateurs qui s'appliquent à l'unité.
 *
 *      valeur = (base + somme des "add") x produit des "mul"
 *
 * Chaque modificateur dit lui-même s'il AJOUTE ("op": "add", ex. +0,5) ou MULTIPLIE ("op": "mul", ex. x1,5).
 * Il vient d'une SOURCE :
 *   - le type d'unité          units.json      > modifiers
 *   - un objet équipé          tools.json      > modifiers   (et les anciens champs moveSpeedMultiplier… qui restent valables)
 *   - un bâtiment construit    buildings.json  > effects (type "modifier")
 * Détruire le bâtiment ou ôter l'objet retire donc le bonus tout seul : il n'y a rien à « défaire ».
 *
 * Qui est concerné ?
 *   units      : les types d'unités visés (absent = toutes)
 *   resources  : pour une statistique de travail, les ressources visées (absent = toutes). C'est ce qui permet
 *                « le bois se coupe 1,5 fois plus vite » sans toucher à l'or : { "stat": "workSpeed", "resources": ["wood"], … }
 *
 * Statistiques branchées pour l'instant :
 *   moveSpeed       vitesse de déplacement (systems/travel.ts)
 *   workSpeed       vitesse de travail     (systems/tools.ts > workStats)
 *   capacity        capacité de portage    (systems/tools.ts > workStats)
 *   terrainPenalty  part du ralentissement du terrain subie : 1 = normal, 0 = ignore la forêt, 0,5 = moitié moins.
 *
 * Pour AJOUTER une statistique : une ligne dans STATS, puis un appel statOf(ctx, unité, "nom", base) là où elle compte.
 * Pour AJOUTER une source (technologie, race, saison…) : l'ajouter dans sourcedModifiers().
 *
 * Les anciens champs des objets (moveSpeedMultiplier, capacityMultiplier…) continuent de marcher : leur résultat sert de
 * « base » à ce calcul (voir travel.ts et tools.ts). explainStat les relit pour le détail (touche V).
 */
import { isKind } from "./kinds";
import type { GameContext } from "../context";
import type { GameData, Id, Modifier, Unit } from "../types";
import { effectsOf, effectsOfType } from "./effects";
import { effectsReaching, farModifiers } from "./scope";
import type { ItemDef } from "./inventory";
import { heroModifiers } from "./heroes/modifiers";
import { policyModifiers } from "./story";
import { joinList, t } from "../../i18n";

/**
 * Les statistiques connues. Le loader refuse un modificateur qui vise une statistique absente d'ici.
 * `label` est lu à la demande (stats.json > names) : il suit la langue en cours.
 */
export const STATS: Record<Id, { label: string }> = {
	moveSpeed: { get label() { return t("stats:names.moveSpeed"); } },
	workSpeed: { get label() { return t("stats:names.workSpeed"); } },
	capacity: { get label() { return t("stats:names.capacity"); } },
	terrainPenalty: { get label() { return t("stats:names.terrainPenalty"); } },
	damage: { get label() { return t("stats:names.damage"); } },
		attractiveness: { get label() { return t("stats:names.attractiveness"); } },
		recruitSpeed: { get label() { return t("stats:names.recruitSpeed"); } },
};

/** Un modificateur et le nom de sa source ("Moto à vapeur", "Campement de bûcheron"). */
export interface SourcedModifier {
	source: string;
	mod: Modifier;
}

/** Tous les modificateurs qui touchent cette unité (son type, ses objets, les bâtiments construits donnés en ids). */
export function sourcedModifiers(data: GameData, u: Unit, buildings: Id[] = [], extra: SourcedModifier[] = []): SourcedModifier[] {
	const unitDef = data.units[u.kind];
	const own = (unitDef?.modifiers ?? []).map((mod) => ({ source: unitDef.label, mod }));
	const items = u.tools.flatMap((id) => {
		const tool = data.tools[id];
		return (tool?.modifiers ?? []).map((mod) => ({ source: tool.label, mod }));
	});
	const built = buildings.flatMap((key) => {
		const b = data.buildings[key];
		return effectsOf(b).flatMap((e) =>
			e.type === "modifier" && (e.scope ?? "region") === "region" ? [{ source: b.label, mod: { stat: e.stat, op: e.op, value: e.value, units: e.units, resources: e.resources } }] : [],
		);
	});
	return [...own, ...items, ...built, ...extra].filter((s) => !s.mod.units || isKind(data, u.kind, s.mod.units));
}

/**
 * Valeur d'une statistique : (base + add) x mul. Version sans contexte (les bâtiments sont donnés en ids).
 * `resource` : la ressource travaillée, pour les modificateurs qui ne visent que certaines ressources.
 */
export function statOfData(data: GameData, u: Unit, stat: Id, base = 1, buildings: Id[] = [], resource?: Id, extra: SourcedModifier[] = []): number {
	let add = 0;
	let mul = 1;
	for (const { mod } of sourcedModifiers(data, u, buildings, extra)) {
		if (mod.stat !== stat) continue;
		if (mod.resources && (!resource || !mod.resources.includes(resource))) continue;
		if (mod.op === "add") add += mod.value;
		else mul *= mod.value;
	}
	return (base + add) * mul;
}

/** Valeur d'une statistique pour une unité de la carte en cours (bâtiments de cette carte compris). */
export const statOf = (ctx: GameContext, u: Unit, stat: Id, base = 1, resource?: Id): number => statOfData(ctx.data, u, stat, base, ctx.world.buildings, resource, [...farModifiers(ctx, u), ...heroModifiers(ctx.data, ctx.world.units, u), ...policyModifiers(ctx)]);

/** Valeur d'une statistique qui ne dépend d'aucune unité (attractivité des civils, vitesse de recrutement…) : (base + add) x mul. */
export function globalStatOf(ctx: GameContext, stat: Id, base = 0): number {
	const built = effectsOfType(effectsReaching(ctx, "modifier").map((r) => r.effect), "modifier").map((e): Modifier => ({ stat: e.stat, op: e.op, value: e.value, units: e.units, resources: e.resources }));
	let add = 0;
	let mul = 1;
	for (const m of [...built, ...policyModifiers(ctx).map((s) => s.mod)]) {
		if (m.stat !== stat || m.units) continue; // un modificateur réservé à des unités ne compte pas ici
		if (m.op === "add") add += m.value;
		else mul *= m.value;
	}
	return (base + add) * mul;
}

/**
 * Facteur de durée d'un pas sur un terrain. Seule la partie LENTE (facteur > 1, ex. forêt 1,5) est réduite par `penalty`
 * (1 = normal, 0 = ignorée) ; un terrain RAPIDE (route 0,5) garde son bonus.
 */
export const applyTerrainPenalty = (factor: number, penalty: number): number => (factor > 1 ? 1 + (factor - 1) * Math.max(0, penalty) : factor);

/** L'unité peut-elle franchir cet obstacle (id d'un terrain ou d'une vapeur : "riviere", "vapeur-epaisse") ? */
export const canCross = (data: GameData, u: Unit | undefined, obstacle: Id | undefined): boolean =>
	!!u && !!obstacle && (data.units[u.kind]?.canCross ?? []).includes(obstacle);

/* ---------- Phrases lues ---------- */

/** "x1,5", "+0,5", ou « ignore les pénalités de terrain ». */
export function describeAmount(m: Modifier): string {
	if (m.stat === "terrainPenalty" && m.op === "mul" && m.value === 0) return t("stats:ignoresTerrain");
	return t(m.op === "mul" ? "stats:amountMul" : m.value >= 0 ? "stats:amountAdd" : "stats:amountSub", { value: m.value });
}

/** "vitesse de déplacement x1,5", "ignore les pénalités de terrain". */
export function describeModifier(m: Modifier): string {
	const amount = describeAmount(m);
	if (m.stat === "terrainPenalty" && m.op === "mul" && m.value === 0) return amount;
	return t("stats:modifier", { stat: STATS[m.stat]?.label ?? m.stat, amount });
}

/** Anciens champs des objets (tools.json), relus comme des modificateurs pour le détail. */
const LEGACY: Record<Id, (tool: ItemDef) => number | undefined> = {
	moveSpeed: (tool) => tool.moveSpeedMultiplier,
	workSpeed: (tool) => tool.workSpeedMultiplier,
	capacity: (tool) => tool.capacityMultiplier,
};

/**
 * D'où vient une statistique : une ligne « source : effet » par bonus. Lecture À LA DEMANDE (touche V > Détail) :
 * ces lignes ne sont jamais dites automatiquement, pour ne pas noyer NVDA.
 */
export function explainStat(data: GameData, u: Unit, stat: Id, buildings: Id[] = [], extra: SourcedModifier[] = []): string[] {
	const label = (res: Id) => data.resources[res]?.label ?? res;
	const lines: string[] = [];
	for (const id of u.tools) {
		const tool = data.tools[id] as ItemDef | undefined;
		if (!tool) continue;
		const legacy = LEGACY[stat]?.(tool);
		if (legacy) lines.push(t("stats:explainMul", { source: tool.label, value: legacy }));
		if (stat === "workSpeed") {
			for (const [res, v] of Object.entries(tool.harvest ?? {})) if (v !== 1) lines.push(t("stats:explainMulFor", { source: tool.label, value: v, resource: label(res) }));
		}
	}
	for (const { source, mod } of sourcedModifiers(data, u, buildings, extra)) {
		if (mod.stat !== stat) continue;
		const amount = describeAmount(mod);
		lines.push(mod.resources ? t("stats:explainModFor", { source, amount, resources: joinList(mod.resources.map(label)) }) : t("stats:explainMod", { source, amount }));
	}
	return lines;
}
