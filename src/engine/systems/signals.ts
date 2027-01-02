/*
 * SYSTÈME : SIGNAUX ET DÉCLENCHEURS — des évènements qui se réveillent sur une ACTION du joueur, pas seulement sur l'heure.
 *
 * Un scénario liste ses évènements (data/json/scenarios/*.json > events). Chaque entrée a UN déclencheur :
 *   { "id": "a", "event": "tuto-intro", "at": 1 }                                  l'heure de la carte (comme avant)
 *   { "id": "b", "event": "tuto-bravo", "on": "harvest.start", "match": { "resource": "gold" }, "after": "a" }
 *                                                                                    un SIGNAL émis par le jeu
 *   - `match` : filtre sur les paramètres du signal (valeur, ou liste de valeurs acceptées) ; absent : tout signal convient ;
 *   - `after` : id (ou liste d'ids) d'évènements qui doivent s'être déjà déclenchés (ou avoir été passés) ;
 *   - un évènement ne se déclenche qu'UNE fois (mémorisé dans world.fired, donc sauvegardé).
 *
 * Les signaux sont émis par les SYSTÈMES quand une chose SE PRODUIT (l'ouvrier commence à récolter), jamais quand l'ordre est
 * donné : un ordre donné pendant la pause, puis annulé avec Z, ne consomme donc aucun évènement. Seuls les signaux de pure
 * navigation (IMMEDIATE_SIGNALS : sélection, ouverture d'un menu…) passent pendant la pause (voir Game.signal).
 *
 * PERFORMANCE : le registre d'une carte est construit une fois (WeakMap sur l'objet World, donc refait après un chargement).
 *   - les évènements à l'heure sont triés : checkTimers regarde seulement le premier, à chaque tick ;
 *   - les évènements à signal sont rangés PAR NOM de signal : émettre un signal que personne n'écoute ne coûte qu'une lecture ;
 *   - un évènement dont `after` n'est pas satisfait n'écoute RIEN (liste d'attente) ; il commence à écouter dès que ses
 *     prérequis sont déclenchés ;
 *   - un évènement déclenché ou passé (skipEvents) est retiré de toutes les listes.
 *
 * Ce fichier ne dépend que des types : le déclenchement lui-même (dialogue, indice) est dans events.ts.
 * Pour AJOUTER un signal : le nommer dans SIGNALS, puis l'émettre avec signal(ctx, "nom", { paramètres }) là où la chose se produit.
 */
import type { GameContext } from "../context";
import type { Id, ScenarioDef, World } from "../types";
import { phaseTime } from "../phaseTime";

export type ScenarioEvent = ScenarioDef["events"][number];
export type SignalParams = Record<string, string | number>;
/** Les paramètres, ou une fonction qui les calcule (appelée seulement si quelqu'un écoute : évite un calcul pour rien). */
export type LazyParams = SignalParams | (() => SignalParams);
/** Un type d'unité et ses parents (systems/kinds.ts > lineageOf). */
export type Lineage = (kind: string) => string[];

/**
 * Les signaux connus (le chargeur refuse un `on` absent d'ici). Paramètres :
 *   select          kind (type d'unité, ou "group")                     une unité ou un groupe vient d'être sélectionné
 *   harvest.start   unit, resource (type : gold…), node (id du gisement)  l'ouvrier COMMENCE à récolter (à chaque cycle)
 *   harvest.deposit unit, resource                                        un ouvrier dépose sa récolte au campement
 *   build.start     building, unit                                        le chantier démarre (premier tick de travail)
 *   build.done      building                                              un bâtiment est terminé
 *   arrive          unit, cell (« B2 »), place (id d'un lieu, ou "")       une unité arrive au bout de son chemin
 *   discover        cell, unit                                            une case inconnue vient d'être découverte
 *   recruit         unit                                                  une recrue arrive au campement
 *   upgrade         tool                                                  une amélioration est achetée
 *   combat.end      outcome (victory | defeat | fled), enemy              un combat est terminé (après « Continuer »)
 *   menu.open       menu (actions, harvest, goto, build, recruit, upgrades) un menu vient de s'ouvrir (interface)
 *   help.open       (aucun)                                               l'aide F1 vient de s'ouvrir (interface)
 *   event.done      event                                                 un dialogue a reçu sa réponse
 *   trade.done      partner, resource, gold                               un convoi de commerce est rentré (systems/trade.ts)
 *   order.done      order, result (done | failed)                         une commande de la métropole est réglée (systems/orders.ts)
 */
export const SIGNALS = [
	"select",
	"harvest.start",
	"harvest.deposit",
	"build.start",
	"build.done",
	"arrive",
	"discover",
	"recruit",
	"upgrade",
	"combat.end",
	"menu.open",
	"help.open",
	"event.done",
	"expedition.end",
	"trade.done",
	"order.done",
		"choice.set",
] as const;
export type SignalName = (typeof SIGNALS)[number];

/**
 * Signaux qui passent même pendant la pause : ce ne sont pas des ordres annulables (Z). Les autres sont ignorés pendant la pause
 * (le tick ne tourne pas, donc ils ne se produisent pas : ce filet couvre un ordre qui s'exécuterait tout de suite).
 */
export const IMMEDIATE_SIGNALS: ReadonlySet<string> = new Set(["select", "menu.open", "help.open", "upgrade"]);

/** Ce que les systèmes appellent. Sans effet si le contexte n'a pas de `signal` (contextes de test minimaux). */
export function signal(ctx: GameContext, name: SignalName, params: LazyParams = {}): void {
	ctx.signal?.(name, params);
}

/* ---------- Registre ---------- */

interface Registry {
	/** Évènements à l'heure, prêts, triés par `at`. */
	timers: ScenarioEvent[];
	/** Évènements à signal, prêts, par nom de signal. */
	listening: Map<string, ScenarioEvent[]>;
	/** Évènements dont `after` n'est pas satisfait : ils n'écoutent rien. */
	waiting: ScenarioEvent[];
}

const registries = new WeakMap<World, Registry>();

/** Les évènements de la carte ont changé (nouvelle phase) : le registre sera refait depuis `w.def.events`. */
export const resetRegistry = (w: World): void => {
	registries.delete(w);
};

const afterOf = (ev: ScenarioEvent): Id[] => (ev.after === undefined ? [] : Array.isArray(ev.after) ? ev.after : [ev.after]);
const isReady = (w: World, ev: ScenarioEvent): boolean => afterOf(ev).every((id) => w.fired.includes(id));

function enlist(reg: Registry, w: World, ev: ScenarioEvent): void {
	if (!isReady(w, ev)) {
		reg.waiting.push(ev);
		return;
	}
	if (ev.on) {
		const list = reg.listening.get(ev.on);
		if (list) list.push(ev);
		else reg.listening.set(ev.on, [ev]);
		return;
	}
	const at = ev.at ?? 0;
	let i = reg.timers.length;
	while (i > 0 && (reg.timers[i - 1].at ?? 0) > at) i--; // tri stable : à heure égale, l'ordre du fichier
	reg.timers.splice(i, 0, ev);
}

function unlist(reg: Registry, ev: ScenarioEvent): void {
	for (const list of [reg.timers, reg.waiting, reg.listening.get(ev.on ?? "") ?? []]) {
		const i = list.indexOf(ev);
		if (i >= 0) list.splice(i, 1);
	}
}

function registryOf(w: World): Registry {
	let reg = registries.get(w);
	if (!reg) {
		reg = { timers: [], listening: new Map(), waiting: [] };
		registries.set(w, reg);
		for (const ev of w.def.events) if (!w.fired.includes(ev.id)) enlist(reg, w, ev); // ceux déjà déclenchés (sauvegarde) n'écoutent pas
	}
	return reg;
}

/** L'évènement est résolu (déclenché ou passé) : il n'écoute plus, et ceux qui l'attendaient se mettent à écouter. */
function resolve(w: World, ev: ScenarioEvent): void {
	const reg = registryOf(w);
	if (!w.fired.includes(ev.id)) w.fired.push(ev.id);
	unlist(reg, ev);
	for (const waiting of [...reg.waiting]) {
		if (!isReady(w, waiting)) continue;
		unlist(reg, waiting);
		enlist(reg, w, waiting);
	}
}

/* ---------- Lecture et déclenchement ---------- */

/** Un signal reçu correspond-il au filtre `match` ? (une valeur, ou une liste de valeurs acceptées) */
export function matches(match: ScenarioEvent["match"], params: SignalParams, lineage: Lineage = (k) => [k]): boolean {
	if (!match) return true;
	return Object.entries(match).every(([key, wanted]) => {
		const got = params[key];
		if (got === undefined) return false;
		// Un type d'unité vaut aussi pour ses parents : « garreth » convient à une variante de Garreth (systems/kinds.ts).
		const values = key === "unit" || key === "kind" ? lineage(String(got)) : [String(got)];
		return (Array.isArray(wanted) ? wanted : [wanted]).some((x) => values.includes(String(x)));
	});
}

/** Quelqu'un écoute-t-il ce signal ? */
export const isListening = (w: World, name: string): boolean => (registryOf(w).listening.get(name)?.length ?? 0) > 0;

/** L'évènement à l'heure qui est dû (il est marqué déclenché), ou null. Un seul par appel, comme avant. */
export function takeDueTimer(w: World, allowed: (ev: ScenarioEvent) => boolean = () => true): ScenarioEvent | null {
	// `allowed` : la condition (`if`) de l'évènement est-elle vraie ? Sinon il est PASSÉ sans rien dire (comme skipEvents), et le suivant est regardé.
	const reg = registryOf(w);
	while (reg.timers.length > 0) {
		const next = reg.timers[0];
		if (phaseTime(w) < (next.at ?? 0)) return null;
		resolve(w, next);
		if (allowed(next)) return next;
	}
	return null;
}

/** Les évènements réveillés par ce signal (ils sont marqués déclenchés). */
export function takeSignalled(w: World, name: string, params: SignalParams, allowed: (ev: ScenarioEvent) => boolean = () => true, lineage?: Lineage): ScenarioEvent[] {
	const list = registryOf(w).listening.get(name);
	if (!list || list.length === 0) return [];
	const hit = list.filter((ev) => matches(ev.match, params, lineage) && allowed(ev)); // une condition fausse : il continue d'écouter
	for (const ev of hit) resolve(w, ev);
	return hit;
}

/** Passe tous les évènements dont l'id commence par `prefix` (ex. « tuto- ») : ils n'écoutent plus. Retourne leur nombre. */
export function skipEvents(w: World, prefix: string): number {
	let n = 0;
	for (const ev of w.def.events) {
		if (!ev.id.startsWith(prefix) || w.fired.includes(ev.id)) continue;
		resolve(w, ev);
		n++;
	}
	return n;
}
