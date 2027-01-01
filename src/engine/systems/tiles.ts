/*
 * SYSTÈME : TUILES DÉCLENCHEUSES — texte et/ou évènement quand une unité arrive sur une case.
 * Les paramètres (trigger, unique, always, chance, who) sont expliqués dans tileData.ts.
 *
 * Mémoire :
 *  - unique : `world.fired` (ids "tile:<id>"), SAUVEGARDÉ — propre à chaque carte, deux scénarios peuvent donc
 *             réutiliser le même id de tuile sans conflit ;
 *  - sinon  : « déjà déclenché pendant cette session », NON sauvegardé (une partie chargée repart à zéro).
 *  - attaque perdue : `world.openAttacks` (voir events.ts), SAUVEGARDÉ. La tuile se redéclenche à chaque retour, sans
 *             tenir compte de unique / session / chance, jusqu’à la victoire.
 * Un groupe ne déclenche une tuile qu’UNE fois, pas une fois par membre.
 * Tout est expliqué dans la console (voir debug.ts) : tirage, raison d’un refus, déclenchement.
 */
import { setEventOrigin } from "./defense";
import type { GameContext } from "../context";
import { debugLog } from "../debug";
import { cellLabel, parseCell, sameCell } from "../grid";
import { tilesOf, type TileTrigger } from "../tileData";
import type { Unit } from "../types";
import { triggerEventById } from "./events";
import { holds } from "./conditions";
import { isKind } from "./kinds";
import { shouldAnnounce } from "./groups";

/** Mémoire de session : liée à l’objet `state` en cours, donc remise à zéro par un chargement ou une nouvelle partie. */
const session = new WeakMap<object, Set<string>>();
const seenThisSession = (ctx: GameContext): Set<string> => {
	let set = session.get(ctx.state);
	if (!set) session.set(ctx.state, (set = new Set()));
	return set;
};

const allowed = (ctx: GameContext, t: TileTrigger, u: Unit): boolean => !t.who || isKind(ctx.data, u.kind, t.who);

/**
 * Appelé quand une unité ENTRE sur une nouvelle case. `stopped` : c’est la dernière case de son chemin.
 * Au plus un évènement par entrée (un dialogue à la fois).
 */
export function enterTile(ctx: GameContext, u: Unit, stopped: boolean): void {
	const w = ctx.world;
	const here = tilesOf(w.def).filter((t) => sameCell(parseCell(t.cell), u.cell));
	debugLog(
		`${u.name} entre en ${cellLabel(u.cell)} (${stopped ? "arrêt" : "en passage"}) : ${here.length ? `tuiles ${here.map((t) => t.id).join(", ")}` : "aucune tuile"}.`,
	);

	for (const t of here) {
		const name = `tuile « ${t.id} »`;
		if ((t.trigger ?? "stop") === "stop" && !stopped) {
			debugLog(`${name} : ignorée, elle ne se déclenche qu’à l’arrêt (trigger "stop") et l’unité ne fait que passer.`);
			continue;
		}
		if (!allowed(ctx, t, u)) {
			debugLog(`${name} : ignorée, ${u.name} n’est pas du type voulu (who).`);
			continue;
		}

		if (!holds(ctx, t.if)) {
			debugLog(`${name} : ignorée, sa condition (if) est fausse.`);
			continue;
		}

		// Les membres d'un groupe entrent au même instant : un seul déclenche la tuile (avant le tirage : un seul dé par groupe).
		if (!shouldAnnounce(ctx, u, `tile:${t.id}`)) continue;

		const open = w.openAttacks?.[t.id] !== undefined; // attaque perdue : elle attend toujours là
		const savedKey = `tile:${t.id}`;
		const sessionKey = `${w.id}:${t.id}`;
		if (open) {
			debugLog(`${name} : attaque pas encore repoussée, elle reprend.`);
		} else if (t.unique) {
			if (w.fired.includes(savedKey)) {
				debugLog(`${name} : ignorée, déjà déclenchée une fois pour toute la partie (unique).`);
				continue;
			}
		} else if (!t.always && seenThisSession(ctx).has(sessionKey)) {
			debugLog(`${name} : ignorée, déjà déclenchée pendant cette session (ni "always" ni "unique").`);
			continue;
		}

		if (!open && t.chance !== undefined) {
			const roll = Math.floor(ctx.rng() * 100) + 1; // 1d100 : de 1 à 100
			const ok = roll <= t.chance;
			debugLog(`${name} : tirage 1d100 = ${roll}, chance ${t.chance} % → ${ok ? "réussi" : "raté (rien n’est mémorisé, on retentera)"}.`);
			if (!ok) continue;
		}

		if (t.unique && !w.fired.includes(savedKey)) w.fired.push(savedKey);
		else if (!t.unique && !t.always) seenThisSession(ctx).add(sessionKey);

		debugLog(`${name} : déclenchée${t.text ? " (texte)" : ""}${t.event ? ` (évènement « ${t.event} »)` : ""}.`);
		if (t.text) ctx.say(t.text);
		if (t.event) {
			setEventOrigin(ctx, u.cell); // une attaque liée à cette case : seuls les groupes d'ici peuvent défendre (systems/defense.ts)
			if (!triggerEventById(ctx, t.event, t.id)) console.warn(`[SteamRTS] ${name} : évènement inconnu « ${t.event} ».`);
			return;
		}
	}
}
