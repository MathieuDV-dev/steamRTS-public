/*
 * SYSTÈME : PHASES D'UNE CARTE (la base principale)
 *
 * Une carte (la base) avance par PHASES : à chaque phase ses objectifs, ses évènements, ses récompenses et le scénario d'histoire
 * qu'elle lance. Le monde de la carte n'est JAMAIS recréé ni copié : bâtiments, unités, stock, groupes… restent tels quels.
 * Seule change sa définition (`world.def`), recalculée par resolveDef().
 *
 *  - la phase 1 est le scénario lui-même (scenarios/base.json) ;
 *  - les phases suivantes sont des fichiers src/data/json/phases/<scénario>/<n>[-nom].json (voir src/data/docs/PHASES.md) ;
 *  - on passe à la phase suivante quand le scénario d'histoire de la phase est terminé : celui de `advanceOn`, sinon son `next`.
 *    Un autre scénario (une expédition de ressources, une carte générée…) revient à la base SANS changer de phase ;
 *  - une phase peut AGRANDIR la carte (`map`, vers l'est et le sud : voir mapGrowth.ts), et ajouter, remplacer ou retirer des
 *    TERRAINS (`terrain`) et des TUILES déclencheuses (`tiles`), comme un scénario les déclare.
 *
 * Sauvegarde : seuls `world.phase` et `world.phaseStart` sont écrits (facultatifs : absents = phase 1). La définition de la phase
 * est recollée au chargement (save/serialize.ts), comme celle du scénario.
 */
import { applyPhaseRules } from "./expeditions";
import type { GameContext } from "../context";
import { cellLabel, parseCell } from "../grid";
import type { GameData, Id, PhaseDef, PhaseEntry, ScenarioDef, World } from "../types";
import type { TerrainZone } from "../terrain";
import type { TileTrigger } from "../tileData";
import { growMap } from "./mapGrowth";
import { invalidateRoutes } from "./routeCache";
import { resetRegistry } from "./signals";
import { t } from "../../i18n";

/** Le numéro de la phase en cours (1 = le scénario tel qu'il est écrit dans scenarios/<id>.json). */
export const phaseOf = (w: World): number => w.phase ?? 1;

/** Les phases 2, 3… jusqu'à `phase` (celles qui ont un fichier), dans l'ordre. */
function phasesUpTo(data: GameData, id: Id, phase: number): PhaseDef[] {
	const list: PhaseDef[] = [];
	for (let n = 2; n <= phase; n++) {
		const p = data.phases?.[id]?.[n];
		if (!p) break;
		list.push(p);
	}
	return list;
}

/** Une définition de scénario avec ses terrains et ses tuiles (ces deux champs ne sont pas dans le type ScenarioDef : voir terrain.ts et tileData.ts). */
type WithGround = ScenarioDef & { terrain?: TerrainZone[]; tiles?: TileTrigger[] };

/**
 * Ajoute les entrées d'une phase à une liste (terrains, tuiles) : un id déjà présent est REMPLACÉ à sa place,
 * un id nouveau est ajouté à la fin, et `remove: true` retire l'entrée.
 */
function mergeById<T extends { id: Id }>(list: T[], extra: PhaseEntry<T>[]): T[] {
	const out = [...list];
	for (const e of extra) {
		const i = out.findIndex((x) => x.id === e.id);
		if (e.remove) {
			if (i >= 0) out.splice(i, 1);
		} else if (i >= 0) out[i] = e;
		else out.push(e);
	}
	return out;
}

/**
 * La définition de la carte pour cette phase : le scénario, avec par-dessus ce que disent les phases. Phase 1 (ou aucun fichier) :
 * le scénario tel quel.
 *  - PROPRE à la phase en cours : objectifs, victoire, évènements, récompenses, scénario suivant (la dernière phase remplace tout) ;
 *  - CUMULÉ d'une phase à l'autre : les gisements ajoutés, la taille de la carte, la vapeur de ses nouvelles cases, les terrains
 *    et les tuiles (la phase 3 garde ce que la phase 2 a ajouté ; elle n'a pas à le répéter).
 */
export function resolveDef(data: GameData, id: Id, phase: number): ScenarioDef {
	const base = data.scenarios[id] as WithGround;
	const list = phase > 1 ? phasesUpTo(data, id, phase) : [];
	const last = list[list.length - 1];
	if (!last) return base;
	// On copie les PROPRIÉTÉS (pas leurs valeurs) : le nom du scénario est un accesseur qui suit la langue en cours,
	// un simple { ...base } le figerait dans la langue du moment.
	const def = Object.defineProperties({} as ScenarioDef, Object.getOwnPropertyDescriptors(base));
	return Object.assign(def, {
		objectives: last.objectives,
		victory: last.victory,
		events: last.events,
		rewards: last.rewards,
		next: last.next,
		advanceOn: last.advanceOn,
		resources: [...base.resources, ...list.flatMap((p) => p.addResources)],
		width: list.reduce((n, p) => p.map?.width ?? n, base.width),
		height: list.reduce((n, p) => p.map?.height ?? n, base.height),
		veils: [...(base.veils ?? []), ...list.flatMap((p) => p.map?.veils ?? [])],
		terrain: list.reduce((zones, p) => mergeById(zones, p.terrain), base.terrain ?? []),
		tiles: list.reduce((tiles, p) => mergeById(tiles, p.tiles), base.tiles ?? []),
	});
}

/** La phrase qui annonce une phase : « Phase 2 : Après la survie. » puis son texte d'introduction, s'il y en a un. */
function announce(n: number, p: PhaseDef): string {
	const title = p.name ? t("phases:titleNamed", { n, name: p.name }) : t("phases:title", { n });
	return [title, p.intro].filter(Boolean).join(" ");
}

/**
 * Démarre la phase `n` de la carte `w`. Retourne ce qu'il faut dire à la joueuse (vide s'il n'y a pas de phase `n` :
 * la carte reste alors telle qu'elle est).
 *  - nouveaux objectifs : ceux de la phase 1 sont oubliés (leurs ids « 1 », « 2 » pourraient se confondre avec ceux de la phase) ;
 *  - nouveaux évènements : le registre des déclencheurs est refait ; les ids déjà déclenchés restent mémorisés (world.fired) ;
 *  - l'horloge de la phase repart de zéro (voir engine/phaseTime.ts) ;
 *  - les gisements de `addResources` apparaissent sur la carte (cachés tant que leur case est inconnue) ;
 *  - si la phase agrandit la carte (`map`), les nouvelles cases sont inconnues, sous leur vapeur (voir mapGrowth.ts) ;
 *  - les terrains et les tuiles de la phase sont déjà dans `w.def` (resolveDef) : rien à mettre à jour dans le monde.
 */
export function startPhase(ctx: GameContext, w: World, n: number): string {
	const p = ctx.data.phases?.[w.id]?.[n];
	if (!p) return "";
	const before = { width: w.def.width, height: w.def.height };
	w.phase = n;
	w.phaseStart = w.time;
	w.def = resolveDef(ctx.data, w.id, n);
	w.objectiveDone = false;
	w.objectivesDone = [];
	w.objectiveProgress = {};
	resetRegistry(w);
	applyPhaseRules(w, p.expeditions);
	invalidateRoutes(w); // un terrain ajouté, remplacé ou retiré change les chemins possibles (systems/routeCache.ts)
	for (const r of p.addResources) {
		if (w.resources.some((x) => x.id === r.id)) continue;
		w.resources.push({ id: r.id, name: r.name, kind: r.kind, cell: parseCell(r.cell), amount: r.amount });
	}
	const grown = growMap(w, before, p.map?.reveal);
	return [announce(n, p), grown ? announceGrowth(w) : ""].filter(Boolean).join(" ");
}

/** « La carte s'agrandit : 5 sur 8, colonnes A à E, lignes 1 à 8. » */
const announceGrowth = (w: World): string =>
	t("phases:grow", { width: w.def.width, height: w.def.height, lastColumn: cellLabel({ x: w.def.width - 1, y: 0 })[0] });

/**
 * Un scénario vient de se terminer et on retourne sur `finished.returnTo`. Si c'est le scénario d'histoire de la phase en cours,
 * la carte passe à la phase suivante. Retourne ce qu'il faut dire (vide : pas de changement de phase).
 */
export function enterNextPhase(ctx: GameContext, finished: ScenarioDef): string {
	const w = ctx.state.worlds[finished.returnTo];
	if (!w || w.id === finished.id) return "";
	const storyScenario = w.def.advanceOn ?? w.def.next;
	if (finished.id !== storyScenario) return "";
	return startPhase(ctx, w, phaseOf(w) + 1);
}
