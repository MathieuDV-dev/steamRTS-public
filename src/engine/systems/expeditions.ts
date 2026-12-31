/*
 * SYSTÈME : EXPÉDITIONS — tout est décrit dans data/json/expeditions.json.
 *
 * EXPLORATION : un perce-brume part (searches) et revient avec un LIEU (world.found) ou les mains vides, selon la chance de réussite
 * de ce TYPE d'expédition (kinds > odds : chaque réussite baisse la chance, chaque échec la remonte, jamais sous `min`).
 * Une phase peut remettre les chances à 100 % et changer les distances (phase > expeditions : voir applyPhaseRules).
 *
 * UN LIEU est d'un type (kind) qui fixe ce qu'on peut y envoyer et ce qui se passe ensuite :
 *   mode "deposit"  : petit gisement. On y envoie des ouvriers, pas de carte : 1 ouvrier = perWorker ressources à chaque livraison,
 *                     une livraison à chaque aller-retour des ouvriers (la durée vient de la distance : voir systems/distance.ts).
 *                     Épuisé, les ouvriers rentrent (world.deposits).
 *   mode "scenario" : une vraie carte (aventure). onWin "returnAll" : tout le monde rentre (+ loot du scénario) ; "garrison" : seuls
 *                     les héros et alwaysReturn rentrent, la carte est gardée telle quelle avec ses troupes (world.garrison).
 * Un scénario peut avoir timeLimit (secondes) : le temps écoulé = échec, tout le monde rentre.
 */
import raw from "../../data/json/expeditions.json";
import type { GameContext } from "../context";
import { createWorld } from "../state";
import type { ExpeditionCargo, Exploration, ExpeditionSite, Id, Unit, World } from "../types";
import { builtEffects, effectsOfType } from "./effects";
import { holds } from "./conditions";
import { describeDuration, groupSpeed, roundTripSeconds, tripSeconds } from "./distance";
import { normalizeGroups } from "./groups";
import { isHero, unitName } from "./heroes/state";
import { isKind } from "./kinds";
import { signal } from "./signals";
import { addStock } from "./storage";
import { joinList, t } from "../../i18n";

const SCOUT = "percebrume";
const STEP = 10;

export type Section = "units" | "resources" | "buildings";
interface Requires { phase?: number }
export interface KindCfg {
	mode: "deposit" | "scenario";
	distance: [number, number];
	onWin?: "returnAll" | "garrison";
	cargo: Section[];
	units: "any" | "workers" | "military";
	odds?: { start: number; success: number; failure: number; min?: number };
	requires?: Requires;
	perWorker?: number;
}
export interface SearchCfg {
	kind: Id;
	seconds: number;
	story?: boolean;
	scenario?: Id;
	resource?: Id;
	amount?: [number, number];
	requires?: Requires;
}
const DATA = raw as unknown as { alwaysReturn: Id[]; kinds: Record<Id, KindCfg>; searches: Record<Id, SearchCfg> };
export const KINDS = DATA.kinds;
export const SEARCHES = DATA.searches;

const unlocked = (w: World, r?: Requires): boolean => (r?.phase ?? 1) <= (w.phase ?? 1);

/** Les recherches proposées maintenant (phase atteinte). */
export const searchesOf = (ctx: GameContext): Id[] =>
	Object.keys(SEARCHES).filter((id) => unlocked(ctx.world, SEARCHES[id].requires) && unlocked(ctx.world, KINDS[SEARCHES[id].kind].requires));

export const canSendExpeditions = (ctx: GameContext): boolean => !ctx.world.expedition && effectsOfType(builtEffects(ctx), "expedition").length > 0;

/** Les unités qui peuvent partir : toutes celles qui ne sont pas en train de construire. */
export const available = (w: World, kind: Id): Unit[] => w.units.filter((u) => u.kind === kind && u.task?.type !== "build");

/** Au repos : aucune tâche (récolte, artisanat, chantier) et pas en route. */
const isIdle = (u: Unit): boolean => !u.task && u.path.length === 0;

/** Qui peut partir vers un lieu de ce type : un petit gisement ne prend que les unités au repos. */
const departing = (w: World, k: KindCfg, kind: Id): Unit[] => (k.mode === "deposit" ? available(w, kind).filter(isIdle) : available(w, kind));

const allowedUnit = (ctx: GameContext, k: KindCfg, kind: Id): boolean => {
	const d = ctx.data.units[kind];
	return k.units === "workers" ? d.canHarvest : k.units === "military" ? !d.canHarvest && !d.canBuild : true;
};

/* ---------- Chances et distances ---------- */

/** Chance de réussite (en %) de ce type d'expédition : 100 s'il n'a pas de règle `odds`. */
export function oddsOf(w: World, kind: Id): number {
	const o = KINDS[kind].odds;
	return o ? Math.min(100, Math.max(o.min ?? 5, w.odds?.[kind] ?? o.start)) : 100;
}
function learn(w: World, kind: Id, ok: boolean): void {
	const o = KINDS[kind].odds;
	if (o) w.odds = { ...w.odds, [kind]: Math.min(100, Math.max(o.min ?? 5, oddsOf(w, kind) + (ok ? o.success : o.failure))) };
}
const rollInt = (ctx: GameContext, [a, b]: [number, number]): number => a + Math.floor(ctx.rng() * (b - a + 1));

/** Règles d'une phase (phase > expeditions) : `reset` remet les chances à 100 % ; `distance` change les fourchettes (sinon : inchangées). */
export function applyPhaseRules(w: World, rules?: { reset?: boolean; distance?: Record<Id, [number, number]> }): void {
	if (!rules) return;
	if (rules.reset) delete w.odds;
	if (rules.distance) w.ranges = { ...w.ranges, ...rules.distance };
}

/* ---------- Unités qui partent et reviennent ---------- */

function detach(ctx: GameContext, units: Unit[]): void {
	const w = ctx.world;
	for (const u of units) {
		if (u.carrying) addStock(ctx, u.carrying.kind, u.carrying.amount, true);
		Object.assign(u, { carrying: null, task: null, path: [], stepLeft: 0, groupId: null });
		if (u.hero) u.hero.assignment = null;
	}
	w.units = w.units.filter((u) => !units.includes(u));
	w.selected = null;
	w.selectedGroup = null;
	normalizeGroups(w, ctx.data);
}

/** Pose des unités sur le campement de `w`, en renumérotant celles dont l'identifiant est pris. */
function attach(ctx: GameContext, w: World, units: Unit[]): void {
	for (const u of units) {
		if (w.units.some((x) => x.id === u.id)) {
			let n = 1;
			while (w.units.some((x) => x.id === `${u.kind}-${n}`)) n++;
			u.id = `${u.kind}-${n}`;
			u.name = unitName(ctx.data, u.kind, n, u.gender);
		}
		Object.assign(u, { cell: { ...w.town }, carrying: null, task: null, path: [], stepLeft: 0, groupId: null });
		w.units.push(u);
	}
	normalizeGroups(w, ctx.data);
}

/* ---------- Lieux ---------- */

export function siteName(ctx: GameContext, s: ExpeditionSite): string {
	return s.scenario
		? t("expeditions:site.scenario", { name: ctx.data.scenarios[s.scenario].name, kind: t(`expeditions:kinds.${s.kind}`), time: describeDuration(ctx, tripSeconds(ctx, s.distance)) })
		: t("expeditions:site.deposit", { resource: ctx.data.resources[s.resource!].label, amount: s.amount ?? 0, time: describeDuration(ctx, tripSeconds(ctx, s.distance)) });
}

/** Le scénario que vise une recherche (l'histoire : la suite de la carte, quand elle attend une exploration). */
function scenarioOf(ctx: GameContext, s: SearchCfg): Id | null {
	const w = ctx.world;
	const id = s.story ? (w.def.nextBy === "expedition" && w.objectiveDone ? w.def.next : null) : (s.scenario ?? null);
	return id && id !== w.id ? id : null;
}

export function searchProblem(ctx: GameContext, id: Id): string | null {
	const w = ctx.world;
	const s = SEARCHES[id];
	if (KINDS[s.kind].mode === "scenario") {
		const sc = scenarioOf(ctx, s);
		if (!sc) return t("expeditions:noStory");
		if (ctx.state.worlds[sc]) return t("expeditions:conquered");
		if (w.found?.some((x) => x.scenario === sc)) return t("expeditions:alreadyFound");
	}
	if (w.explorations?.some((e) => e.search === id)) return t("expeditions:alreadySearching");
	return available(w, SCOUT).length ? null : t("expeditions:noScout");
}

export function explore(ctx: GameContext, id: Id): void {
	const problem = searchProblem(ctx, id);
	if (problem) return ctx.fail(problem);
	const unit = available(ctx.world, SCOUT)[0];
	const duration = SEARCHES[id].seconds;
	detach(ctx, [unit]);
	(ctx.world.explorations ??= []).push({ search: id, timer: 0, duration, unit });
	ctx.say(t("expeditions:left", { name: unit.name, duration: t("common:seconds", { count: duration }) }));
}

function makeSite(ctx: GameContext, search: Id): ExpeditionSite | null {
	const w = ctx.world;
	const s = SEARCHES[search];
	const base = { id: `${search}-${(w.siteSeq = (w.siteSeq ?? 0) + 1)}`, search, kind: s.kind, distance: rollInt(ctx, w.ranges?.[s.kind] ?? KINDS[s.kind].distance) };
	if (KINDS[s.kind].mode === "deposit") return { ...base, resource: s.resource, amount: rollInt(ctx, s.amount ?? [100, 100]) };
	const scenario = scenarioOf(ctx, s);
	return scenario ? { ...base, scenario } : null;
}

function finishExploration(ctx: GameContext, e: Exploration): void {
	const w = ctx.world;
	const kind = SEARCHES[e.search].kind;
	attach(ctx, w, [e.unit]);
	const ok = !KINDS[kind].odds || ctx.rng() * 100 < oddsOf(w, kind);
	learn(w, kind, ok);
	const site = ok ? makeSite(ctx, e.search) : null;
	if (!site) {
		ctx.emit({ type: "cue", cue: "error" });
		return ctx.say(t("expeditions:nothing", { name: e.unit.name }));
	}
	(w.found ??= []).push(site);
	ctx.emit({ type: "cue", cue: "discover" });
	ctx.say(t("expeditions:back", { name: e.unit.name, place: siteName(ctx, site) }));
}

/* ---------- Ce qu'on envoie ---------- */

export type Cargo = Record<Section, Record<Id, number>>;
export interface CargoLine {
	section: Section;
	id: Id;
	/** Ce qu'on possède (ou le nombre d'emplacements). */
	have: number;
	/** Ce qu'on peut choisir maintenant. */
	max: number;
	step: number;
	/** Quantité obligatoire : on ne peut pas descendre en dessous. 0 : rien d'imposé. */
	min: number;
}
export const emptyCargo = (): Cargo => ({ units: {}, resources: {}, buildings: {} });

/** Ressource engagée : envoyée + coût des bâtiments. */
const spent = (ctx: GameContext, c: Cargo, res: Id): number =>
	Object.entries(c.buildings).reduce((sum, [key, n]) => sum + n * (ctx.data.buildings[key].cost[res] ?? 0), c.resources[res] ?? 0);

/* ---------- Ce que le scénario visé impose ou propose ---------- */

const needsOf = (ctx: GameContext, site: ExpeditionSite) => (site.scenario ? ctx.data.scenarios[site.scenario].expedition : undefined);

/** Répartit les unités demandées entre les types présents (un héros transformé compte pour le héros d'origine). */
function unitShares(ctx: GameContext, k: KindCfg, wanted: Record<Id, number> = {}): Record<Id, number> {
	const present = [...new Set(ctx.world.units.map((u) => u.kind))];
	const out: Record<Id, number> = {};
	for (const [id, n] of Object.entries(wanted)) {
		const matches = present.filter((kind) => isKind(ctx.data, kind, id));
		let left = n;
		for (const kind of matches) {
			const take = Math.min(left, departing(ctx.world, k, kind).length - (out[kind] ?? 0));
			if (take > 0) out[kind] = (out[kind] ?? 0) + take;
			left -= Math.max(0, take);
		}
		if (left > 0) out[matches[0] ?? id] = (out[matches[0] ?? id] ?? 0) + left; // absent ou occupé : la ligne le montre quand même
	}
	return out;
}

const labelOf = (ctx: GameContext, section: Section, id: Id): string =>
	section === "units" ? ctx.data.units[id].label : section === "resources" ? ctx.data.resources[id].label : ctx.data.buildings[id].label;

const listNeeds = (ctx: GameContext, needs: [Section, Id, number][]): string =>
	joinList(needs.map(([section, id, amount]) => t("common:amountOf", { amount, label: labelOf(ctx, section, id) })));

const entries = (c: ExpeditionCargo = {}): [Section, Id, number][] =>
	(["units", "resources", "buildings"] as const).flatMap((section) => Object.entries(c[section] ?? {}).map(([id, n]): [Section, Id, number] => [section, id, n]));

/** « 1 Garreth, 20 pierre » : ce qui est obligatoire pour ce lieu (null : rien). */
export function requiredText(ctx: GameContext, site: ExpeditionSite): string | null {
	const needs = entries(needsOf(ctx, site)?.required);
	return needs.length ? listNeeds(ctx, needs) : null;
}

/** Ce qui manque à cette cargaison par rapport à l'obligatoire (null : rien). */
function missingText(ctx: GameContext, site: ExpeditionSite, c: Cargo): string | null {
	const sent = (section: Section, id: Id): number =>
		section !== "units" ? (c[section][id] ?? 0) : Object.entries(c.units).reduce((sum, [kind, n]) => sum + (isKind(ctx.data, kind, id) ? n : 0), 0);
	const missing = entries(needsOf(ctx, site)?.required)
		.map(([section, id, n]): [Section, Id, number] => [section, id, n - sent(section, id)])
		.filter(([, , n]) => n > 0);
	return missing.length ? listNeeds(ctx, missing) : null;
}

/** La cargaison à l'ouverture du panneau : l'obligatoire puis le proposé, dans la limite de ce qu'on a. */
export function initialCargo(ctx: GameContext, site: ExpeditionSite): Cargo {
	const needs = needsOf(ctx, site);
	let cargo = emptyCargo();
	for (const wanted of [needs?.required, needs?.suggested]) {
		const units = unitShares(ctx, KINDS[site.kind], wanted?.units);
		for (const [section, id, n] of entries({ ...wanted, units })) {
			const line = cargoLines(ctx, cargo, site).find((l) => l.section === section && l.id === id);
			if (line) cargo = { ...cargo, [section]: { ...cargo[section], [id]: Math.max(cargo[section][id] ?? 0, Math.min(n, line.max)) } };
		}
	}
	return cargo;
}

/** Les lignes du panneau : seulement ce que le type de lieu permet d'envoyer. */
export function cargoLines(ctx: GameContext, c: Cargo, site: ExpeditionSite): CargoLine[] {
	const w = ctx.world;
	const k = KINDS[site.kind];
	const stock = (res: Id) => ctx.state.stock[res] ?? 0;
	const required = needsOf(ctx, site)?.required;
	const shares = unitShares(ctx, k, required?.units);
	const units = !k.cargo.includes("units")
		? []
		: [...new Set([...w.units.map((u) => u.kind), ...Object.keys(shares)])]
				.filter((id) => allowedUnit(ctx, k, id))
				.map((id): CargoLine => {
					const have = departing(w, k, id).length;
					return { section: "units", id, have, max: have, step: 1, min: shares[id] ?? 0 };
				});
	const resources = !k.cargo.includes("resources")
		? []
		: Object.keys(ctx.data.resources)
				.filter((id) => stock(id) > 0 || (required?.resources?.[id] ?? 0) > 0)
				.map((id): CargoLine => ({ section: "resources", id, have: stock(id), max: stock(id) - spent(ctx, c, id) + (c.resources[id] ?? 0), step: STEP, min: required?.resources?.[id] ?? 0 }));
	const slots = ctx.data.town[0].slots;
	const buildings = !k.cargo.includes("buildings")
		? []
		: Object.entries(ctx.data.buildings)
				.filter(([id, b]) => (slots[id] ?? 0) > 0 && (b.requires?.townLevel ?? 1) <= 1 && holds(ctx, b.requires?.if))
				.map(([id, b]): CargoLine => {
					const more = Math.min(...Object.entries(b.cost).map(([res, n]) => (n > 0 ? Math.floor((stock(res) - spent(ctx, c, res)) / n) : Infinity)));
					return { section: "buildings", id, have: slots[id], max: Math.min(slots[id], (c.buildings[id] ?? 0) + more), step: 1, min: required?.buildings?.[id] ?? 0 };
				});
	return [...units, ...resources, ...buildings];
}

export function adjustCargo(c: Cargo, line: CargoLine, delta: -1 | 1): Cargo {
	const value = c[line.section][line.id] ?? 0;
	const next = delta > 0 ? Math.min(line.max, value + line.step) : Math.max(0, Math.ceil(value / line.step - 1) * line.step);
	const floor = Math.min(line.min, line.max); // l'obligatoire ne se retire pas
	return { ...c, [line.section]: { ...c[line.section], [line.id]: Math.max(floor, next) } };
}

/** Envoie l'expédition vers un lieu découvert. Retourne false si c'est refusé (la raison est dite quand il y en a une). */
export function launchSite(ctx: GameContext, siteId: Id, c: Cargo): boolean {
	const w = ctx.world;
	const site = w.found?.find((s) => s.id === siteId);
	if (!site || !canSendExpeditions(ctx)) return false;
	const k = KINDS[site.kind];
	const missing = missingText(ctx, site, c);
	if (missing) {
		ctx.fail(t("expeditions:missingRequired", { items: missing }));
		return false;
	}
	if (!Object.values(c.units).some((n) => n > 0)) {
		const nobodyIdle = k.mode === "deposit" && !w.units.some((u) => allowedUnit(ctx, k, u.kind) && isIdle(u));
		ctx.fail(t(nobodyIdle ? "expeditions:noIdleWorker" : "expeditions:noUnit"));
		return false;
	}
	const lines = cargoLines(ctx, c, site);
	const allowed = new Set(lines.map((l) => `${l.section}:${l.id}`));
	const outside = (Object.keys(c) as Section[]).some((sec) => Object.entries(c[sec]).some(([id, n]) => n > 0 && !allowed.has(`${sec}:${id}`)));
	if (outside || lines.some((l) => (c[l.section][l.id] ?? 0) > l.max)) return false;
	if (site.scenario && ctx.state.worlds[site.scenario]) {
		ctx.fail(t("expeditions:conquered"));
		return false;
	}

	const units = Object.entries(c.units).flatMap(([kind, n]) => departing(w, k, kind).slice(0, n));
	for (const res of Object.keys(ctx.data.resources)) ctx.state.stock[res] = (ctx.state.stock[res] ?? 0) - spent(ctx, c, res);
	detach(ctx, units);
	w.found = (w.found ?? []).filter((s) => s.id !== site.id);

	if (k.mode === "deposit") {
		(w.deposits ??= []).push({ id: site.id, kind: site.kind, resource: site.resource!, left: site.amount ?? 0, distance: site.distance, timer: 0, workers: units });
		ctx.say(t("expeditions:workersLeft", { count: units.length, resource: ctx.data.resources[site.resource!].label, duration: describeDuration(ctx, cycleOf(ctx, { distance: site.distance, workers: units })) }));
		return true;
	}
	const dest = createWorld(ctx.data.scenarios[site.scenario!], ctx.data, () => ctx.rng());
	dest.expedition = site.kind;
	for (const [res, n] of Object.entries(c.resources)) dest.stock[res] = (dest.stock[res] ?? 0) + n;
	dest.buildings = Object.entries(c.buildings).flatMap(([key, n]) => Array<Id>(n).fill(key));
	attach(ctx, dest, units);
	ctx.state.worlds[dest.id] = dest;
	ctx.state.currentId = dest.id;
	ctx.say(t("expeditions:departed", { place: dest.def.name }));
	return true;
}

/* ---------- Retour ---------- */

/** Fait rentrer une carte d'expédition. `win` : victoire (garnison éventuelle, butin) ; sinon tout rentre, stock compris. */
function returnFrom(ctx: GameContext, from: World, homeId: Id, win: boolean): void {
	const home = ctx.state.worlds[homeId];
	if (!from.expedition || !home) return;
	const keep = win && KINDS[from.expedition]?.onWin === "garrison";
	const going = keep ? from.units.filter((u) => isHero(ctx.data, u) || DATA.alwaysReturn.includes(u.kind)) : [...from.units];
	attach(ctx, home, going);
	if (win) for (const [res, n] of Object.entries(from.def.loot ?? {})) home.stock[res] = (home.stock[res] ?? 0) + n;
	if (keep) {
		from.units = from.units.filter((u) => !going.includes(u));
		from.garrison = true; // la carte reste telle quelle : ses troupes la défendent (le stock y reste aussi)
		from.selected = null;
		from.selectedGroup = null;
		normalizeGroups(from, ctx.data);
	} else {
		for (const [res, n] of Object.entries(from.stock)) home.stock[res] = (home.stock[res] ?? 0) + n;
		delete ctx.state.worlds[from.id];
	}
	ctx.state.currentId = homeId;
	signal(ctx, "expedition.end", { kind: from.expedition, outcome: win ? "win" : "fail" }); // porte ouverte : jauge de pillage, représailles…
}

/** Victoire d'un scénario d'expédition (appelée par systems/scenario.ts). Sans effet pour une carte qui n'en est pas une. */
export const bringBack = (ctx: GameContext, from: World, homeId: Id): void => returnFrom(ctx, from, homeId, true);

/* ---------- À chaque tick ---------- */

/** Durée d'une livraison : l'aller-retour des ouvriers, au rythme du plus lent (systems/distance.ts : 1 distance = 1 jour). */
const cycleOf = (ctx: GameContext, d: { distance: number; workers: Unit[] }): number => Math.max(1, Math.round(roundTripSeconds(ctx, d.distance, groupSpeed(ctx, d.workers))));

function deliver(ctx: GameContext, w: World, d: NonNullable<World["deposits"]>[number], dt: number): void {
	const k = KINDS[d.kind];
	const cycle = cycleOf(ctx, d);
	d.timer += dt;
	if (d.timer < cycle) return;
	d.timer -= cycle;
	const amount = Math.min(d.left, d.workers.length * (k.perWorker ?? 10));
	d.left -= amount;
	addStock(ctx, d.resource, amount, true);
	const label = ctx.data.resources[d.resource].label;
	ctx.emit({ type: "note", text: t("expeditions:delivered", { amount, label, left: d.left }), cue: "deposit" });
	if (d.left > 0) return;
	w.deposits = (w.deposits ?? []).filter((x) => x !== d);
	attach(ctx, w, d.workers);
	ctx.say(t("expeditions:depletedSite", { count: d.workers.length, resource: label }));
}

/** Temps écoulé sur une carte d'expédition : c'est un échec, tout le monde rentre. */
function checkLimit(ctx: GameContext): void {
	const w = ctx.world;
	const limit = w.def.timeLimit;
	if (!w.expedition || !limit || w.objectiveDone || w.time < limit) return;
	w.objectiveDone = true;
	ctx.emit({ type: "cue", cue: "lose" });
	ctx.ask({
		title: t("expeditions:failedTitle"),
		text: t("expeditions:failed"),
		options: [
			{
				label: t("common:continue"),
				run: () => {
					returnFrom(ctx, w, w.def.returnTo, false);
					ctx.say(t("expeditions:returned"));
				},
			},
		],
	});
}

export function updateExpeditions(ctx: GameContext, dt: number): void {
	const w = ctx.world;
	for (const e of [...(w.explorations ?? [])]) {
		e.timer += dt;
		if (e.timer < e.duration) continue;
		w.explorations = (w.explorations ?? []).filter((x) => x !== e);
		finishExploration(ctx, e);
	}
	for (const d of [...(w.deposits ?? [])]) deliver(ctx, w, d, dt);
	checkLimit(ctx);
}
