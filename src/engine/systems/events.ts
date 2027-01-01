/*
 * SYSTÈME : ÉVÈNEMENTS DE SCÉNARIO
 *
 * Le scénario dit QUAND (data/json/scenarios/*.json > events) ; la définition de l'évènement (texte, ennemi, joker…) est dans
 * data/json/events.json et réutilisable. Il y a trois façons de déclencher un évènement :
 *   - l'heure de la carte  { event: "attaque-loups", at: 30 }                       (checkEvents, à chaque tick)
 *   - un signal            { event: "tuto-bravo", on: "harvest.start", after: … }   (dispatchSignal, voir signals.ts)
 *   - une tuile / un cheat / un autre évènement (`next`) : triggerEventById
 *
 * Trois types d'évènement :
 *   attack  un combat (ou un joker, ou la fuite)
 *   dialog  un texte et des boutons ; `log: true` l'écrit aussi dans le journal (touche J)
 *   hint    une phrase dite et écrite dans le journal, SANS dialogue : le temps ne s'arrête pas
 * Dans tous les textes, {key:select-next} devient le nom de la touche dans la langue en cours (voir keyText.ts).
 *
 * Pour ajouter un type d'évènement (ex. bandits) : l'ajouter à `EventDef` (types.ts), puis un `case`
 * dans trigger() ci-dessous avec sa fonction.
 */
import type { GameContext } from "../context";
import { debugLog, isDebug } from "../debug";
import { fillKeys } from "../keyText";
import { startBattle } from "./battle";
import { removeUnit } from "./health";
import { isKind, lineageOf } from "./kinds";
import { jokerCount, spendJoker } from "./jokers";
import { applyReward } from "./rewards";
import { isListening, signal, takeDueTimer, takeSignalled, type LazyParams, type ScenarioEvent } from "./signals";
import { holds } from "./conditions";
import type { AttackEventDef, DialogEventDef, EventDef, HintEventDef, PromptOption, Id } from "../types";
import type { CombatOutcome, Fighter } from "../combat";
import { t } from "../../i18n";

/** Déclenche l'évènement à l'heure dont le moment est venu. Retourne true si un évènement vient de se déclencher. */
export function checkEvents(ctx: GameContext): boolean {
	const ev = takeDueTimer(ctx.world, (candidate) => holds(ctx, candidate.if));
	if (!ev) return false;
	if (isDebug()) debugLog(`temps ${ctx.world.time.toFixed(1)} s : l'évènement « ${ev.id} » (${ev.event}) se déclenche.`);
	play(ctx, ev);
	return true;
}

/**
 * Un fait de jeu vient d'avoir lieu : réveille les évènements qui l'attendent. Appelée par Game.signal (qui ignore les signaux
 * de la pause et prépare le report des dialogues quand un menu est ouvert). Sans auditeur : une seule lecture.
 */
export function dispatchSignal(ctx: GameContext, name: string, params: LazyParams = {}): void {
	if (!isListening(ctx.world, name)) return;
	const p = typeof params === "function" ? params() : params;
	for (const ev of takeSignalled(ctx.world, name, p, (candidate) => holds(ctx, candidate.if), (kind) => lineageOf(ctx.data, kind))) {
		if (isDebug()) debugLog(`signal « ${name} » ${JSON.stringify(p)} : l'évènement « ${ev.id} » (${ev.event}) se déclenche.`);
		play(ctx, ev);
	}
}

function play(ctx: GameContext, ev: ScenarioEvent): void {
	const def = ctx.data.events[ev.event];
	if (!def) return void console.warn(`[SteamRTS] évènement inconnu « ${ev.event} » (entrée « ${ev.id} »).`);
	trigger(ctx, def, ev.event);
}

function chain(ctx: GameContext, id: Id): void {
	if (!triggerEventById(ctx, id)) console.warn(`[SteamRTS] évènement enchaîné inconnu « ${id} ».`);
}

/** Liste des évènements définis dans data/json/events.json (un indice n'a pas forcément de titre : on donne son id). */
export const listEvents = (ctx: GameContext): { id: string; title: string }[] => Object.entries(ctx.data.events).map(([id, def]) => ({ id, title: def.title ?? id }));

/**
 * Déclenche tout de suite un évènement par son id (codes de triche, tuiles, `next`). Retourne false si l'id n'existe pas.
 * `site` : l'id de la tuile d'où vient l'évènement, pour qu'une attaque perdue y reste ouverte.
 */
export function triggerEventById(ctx: GameContext, id: string, site?: Id): boolean {
	const def = ctx.data.events[id];
	if (!def) return false;
	trigger(ctx, def, id, site);
	return true;
}

function trigger(ctx: GameContext, def: EventDef, id: Id, site?: Id): void {
	// Un dialogue ou un indice peut changer la musique de la carte (`music`) ; null ou "" la remet comme avant. Le combat a son propre réglage.
	if (def.type !== "attack" && "music" in def) ctx.setMusic?.("scene", def.music || null);
	switch (def.type) {
		case "attack":
			return attackEvent(ctx, def, site);
		case "dialog":
			return dialogEvent(ctx, def, id);
		case "hint":
			return hintEvent(ctx, def);
	}
}

/** Attaque : combattre, utiliser un joker, ou fuir (en perdant éventuellement une unité). */
function attackEvent(ctx: GameContext, def: AttackEventDef, site?: Id): void {
	ctx.emit({ type: "cue", cue: "alert" });
	const fight = () =>
		startBattle(
			ctx,
			def.enemy,
			def.count,
			(outcome, foes) => {
				if (site) rememberFoes(ctx, site, outcome, foes);
				const next = def.then?.[outcome]; // outcome : 'victory' | 'defeat' | 'fled'
				if (next) chain(ctx, next);
			},
			def.music,
			site ? ctx.world.openAttacks?.[site] : undefined, // lu au moment du combat : les blessures les plus récentes
		);
	if (def.direct) return fight();

	const options: PromptOption[] = [{ label: t("eventPrompts:fight"), run: fight }];

	// Le joker n'est proposé que s'il en reste (on ne propose que ce qui est possible).
	if (def.joker && jokerCount(ctx, def.joker) > 0) {
		const joker = ctx.data.jokers[def.joker];
		const left = jokerCount(ctx, def.joker) - 1;
		options.push({
			label: t("eventPrompts:useJoker", { label: joker.label, left }),
			run: () => {
				spendJoker(ctx, def.joker!);
				if (site) delete ctx.world.openAttacks?.[site];
				ctx.say(t("eventPrompts:jokerUsed", { label: joker.label, left: left > 0 ? t("eventPrompts:jokerLeft", { n: left }) : t("eventPrompts:jokerNone") }));
				if (def.then?.joker) chain(ctx, def.then.joker); // le joker « gagne » comme un combat : la suite de l'histoire peut s'enchaîner
			},
		});
	}

	const loss = def.flee?.loseUnit;
	options.push({
		label: loss ? t("eventPrompts:fleeLoss", { unit: ctx.data.units[loss].label }) : t("eventPrompts:flee"),
		run: () => {
			const lost = loss ? loseUnit(ctx, loss) : null;
			ctx.say(lost ? t("eventPrompts:fledLost", { name: lost }) : t("eventPrompts:fled"));
		},
	});

	const saved = site ? ctx.world.openAttacks?.[site] : undefined;
	const text = saved
		? t("recap:foesHold", { count: saved.filter((hp) => hp > 0).length })
		: fillKeys(def.text.replace("{count}", String(def.count)));
	ctx.ask({ title: fillKeys(def.title), text: t("eventPrompts:whatDo", { text }), options });
}

/**
 * Après un combat lié à une tuile : une défaite laisse l'attaque ouverte avec les points de vie des ennemis, une victoire la clôt.
 * Une fuite ne clôt pas une attaque déjà ouverte (les blessures infligées restent), et n'en ouvre pas.
 */
function rememberFoes(ctx: GameContext, site: Id, outcome: CombatOutcome, foes: Fighter[]): void {
	const w = ctx.world;
	if (outcome === "victory") delete w.openAttacks?.[site];
	else if (outcome === "defeat" || w.openAttacks?.[site]) (w.openAttacks ??= {})[site] = foes.map((f) => f.hp);
}

/**
 * Dialog : un texte et des boutons. Chaque choix : ses conséquences, sa phrase de résultat, l'évènement suivant, puis le signal
 * « event.done » (qui peut réveiller d'autres évènements). `log: true` : le texte reste consultable dans le journal.
 */
function dialogEvent(ctx: GameContext, def: DialogEventDef, id: Id): void {
	ctx.emit({ type: "cue", cue: "alert" });
	const title = fillKeys(def.title);
	const text = fillKeys(def.text);
	if (def.log) ctx.logOnly?.(`${title}. ${text}`); // dit par la région vocale à l'ouverture, donc seulement écrit ici
	const available = (def.options ?? []).filter((o) => holds(ctx, o.if));
	const options: PromptOption[] = available.length
		? available.map((o) => ({
				label: fillKeys(o.label),
				run: () => {
					for (const r of o.effects ?? []) applyReward(ctx, r, ctx.world.def); // 1. les conséquences
					if (o.result) ctx.say(fillKeys(o.result)); // 2. la phrase de résultat
					if (o.next) chain(ctx, o.next); // 3. l'évènement suivant
					signal(ctx, "event.done", { event: id, ...(o.id ? { option: o.id } : {}) }); // 4. ceux qui attendaient la fin de celui-ci
				},
			}))
		: [{
				label: t("common:continue"),
				run: () => signal(ctx, "event.done", { event: id }),
			}];
	ctx.ask({ title, text, options });
}

/** Hint : une phrase dite et écrite dans le journal. Pas de dialogue : le jeu continue. */
function hintEvent(ctx: GameContext, def: HintEventDef): void {
	ctx.say(fillKeys(def.text));
}

/** Retire de la partie la dernière unité de ce type. Retourne son nom (null s'il n'y en a plus). */
export function loseUnit(ctx: GameContext, kind: string): string | null {
	const w = ctx.world;
	const lost = w.units.filter((u) => isKind(ctx.data, u.kind, kind)).pop();
	if (!lost) return null;
	removeUnit(w, lost);
	return lost.name;
}
