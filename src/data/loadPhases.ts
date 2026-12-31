/*
 * CHARGEMENT DES PHASES — src/data/json/phases/<scénario>/<numéro>[-nom].json (voir docs/PHASES.md), appelé par data/loader.ts.
 *
 * Pour chaque fichier : rattache d'abord les textes de src/locales/<langue>/scenarios.json (nom et introduction de la phase,
 * texte des objectifs, des tuiles, nom des gisements et des terrains), puis vérifie le nom du fichier, les champs, les objectifs,
 * les évènements, les récompenses, le scénario suivant, la carte (`map`), les gisements, les terrains et les tuiles.
 * Retourne { scénario: { numéro: PhaseDef } }. Les messages disent le fichier et le champ fautifs, comme le reste du chargeur.
 *
 * Les terrains (`terrain`) et les tuiles (`tiles`) ont la même forme que dans un scénario. Un id déjà présent est REMPLACÉ,
 * `{ "id": "...", "remove": true }` le retire (voir engine/systems/phases.ts, mergeById).
 */
import { TERRAINS } from "../engine/terrain";
import type { PhaseDef } from "../engine/types";
import { hasText } from "../i18n";
import { defineText } from "./localize";
import { checkObjectives } from "./validateObjectives";
import { checkPlaylistRef } from "./validateMusic";
import { checkTriggers } from "./validateTriggers";
import { checkReward as checkStoryReward } from "./validateStory";

type Need = (ok: boolean, message: string) => void;
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- on valide à la main : le contenu est inconnu ici
type Loose = Record<string, any>;
/** Les tables du jeu dont les phases citent des ids (déjà chargées par loader.ts). */
interface Tables {
	buildings: Loose;
	resources: Loose;
	units: Loose;
	enemies: Loose;
	events: Loose;
	jokers: Loose;
	/** veils.json : les types de vapeur. */
	veils: Loose;
	/** La musique validée (voir validateMusic.ts). */
	music: Parameters<typeof checkPlaylistRef>[0];
}

/** Les champs d'une phase. Une faute de frappe (« objectif ») est signalée au lieu d'être ignorée. */
const FIELDS = ["objectives", "victory", "events", "rewards", "next", "advanceOn", "addResources", "map", "terrain", "tiles", "expeditions"];
const MAP_FIELDS = ["width", "height", "veils", "reveal"];
const ZONE_FIELDS = ["id", "kind", "name", "cells", "sound", "soundRange", "remove"];
const TILE_FIELDS = ["id", "cell", "text", "event", "trigger", "unique", "always", "chance", "who", "describe", "remove"];
/** Nom d'un fichier de phase : « 2 », « 3-forge »… (le numéro d'abord). */
const FILE = /^(\d+)(?:-[\w-]+)?$/;
const CELL = /^[A-Z][0-9]+$/;
/** "F3" ou "A1:E5" */
const SPEC = /^[A-Z][0-9]+(:[A-Z][0-9]+)?$/;
const has = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);

/** Taille de la carte à un moment donné (elle ne fait que grandir d'une phase à l'autre). */
interface Size {
	width: number;
	height: number;
}

/** La case « D5 » est-elle dans une carte de cette taille ? */
const inSize = (cell: string, size: Size): boolean =>
	CELL.test(cell) && cell.charCodeAt(0) - 65 < size.width && parseInt(cell.slice(1), 10) >= 1 && parseInt(cell.slice(1), 10) <= size.height;
/** « D5 » ou « D1:D5 », dans une carte de cette taille ? */
const inSpec = (spec: unknown, size: Size): boolean => typeof spec === "string" && SPEC.test(spec) && spec.split(":").every((c) => inSize(c, size));

/** Ce que les phases d'une carte se partagent : ids déjà pris, ids présents à ce stade, taille de la carte (mise à jour au fil des phases). */
interface Shared {
	events: Map<string, string>;
	nodes: Set<string>;
	zones: Set<string>;
	tiles: Set<string>;
	size: Size;
}

export function loadPhases(raw: Loose, scenarios: Loose, tables: Tables, need: Need): Record<string, Record<number, PhaseDef>> {
	const out: Record<string, Record<number, PhaseDef>> = {};
	for (const [sid, files] of Object.entries<Loose>(raw)) {
		if (!has(scenarios, sid)) {
			need(false, `phases/${sid}/ : le scénario "${sid}" n'existe pas (il faut json/scenarios/${sid}.json)`);
			continue;
		}
		const scenario = scenarios[sid];
		const ids = (list: Loose[] | undefined): string[] => (list ?? []).map((x) => x.id);
		const shared: Shared = {
			// Un évènement déclenché est mémorisé par son id pour toute la partie : ces ids ne se répètent pas d'une phase à l'autre.
			events: new Map<string, string>((scenario.events ?? []).map((e: Loose) => [e.id, `json/scenarios/${sid}.json`])),
			nodes: new Set(ids(scenario.resources)),
			zones: new Set(ids(scenario.terrain)),
			tiles: new Set(ids(scenario.tiles)),
			size: { width: scenario.width, height: scenario.height }, // la taille de la phase précédente (elle ne rétrécit jamais)
		};
		out[sid] = {};
		for (const f of numberedFiles(sid, files, need)) {
			const at = `phases/${sid}/${f.stem}.json`;
			const key = `scenarios:${sid}.phases.${f.n}`; // où sont les textes de cette phase (src/locales/<langue>/scenarios.json)
			attachTexts(f.json, key); // d'abord : la validation lit `text`
			const grown = f.json.map !== undefined;
			checkPhase(f.json, at, key, scenarios, tables, shared, need); // met `shared.size` à jour
			if (Array.isArray(f.json.objectives)) out[sid][f.n] = build(key, f.json, grown ? { ...shared.size } : null);
		}
	}
	return out;
}

/** Les fichiers d'une carte, avec leur numéro, dans l'ordre. Signale les noms faux, les doublons et les trous (2, 4…). */
function numberedFiles(sid: string, files: Loose, need: Need): { n: number; stem: string; json: Loose }[] {
	const list: { n: number; stem: string; json: Loose }[] = [];
	for (const [stem, json] of Object.entries<Loose>(files)) {
		const at = `phases/${sid}/${stem}.json`;
		const m = FILE.exec(stem);
		need(!!m, `${at} : le nom du fichier doit commencer par le numéro de la phase (2.json, 3-forge.json…)`);
		if (!m) continue;
		const n = Number(m[1]);
		need(n >= 2, `${at} : la phase 1 est le scénario lui-même (json/scenarios/${sid}.json) ; les fichiers de phase commencent à 2`);
		need(!list.some((x) => x.n === n), `${at} : il y a déjà un fichier pour la phase ${n}`);
		list.push({ n, stem, json });
	}
	list.sort((a, b) => a.n - b.n);
	need(list.every((f, i) => f.n === i + 2), `phases/${sid}/ : les phases doivent se suivre sans trou (2, 3, 4…), trouvé : ${list.map((f) => f.n).join(", ") || "aucune"}`);
	return list;
}

/** Rattache à chaque objet son texte de src/locales/<langue>/scenarios.json (accesseur qui suit la langue), quand le français le fournit. */
function attachTexts(p: Loose, key: string): void {
	const list = (x: unknown): Loose[] => (Array.isArray(x) ? x.filter((e) => e && typeof e === "object") : []);
	const attach = (obj: Loose, prop: string, k: string) => {
		if (hasText(k)) defineText(obj, prop, k);
	};
	list(p.objectives).forEach((o, i) => attach(o, "text", `${key}.objectives.${o.id ?? i + 1}.text`)); // l'id de l'objectif, sinon son numéro
	for (const r of list(p.addResources)) attach(r, "name", `${key}.resources.${r.id}.name`);
	for (const z of list(p.terrain)) attach(z, "name", `${key}.terrain.${z.id}.name`);
	for (const t of list(p.tiles)) attach(t, "text", `${key}.tiles.${t.id}.text`);
}

function checkPhase(p: Loose, at: string, key: string, scenarios: Loose, tables: Tables, shared: Shared, need: Need): void {
	for (const k of Object.keys(p)) need(FIELDS.includes(k), `${at} : champ inconnu "${k}" (possibles : ${FIELDS.join(", ")})`);
	checkObjectives(p, at, tables, need); // objectives (au moins un), victory
	checkTriggers(p, at, need); // events : at / on / match / after
	for (const ev of p.events ?? []) {
		need(has(tables.events, ev.event), `${at} : évènement inconnu "${ev.event}"`);
		need(!shared.events.has(ev.id), `${at} : évènement "${ev.id}" : cet id est déjà pris (${shared.events.get(ev.id)}), choisissez-en un autre`);
		shared.events.set(ev.id, at);
	}
	for (const r of p.rewards ?? []) checkStoryReward(r, at, tables, need);
	need(typeof p.next === "string" && has(scenarios, p.next), `${at} : next doit être le scénario d'histoire que cette phase lance (reçu "${p.next}")`);
	need(p.advanceOn === undefined || has(scenarios, p.advanceOn), `${at} : advanceOn "${p.advanceOn}" n'est pas un scénario`);
	if (p.map !== undefined) checkMapGrowth(p.map, at, tables, shared.size, need); // d'abord : le reste peut être dans les nouvelles cases
	for (const r of p.addResources ?? []) checkNode(r, at, shared, tables, need);
	checkEntries(p.terrain, at, "terrain", (z, who) => checkZone(z, who, shared, need), shared.zones, need);
	checkEntries(p.tiles, at, "tiles", (t, who) => checkTile(t, who, key, shared, tables, need), shared.tiles, need);
}

/** `map` : la nouvelle taille (jamais plus petite), la vapeur des nouvelles cases et les cases révélées. Met `size` à jour. */
function checkMapGrowth(m: Loose, at: string, tables: Tables, size: Size, need: Need): void {
	if (!m || typeof m !== "object" || Array.isArray(m)) return need(false, `${at} : map doit être { width, height, veils, reveal }`);
	for (const k of Object.keys(m)) need(MAP_FIELDS.includes(k), `${at} : map : champ inconnu "${k}" (possibles : ${MAP_FIELDS.join(", ")})`);
	const width = m.width ?? size.width;
	const height = m.height ?? size.height;
	need(Number.isInteger(width) && width >= 1 && width <= 26, `${at} : map.width doit être un entier de 1 à 26`);
	need(Number.isInteger(height) && height >= 1 && height <= 99, `${at} : map.height doit être un entier de 1 à 99`);
	need(width >= size.width && height >= size.height, `${at} : la carte ne peut pas rétrécir (${size.width} sur ${size.height} avant, ${width} sur ${height} ici)`);
	size.width = width;
	size.height = height;
	need(m.reveal === undefined || (Array.isArray(m.reveal) && m.reveal.every((c: unknown) => inSpec(c, size))), `${at} : map.reveal doit être une liste de cases ou de zones de la carte (ex. ["D1:D5"])`);
	for (const z of m.veils ?? []) {
		need(has(tables.veils, z?.kind), `${at} : map.veils : vapeur inconnue "${z?.kind}"`);
		need(Array.isArray(z?.cells) && z.cells.every((c: unknown) => inSpec(c, size)), `${at} : map.veils : "cells" doit être une liste de cases ou de zones de la carte`);
	}
}

/** Un gisement ajouté à la carte par la phase (même forme que scenarios/*.json > resources). */
function checkNode(r: Loose, at: string, shared: Shared, tables: Tables, need: Need): void {
	const who = `${at} : gisement "${r.id}"`;
	need(typeof r.id === "string" && r.id !== "", `${at} : un gisement n'a pas d'id`);
	need(!shared.nodes.has(r.id), `${who} : cet id est déjà pris par un gisement de la carte`);
	shared.nodes.add(r.id);
	need(has(tables.resources, r.kind), `${who} : type de ressource inconnu "${r.kind}"`);
	need(typeof r.cell === "string" && inSize(r.cell, shared.size), `${who} : la case "${r.cell}" n'est pas sur la carte (${shared.size.width} sur ${shared.size.height})`);
	need(typeof r.amount === "number" && r.amount > 0, `${who} : amount doit être un nombre > 0`);
}

/**
 * Une liste d'entrées (terrains, tuiles) : chacune est un objet avec un id, jamais deux fois le même id dans le fichier.
 * `remove: true` retire une entrée qui existe à ce stade ; sinon l'entrée est vérifiée par `check`, et son id devient « présent ».
 */
function checkEntries(list: unknown, at: string, field: string, check: (e: Loose, who: string) => void, present: Set<string>, need: Need): void {
	if (list === undefined) return;
	if (!Array.isArray(list)) return need(false, `${at} : ${field} doit être une liste`);
	const here = new Set<string>();
	list.forEach((e: Loose, i: number) => {
		if (!e || typeof e !== "object" || Array.isArray(e)) return need(false, `${at} : ${field} n° ${i + 1} doit être un objet`);
		const who = `${at} : ${field} "${e.id}"`;
		need(typeof e.id === "string" && e.id !== "", `${at} : ${field} n° ${i + 1} n'a pas d'id`);
		need(!here.has(e.id), `${who} : id en double dans ce fichier`);
		here.add(e.id);
		if (e.remove === true) {
			need(Object.keys(e).every((k) => k === "id" || k === "remove"), `${who} : avec "remove", seul l'id est utile`);
			need(present.has(e.id), `${who} : remove, aucun élément de ce nom à retirer`);
			present.delete(e.id);
			return;
		}
		need(e.remove === undefined, `${who} : remove ne vaut que true`);
		check(e, who);
		present.add(e.id); // nouveau, ou remplace celui du même id
	});
}

/** Une zone de terrain : comme dans scenarios/*.json > terrain. Une zone sans case (`"cells": []`) ne couvre plus rien. */
function checkZone(z: Loose, who: string, shared: Shared, need: Need): void {
	for (const k of Object.keys(z)) need(ZONE_FIELDS.includes(k), `${who} : champ inconnu "${k}" (possibles : ${ZONE_FIELDS.join(", ")})`);
	need(has(TERRAINS, z.kind), `${who} : type de terrain inconnu "${z.kind}" (disponibles : ${Object.keys(TERRAINS).join(", ")})`);
	need(Array.isArray(z.cells) && z.cells.every((c: unknown) => inSpec(c, shared.size)), `${who} : "cells" doit être une liste de cases ou de zones de la carte (${shared.size.width} sur ${shared.size.height})`);
	need(z.sound === undefined || typeof z.sound === "string", `${who} : sound doit être un nom de son (texte)`);
	need(z.soundRange === undefined || (typeof z.soundRange === "number" && z.soundRange > 0), `${who} : soundRange doit être un nombre > 0`);
}

/** Une tuile déclencheuse : comme dans scenarios/*.json > tiles (voir engine/tileData.ts pour le sens de chaque champ). */
function checkTile(t: Loose, who: string, key: string, shared: Shared, tables: Tables, need: Need): void {
	for (const k of Object.keys(t)) need(TILE_FIELDS.includes(k), `${who} : champ inconnu "${k}" (possibles : ${TILE_FIELDS.join(", ")})`);
	need(typeof t.cell === "string" && inSize(t.cell, shared.size), `${who} : la case "${t.cell}" n'est pas sur la carte (${shared.size.width} sur ${shared.size.height})`);
	need(!!t.text || !!t.event, `${who} : ni évènement ni texte (le texte s'écrit dans src/locales/<langue>/scenarios.json, clé ${key.replace("scenarios:", "")}.tiles.${t.id}.text)`);
	need(t.event === undefined || has(tables.events, t.event), `${who} : évènement inconnu "${t.event}"`);
	need(t.trigger === undefined || t.trigger === "stop" || t.trigger === "pass", `${who} : trigger doit valoir "stop" ou "pass"`);
	need(t.chance === undefined || (typeof t.chance === "number" && t.chance >= 0 && t.chance <= 100), `${who} : chance doit être un nombre de 0 à 100`);
	for (const k of Array.isArray(t.who) ? t.who : t.who === undefined ? [] : [t.who]) need(has(tables.units, k), `${who} : who, unité inconnue "${k}"`);
}

/** La phase prête à servir : valeurs par défaut posées, nom et introduction rattachés (accesseurs qui suivent la langue). */
function build(key: string, p: Loose, size: Size | null): PhaseDef {
	const phase: Loose = {
		objectives: p.objectives,
		victory: p.victory,
		events: p.events ?? [],
		rewards: p.rewards ?? [],
		next: p.next,
		advanceOn: p.advanceOn,
		addResources: p.addResources ?? [],
		terrain: p.terrain ?? [],
		tiles: p.tiles ?? [],
		expeditions: p.expeditions,
		// la taille est ABSOLUE (celle de la carte pendant cette phase), même quand le fichier ne donne que la largeur ou la hauteur
		map: size ? { width: size.width, height: size.height, veils: p.map.veils ?? [], reveal: p.map.reveal ?? [] } : undefined,
	};
	for (const field of ["name", "intro"]) if (hasText(`${key}.${field}`)) defineText(phase, field, `${key}.${field}`);
	return phase as PhaseDef;
}
