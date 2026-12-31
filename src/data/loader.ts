/*
 * CHARGEUR DE DONNÉES
 *
 * Les .json ne sont pas vérifiés par TypeScript : une faute de frappe ("ouvriers" au lieu de "ouvrier")
 * ne se verrait qu'en pleine partie. Ce fichier remplace cette sécurité : il valide TOUTES les références
 * croisées au démarrage et liste les erreurs (fichier + champ) d'un coup.
 *
 * Pour ajouter une règle de validation : utilisez `need(condition, "message")`.
 */
import { checkContent } from "./checkContent";
import { HELP_CONDITIONS, HELP_PLACEHOLDERS } from "../engine/helpSchema";
import type { GameData } from "../engine/types";
import { checkAudio, checkMap, checkVeils } from "./validateMap";
import { checkMusic, checkPlaylistRef } from "./validateMusic";
import { checkObjectives } from "./validateObjectives";
import { checkPartners } from "./validatePartners";
import { checkCondition, checkReward as checkStoryReward, checkStory } from "./validateStory";
import { checkTriggers } from "./validateTriggers";
import { loadPhases } from "./loadPhases";
import {
	buildHelp,
	localizeBuildings,
	localizeEnemies,
	localizeEvents,
	localizeJokers,
	localizeResources,
	localizeScenarios,
	localizeTools,
	localizeUnits,
	localizeVeils,
} from "./localize";
import { hasText } from "../i18n";
import veilsRaw from "./json/veils.json";

export class DataError extends Error {}

/** Données brutes telles qu'importées des .json. */
export interface RawData {
	game: unknown;
	help: unknown;
	resources: { resources: unknown; foods: unknown };
	units: unknown;
	enemies: unknown;
	buildings: unknown;
	tools: unknown;
	town: { levels: unknown };
	jokers: unknown;
	events: unknown;
	/** Musique en streaming (music.json). Facultatif : absent = pas de musique. */
	music?: unknown;
	/** Clé = nom du fichier sans .json (donc l'id du scénario). */
	scenarios: Record<string, unknown>;
	/** Les phases : { scénario: { nom de fichier sans .json : contenu } } (src/data/phases/<scénario>/<n>[-nom].json). Facultatif. */
	phases?: Record<string, Record<string, unknown>>;
}

/** Retire récursivement les clés qui commencent par "_" (nos "commentaires" JSON). */
function strip<T>(value: T): T {
	if (Array.isArray(value)) return value.map(strip) as unknown as T;
	if (value && typeof value === "object") {
		return Object.fromEntries(
			Object.entries(value)
				.filter(([k]) => !k.startsWith("_"))
				.map(([k, v]) => [k, strip(v)]),
		) as T;
	}
	return value;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- on valide à la main : le contenu est inconnu ici
type Loose = Record<string, any>;

const CELL = /^[A-Z][0-9]+$/;
const cellIndex = (c: string) => ({
	x: c.charCodeAt(0) - 65,
	y: parseInt(c.slice(1), 10) - 1,
});

export function loadGameData(raw: RawData): GameData {
	const errors: string[] = [];
	const need = (ok: boolean, msg: string) => {
		if (!ok) errors.push(msg);
	};
	const has = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);

	const game = strip(raw.game) as Loose;
	const rawHelp = strip(raw.help) as Loose;
	const help = buildHelp(rawHelp); // la forme et les textes viennent de src/locales (voir localize.ts)
	for (const path of Object.keys(rawHelp.conditions ?? {})) need(hasText(`help:${path}`), `help.json : la condition "${path}" ne correspond à aucune ligne de l'aide`);
	const resources = strip(raw.resources.resources) as Loose;
	const foods = strip(raw.resources.foods) as Loose;
	const units = strip(raw.units) as Loose;
	const enemies = strip(raw.enemies) as Loose;
	const buildings = strip(raw.buildings) as Loose;
	const tools = strip(raw.tools) as Loose;
	const levels = strip(raw.town.levels) as Loose[];
	const jokers = strip(raw.jokers) as Loose;
	const events = strip(raw.events) as Loose;
	const scenarios = strip(raw.scenarios) as Loose;
	for (const s of Object.values<Loose>(scenarios)) {
		// Ancien format : un seul `objective`. Il devient la liste `objectives` (les fichiers existants continuent de marcher).
		if (s.objective !== undefined && s.objectives === undefined) s.objectives = [s.objective];
		delete s.objective;
	}
	const veils = strip(veilsRaw) as Loose;
	const music = checkMusic(strip(raw.music ?? {}) as Loose, need);
	checkStory({ units, resources }, need);
	localizeVeils(veils);
	localizeUnits(units);
	localizeTools(tools);
	localizeBuildings(buildings);
	localizeJokers(jokers);
	localizeResources(resources, foods);
	localizeEnemies(enemies);
	localizeEvents(events);
	localizeScenarios(scenarios);
	checkVeils(veils, need);

	// Documentation F1 : chaque {variable} et chaque condition `when` doit exister (sinon la phrase serait vide ou jamais affichée)
	const checkHelpText = (where: string, text: unknown, placeholders: readonly string[]) => {
		need(typeof text === "string", `help.json : ${where} doit être un texte`);
		if (typeof text !== "string") return;
		for (const m of text.matchAll(/\{(\w+)\}/g))
			need(
				placeholders.includes(m[1]),
				`help.json : ${where} utilise {${m[1]}}, inconnu ici (disponibles : ${placeholders.map((p) => `{${p}}`).join(" ") || "aucun"})`,
			);
	};
	const checkHelpSections = (where: string, sections: Loose[] | undefined, placeholders: readonly string[], conditions: readonly string[]) => {
		need(Array.isArray(sections), `help.json : ${where} doit être une liste de sections`);
		for (const s of sections ?? []) {
			checkHelpText(`${where} > titre de section`, s.heading, placeholders);
			for (const l of s.lines ?? []) {
				const text = typeof l === "string" ? l : l?.text;
				checkHelpText(`${where} > "${s.heading}" > ligne`, text, placeholders);
				const when = typeof l === "string" ? "" : (l?.when ?? "");
				for (const tok of when.split("+").filter(Boolean)) {
					need(
						conditions.includes(tok.replace(/^!/, "")),
						`help.json : ${where} > "${s.heading}" : condition inconnue "${tok}" (disponibles : ${conditions.join(", ") || "aucune ici"})`,
					);
				}
			}
		}
	};
	checkAudio(game.audio, need);
	need(
		game.audio?.hearRange === undefined || (typeof game.audio.hearRange === "number" && game.audio.hearRange >= 1),
		"game.json : audio.hearRange doit être un nombre >= 1 (distance en cases)",
	);
	need(
		game.audio?.musicVolume === undefined || (typeof game.audio.musicVolume === "number" && game.audio.musicVolume >= 0 && game.audio.musicVolume <= 1),
		"game.json : audio.musicVolume doit être un nombre de 0 à 1",
	);
	need(
		game.time === undefined || (game.time.hoursPerSecond > 0 && game.time.daysPerDistance > 0),
		"game.json : time.hoursPerSecond et time.daysPerDistance doivent être des nombres > 0",
	);
	need(typeof help.intro === "string", "help.json : intro manquant");
	for (const w of ["front", "back", "melee", "ranged", "flying"]) need(typeof help.words?.[w] === "string", `help.json : words.${w} manquant`);
	checkHelpSections("noSelection", help.noSelection?.sections, [], []);
	checkHelpText("noSelection.title", help.noSelection?.title, []);
	checkHelpSections("unit", help.unit?.sections, HELP_PLACEHOLDERS, HELP_CONDITIONS);
	checkHelpText("unit.title", help.unit?.title, HELP_PLACEHOLDERS);
	checkHelpSections("general", help.general, [], []);

	need(has(scenarios, game.startScenario), `game.json : startScenario "${game.startScenario}" n'existe pas dans scenarios/`);
	for (const k of Object.keys(game.startStock ?? {})) need(has(resources, k), `game.json : startStock référence la ressource inconnue "${k}"`);
	for (const k of Object.keys(game.startJokers ?? {})) need(has(jokers, k), `game.json : startJokers référence le joker inconnu "${k}"`);

	const checkCombat = (where: string, c?: Loose) => {
		if (!c) return;
		need(c.row === undefined || ["front", "back"].includes(c.row), `${where} : combat.row doit être "front" ou "back" (reçu "${c.row}")`);
		need(
			c.reach === undefined || ["melee", "ranged", "flying"].includes(c.reach),
			`${where} : combat.reach doit être "melee", "ranged" ou "flying" (reçu "${c.reach}")`,
		);
	};
	const rows = game.combat?.rows ?? {};
	need(
		typeof rows.front === "number" && typeof rows.back === "number" && rows.front + rows.back >= 1,
		"game.json : combat.rows.front et combat.rows.back doivent être des nombres (somme >= 1)",
	);
	for (const [id, r] of Object.entries<Loose>(resources))
		need(typeof r.gatherSeconds === "number" && r.gatherSeconds > 0, `resources.json : "${id}".gatherSeconds doit être un nombre > 0`);
	for (const [id, r] of Object.entries<Loose>(resources))
		need(r.sounds?.gather === undefined || typeof r.sounds.gather === "string", `resources.json : "${id}".sounds.gather doit être un nom de son`);
	for (const [id, u] of Object.entries<Loose>(units)) {
		for (const f of ["hp", "attack", "food"]) need(typeof u[f] === "number", `units.json : "${id}".${f} doit être un nombre`);
		for (const f of ["workSpeed", "capacity"]) need(typeof u[f] === "number" && u[f] > 0, `units.json : "${id}".${f} doit être un nombre > 0`);
		need(typeof u.label === "string", `units.json : "${id}".label manquant`);
		checkCombat(`units.json : "${id}"`, u.combat);
	}
	for (const [id, e] of Object.entries<Loose>(enemies)) checkCombat(`enemies.json : "${id}"`, e.combat);
	for (const [id, t] of Object.entries<Loose>(tools)) {
		for (const k of Object.keys(t.cost ?? {})) need(has(resources, k), `tools.json : "${id}" coûte une ressource inconnue "${k}"`);
		need(typeof t.slot === "string", `tools.json : "${id}".slot manquant`);
		need(
			["capacityMultiplier", "workSpeedMultiplier", "moveSpeedMultiplier", "harvest", "attack", "defense"].some((f) => t[f] !== undefined) ||
				(Array.isArray(t.modifiers) && t.modifiers.length > 0),
			`tools.json : "${id}" doit avoir au moins un effet (capacityMultiplier, workSpeedMultiplier, moveSpeedMultiplier, harvest, attack ou defense)`,
		);
		for (const f of ["capacityMultiplier", "workSpeedMultiplier"])
			need(t[f] === undefined || (typeof t[f] === "number" && t[f] > 0), `tools.json : "${id}".${f} doit être un nombre > 0`);
		for (const k of t.units ?? []) need(has(units, k), `tools.json : "${id}" référence l'unité inconnue "${k}"`);
	}
	for (const [id, b] of Object.entries<Loose>(buildings)) {
		for (const k of Object.keys(b.cost ?? {})) need(has(resources, k), `buildings.json : "${id}" coûte une ressource inconnue "${k}"`);
		need(typeof b.seconds === "number", `buildings.json : "${id}".seconds doit être un nombre`);
		need(b.sounds?.build === undefined || typeof b.sounds.build === "string", `buildings.json : "${id}".sounds.build doit être un nom de son`);
	}
	for (const message of checkContent({
		resources,
		units,
		buildings,
		tools,
		levels,
	}))
		need(false, message);
	checkPartners(resources, need);
	need(Array.isArray(levels) && levels.length > 0, "town.json : au moins un niveau de campement est requis");
	for (const l of levels ?? []) for (const k of Object.keys(l.slots ?? {})) need(has(buildings, k), `town.json : niveau ${l.level}, bâtiment inconnu "${k}"`);

	for (const [id, e] of Object.entries<Loose>(events)) {
		if (e.type === "attack") {
			need(has(enemies, e.enemy), `events.json : "${id}" référence l'ennemi inconnu "${e.enemy}"`);
			if (e.joker) need(has(jokers, e.joker), `events.json : "${id}" référence le joker inconnu "${e.joker}"`);
			if (e.flee?.loseUnit) need(has(units, e.flee.loseUnit), `events.json : "${id}" fuite : unité inconnue "${e.flee.loseUnit}"`);
			checkPlaylistRef(music, `events.json : "${id}".music`, e.music, need);
			for (const k of ["victory", "defeat", "fled", "joker"]) {
				if (e.then?.[k]) need(has(events, e.then[k]), `events.json : "${id}" then.${k} : évènement inconnu "${e.then[k]}"`);
			}
		} else if (e.type === "dialog") {
			need(typeof e.title === "string" && typeof e.text === "string", `events.json : "${id}" doit avoir title et text`);
			checkPlaylistRef(music, `events.json : "${id}".music`, e.music, need);
			for (const o of e.options ?? []) {
				need(typeof o.label === "string", `events.json : "${id}" : une option n'a pas de label`);
				if (o.if !== undefined) checkCondition(o.if, `events.json : "${id}" : option « ${o.label} »`, need);
				if (o.next) need(has(events, o.next), `events.json : "${id}" : option « ${o.label} », évènement suivant inconnu "${o.next}"`);
				for (const r of o.effects ?? []) checkStoryReward(r, `events.json : "${id}" : option « ${o.label} »`, { resources, jokers, units, music }, need);
			}
		} else if (e.type === "hint") {
			checkPlaylistRef(music, `events.json : "${id}".music`, e.music, need);
		} else {
			need(false, `events.json : "${id}" a un type inconnu "${e.type}"`);
		}
	}

	for (const [id, s] of Object.entries<Loose>(scenarios)) {
		const at = `scenarios/${id}.json`;
		s.id = id;
		checkMap(s, at, need, veils);
		need(typeof s.name === "string", `${at} : name manquant`);
		checkPlaylistRef(music, `${at} : music`, s.music, need);
		need(CELL.test(s.town ?? ""), `${at} : town "${s.town}" n'est pas une case (ex. C3)`);
		if (CELL.test(s.town ?? "")) {
			const c = cellIndex(s.town);
			need(c.x < s.width && c.y < s.height, `${at} : le campement ${s.town} est hors de la carte (carte ${s.width} sur ${s.height})`);
		}
		need(has(foods, s.fertility?.food), `${at} : fertility.food "${s.fertility?.food}" inconnu (resources.json > foods)`);
		for (const r of s.resources ?? []) {
			need(has(resources, r.kind), `${at} : ressource "${r.id}" de type inconnu "${r.kind}"`);
			need(CELL.test(r.cell ?? ""), `${at} : ressource "${r.id}" a une case invalide "${r.cell}"`);
			need(
				r.gatherSeconds === undefined || (typeof r.gatherSeconds === "number" && r.gatherSeconds > 0),
				`${at} : ressource "${r.id}" : gatherSeconds doit être un nombre > 0`,
			);
		}
		for (const k of Object.keys(s.units ?? {})) need(has(units, k), `${at} : unité inconnue "${k}"`);
		for (const list of ["required", "suggested"]) {
			for (const [section, known] of Object.entries({ units, resources, buildings })) {
				for (const [k, n] of Object.entries(s.expedition?.[list]?.[section] ?? {})) {
					need(has(known, k), `${at} : expedition.${list}.${section} : "${k}" n'existe pas`);
					need(typeof n === "number" && n > 0, `${at} : expedition.${list}.${section}."${k}" doit être un nombre > 0`);
				}
			}
		}
		checkObjectives(s, at, { buildings, resources, units, enemies }, need);
		checkTriggers(s, at, need);
		for (const ev of s.events ?? []) need(has(events, ev.event), `${at} : évènement inconnu "${ev.event}"`);
		for (const r of s.rewards ?? []) checkStoryReward(r, at, { resources, jokers, units, music }, need);
		if (s.next !== null) need(has(scenarios, s.next), `${at} : next "${s.next}" n'existe pas`);
		need(has(scenarios, s.returnTo), `${at} : returnTo "${s.returnTo}" n'existe pas`);
	}

	// Les phases des cartes (après les scénarios : elles s'appuient sur leur taille, leurs gisements et leurs évènements)
	const phases = loadPhases(strip(raw.phases ?? {}) as Loose, scenarios, { buildings, resources, units, enemies, events, jokers, veils, music }, need);

	if (errors.length) throw new DataError(`Données du jeu invalides :\n- ${errors.join("\n- ")}`);

	return {
		game,
		help,
		resources,
		foods,
		units,
		enemies,
		buildings,
		tools,
		town: levels,
		jokers,
		events,
		scenarios,
		music,
		phases,
	} as unknown as GameData;
}
