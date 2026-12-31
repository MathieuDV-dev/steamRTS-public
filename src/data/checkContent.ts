/*
 * VALIDATION des bâtiments, effets, modificateurs et stockage (appelée par loader.ts).
 * Retourne la liste des erreurs, en phrases lisibles : « buildings.json : "entrepot" effet 1 : ressource inconnue "diamant" ».
 * Pour un nouveau type d'effet : ajouter un `case` dans checkEffect.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { TERRAINS } from "../engine/terrain";
import { VEILS } from "../engine/systems/discovery";
import { STATS } from "../engine/systems/stats";
import { checkCondition } from "./validateStory";

type Loose = Record<string, any>;

const EFFECT_TYPES = ["storage", "food", "recruit", "modifier", "expedition", "craft", "reopen", "heal", "trade"];
const known = (o: Loose, k: string): boolean => Object.prototype.hasOwnProperty.call(o, k);

export function checkContent(d: { resources: Loose; units: Loose; buildings: Loose; tools: Loose; levels: Loose[] }): string[] {
	const out: string[] = [];

	const checkModifier = (where: string, m: Loose) => {
		if (!known(STATS, m.stat)) out.push(`${where} : statistique inconnue "${m.stat}" (disponibles : ${Object.keys(STATS).join(", ")})`);
		if (m.op !== "add" && m.op !== "mul") out.push(`${where} : op doit être "add" ou "mul" (reçu "${m.op}")`);
		if (typeof m.value !== "number") out.push(`${where} : value doit être un nombre`);
		for (const k of m.units ?? []) if (!known(d.units, k)) out.push(`${where} : unité inconnue "${k}"`);
		for (const k of m.resources ?? []) if (!known(d.resources, k)) out.push(`${where} : ressource inconnue "${k}"`);
	};

	const checkAmounts = (where: string, table: Loose | undefined) => {
		for (const [k, n] of Object.entries(table ?? {})) {
			if (k !== "*" && !known(d.resources, k)) out.push(`${where} : ressource inconnue "${k}" (ou "*" pour toutes les autres)`);
			if (typeof n !== "number" || n < 0) out.push(`${where} : "${k}" doit être un nombre >= 0`);
		}
	};

	const checkEffect = (where: string, e: Loose) => {
		if (e.scope !== undefined) {
			if (e.type !== "heal" && e.type !== "modifier") out.push(`${where} : scope n'est possible que pour heal et modifier`);
			else if (!["local", "region", "global"].includes(e.scope)) out.push(`${where} : scope doit être "local", "region" ou "global"`);
		}
		switch (e.type) {
			case "storage":
				checkAmounts(where, e.amount);
				break;
			case "recruit":
				if (!Array.isArray(e.units) || e.units.length === 0) out.push(`${where} : recruit demande une liste "units"`);
				for (const k of e.units ?? []) if (!known(d.units, k)) out.push(`${where} : unité inconnue "${k}"`);
				break;
			case "modifier":
				checkModifier(where, e);
				break;
			case "food":
				break;
			case "craft":
				if (!(e.slots >= 1) || !(e.seconds > 0)) out.push(`${where} : craft demande slots >= 1 et seconds > 0`);
				for (const side of ["input", "output"]) {
					if (!Object.keys(e[side] ?? {}).length) out.push(`${where} : craft demande "${side}"`);
					for (const [k, n] of Object.entries(e[side] ?? {})) if (!known(d.resources, k) || !((n as number) > 0)) out.push(`${where} : craft ${side} invalide "${k}"`);
				}
				for (const k of e.units ?? []) if (!known(d.units, k)) out.push(`${where} : unité inconnue "${k}"`);
				break;
			case "reopen":
				if (!(e.amount > 0)) out.push(`${where} : reopen demande amount > 0`);
				if (e.gatherSeconds !== undefined && !(e.gatherSeconds > 0)) out.push(`${where} : reopen, gatherSeconds doit être un nombre > 0`);
				break;
			case "trade":
			case "expedition":
				break;
			case "heal":
				if (!(e.amount > 0)) out.push(`${where} : heal demande amount > 0`);
				if (!(e.everySeconds > 0)) out.push(`${where} : heal demande everySeconds > 0`);
				break;
			default:
				out.push(`${where} : type d'effet inconnu "${e.type}" (disponibles : ${EFFECT_TYPES.join(", ")})`);
		}
	};

	for (const [id, b] of Object.entries<Loose>(d.buildings)) {
		(b.effects ?? []).forEach((e: Loose, i: number) => checkEffect(`buildings.json : "${id}" effet ${i + 1}`, e));
		const level = b.requires?.townLevel;
		if (level !== undefined && typeof level !== "number") out.push(`buildings.json : "${id}".requires.townLevel doit être un nombre`);
		if (b.requires?.if !== undefined) checkCondition(b.requires.if, `buildings.json : "${id}".requires.if`, (ok, message) => ok || out.push(message));
	}

	for (const [id, u] of Object.entries<Loose>(d.units)) {
		checkAmounts(`units.json : "${id}".cost`, u.cost);
		(u.modifiers ?? []).forEach((m: Loose, i: number) => checkModifier(`units.json : "${id}" modificateur ${i + 1}`, m));
		for (const k of u.canCross ?? []) {
			if (!known(VEILS, k) && !known(TERRAINS, k)) out.push(`units.json : "${id}".canCross : "${k}" n'est ni un terrain ni une vapeur`);
		}
	}

	for (const [id, t] of Object.entries<Loose>(d.tools)) {
		(t.modifiers ?? []).forEach((m: Loose, i: number) => checkModifier(`tools.json : "${id}" modificateur ${i + 1}`, m));
	}

	for (const l of d.levels ?? []) checkAmounts(`town.json : niveau ${l.level} storage`, l.storage);
	for (const l of d.levels ?? []) for (const k of l.recruit ?? []) if (!d.units[k]) out.push(`town.json : niveau ${l.level}, recruit : unité inconnue "${k}"`);

	return out;
}
