/*
 * SYSTÈME : INVENTAIRE ET ÉQUIPEMENT
 *
 * Chaque unité porte des objets (`unit.tools`, ids de data/json/tools.json) : outils, armes, armures, bottes…
 * Un objet a des PROPRIÉTÉS qui modifient les statistiques de l'unité :
 *   attack (dégâts +), defense (dégâts reçus -), capacityMultiplier (portage), workSpeedMultiplier (travail),
 *   harvest (récolte plus rapide d'une ressource précise), moveSpeedMultiplier (déplacement), level (niveau).
 * Toutes les fonctions ici sont PURES : elles lisent les données (`data`) et l'unité, sans rien modifier
 * (sauf giveStartKit, appelée à la création d'une unité et par le cheat cgear).
 */
import type { GameData, Id, ToolDef, Unit } from "../types";
import { describeModifier, statOfData, type SourcedModifier } from "./stats";
import { joinList, num, t } from "../../i18n";

export interface ItemDef extends ToolDef {
	/** Famille : outil, arme, armure, bouclier, sac, chaussures… (informatif). */
	kind?: string;
	level?: number;
	description?: string;
	attack?: number;
	defense?: number;
	moveSpeedMultiplier?: number;
	/** { ressource: multiplicateur } : vitesse de récolte de CETTE ressource. */
	harvest?: Record<Id, number>;
	/** Phrase lue pour les effets de récolte (ex. « or récolté x2 »). */
	effectText?: string;
	/** false = objet de départ, non vendu au campement. */
	buyable?: boolean;
}

export const itemDef = (data: GameData, id: Id): ItemDef | undefined => data.tools[id] as ItemDef | undefined;
export const itemLevel = (item: ItemDef): number => item.level ?? 1;

/** Un nombre selon la langue : "2" ou "1,25" en français. */
export const fmtNum = (n: number): string => num(n);

/** Les objets que porte l'unité (les ids inconnus sont ignorés). */
export function equippedItems(data: GameData, u: Unit): { id: Id; def: ItemDef }[] {
	return u.tools.flatMap((id) => {
		const def = itemDef(data, id);
		return def ? [{ id, def }] : [];
	});
}

/** Effets d'un objet, en phrases : ["dégâts +4"], ["capacité x2"]… */
export function itemEffects(item: ItemDef): string[] {
	const out: string[] = [];
	if (item.attack) out.push(t("inventory:attack", { value: item.attack }));
	if (item.defense) out.push(t("inventory:defense", { value: item.defense }));
	if (item.capacityMultiplier) out.push(t("inventory:capacity", { value: item.capacityMultiplier }));
	if (item.workSpeedMultiplier) out.push(t("inventory:workSpeed", { value: item.workSpeedMultiplier }));
	if (item.moveSpeedMultiplier) out.push(t("inventory:moveSpeed", { value: item.moveSpeedMultiplier }));
	for (const m of item.modifiers ?? []) out.push(describeModifier(m));
	if (item.effectText) out.push(item.effectText);
	return out;
}

/** Dégâts et défense en combat : dégâts de base du type d'unité + armes, défense = armures et boucliers. */
export function combatStats(data: GameData, u: Unit): { attack: number; defense: number } {
	const items = equippedItems(data, u);
	return {
		attack: data.units[u.kind].attack + items.reduce((n, i) => n + (i.def.attack ?? 0), 0),
		defense: items.reduce((n, i) => n + (i.def.defense ?? 0), 0),
	};
}

/** Multiplicateur de vitesse de déplacement (1 = normal). */
export const moveSpeed = (data: GameData, u: Unit): number => equippedItems(data, u).reduce((m, i) => m * (i.def.moveSpeedMultiplier ?? 1), 1);

/** Multiplicateur de vitesse de récolte pour UNE ressource (ex. la hache pour le bois). */
export const harvestMultiplier = (data: GameData, u: Unit, kind: Id): number => equippedItems(data, u).reduce((m, i) => m * (i.def.harvest?.[kind] ?? 1), 1);

/** Capacité de portage et vitesse de travail (pour la ressource `kind` si elle est donnée). */
export function workStatsOf(data: GameData, u: Unit, kind?: Id): { capacity: number; speed: number } {
	const base = data.units[u.kind];
	let capacity = base.capacity;
	let speed = base.workSpeed;
	for (const { def } of equippedItems(data, u)) {
		capacity *= def.capacityMultiplier ?? 1;
		speed *= def.workSpeedMultiplier ?? 1;
	}
	if (kind) speed *= harvestMultiplier(data, u, kind);
	return { capacity: Math.max(1, Math.floor(capacity)), speed };
}

/** Objets de départ d'un type d'unité (units.json > startTools). */
export function startKit(data: GameData, kind: Id): Id[] {
	const ids = (data.units[kind] as unknown as { startTools?: Id[] }).startTools ?? [];
	return ids.filter((id) => {
		const known = itemDef(data, id) !== undefined;
		if (!known) console.warn(`[SteamRTS] units.json : "${kind}" a un objet de départ inconnu "${id}".`);
		return known;
	});
}

/** Donne à chaque unité les objets de départ qui lui manquent (cheat cgear, vieilles sauvegardes). */
export function giveStartKit(data: GameData, units: Unit[]): void {
	for (const u of units) for (const id of startKit(data, u.kind)) if (!u.tools.includes(id)) u.tools.push(id);
}

/** Une ligne par objet : "Épée, niveau 1, dégâts +4". */
export function inventoryLines(data: GameData, u: Unit): string[] {
	return equippedItems(data, u).map(({ def }) => {
		const head = joinList([t("inventory:itemLevel", { label: def.label, level: itemLevel(def) }), ...itemEffects(def)]);
		return def.description ? t("inventory:lineDescription", { head, description: def.description }) : t("inventory:line", { head });
	});
}

/** Résumé lu à l'ouverture de l'inventaire : dégâts, défense, portage, déplacement, chargement. */
export function unitSummary(data: GameData, u: Unit, buildings: Id[] = [], extra: SourcedModifier[] = []): string {
	const def = data.units[u.kind];
	const { attack, defense } = combatStats(data, u);
	const parts = [
		t("inventory:summaryHead", { name: u.name, kind: def.label }),
		t("inventory:summaryAttack", { value: attack }),
		t("inventory:summaryDefense", { value: defense }),
	];
	if (def.canHarvest) {
		const w = workStatsOf(data, u);
		const carry = Math.max(1, Math.floor(statOfData(data, u, "capacity", w.capacity, buildings, undefined, extra)));
		parts.push(t("inventory:summaryCarry", { value: carry }), t("inventory:workSpeed", { value: statOfData(data, u, "workSpeed", w.speed, buildings, undefined, extra) }));
	}
	const move = statOfData(data, u, "moveSpeed", moveSpeed(data, u), buildings, undefined, extra);
	if (move !== 1) parts.push(t("inventory:moveSpeed", { value: move }));
	if (u.carrying) parts.push(t("inventory:summaryCarrying", { amount: u.carrying.amount, label: data.resources[u.carrying.kind].label }));
	return t("inventory:summary", { parts: joinList(parts) });
}
