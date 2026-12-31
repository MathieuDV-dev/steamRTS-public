/*
 * SYSTÈME : PAUSE ACTIVE — le carnet des ordres donnés pendant la pause.
 *
 * Principe : en pause, le temps est arrêté (tick() ne tourne pas) mais on peut quand même donner des ordres.
 * Ils s'inscrivent tout de suite sur l'unité (chemin, tâche), qui ne bouge qu'à la reprise. Ce fichier ne
 * change donc AUCUNE règle de jeu : il tient seulement le carnet, pour pouvoir
 *   - confirmer chaque ordre à voix haute (« Noté. 3 ordres en attente. »),
 *   - les relire (touche P, voir engine/planMenu.ts),
 *   - annuler le dernier (touche Z).
 *
 * Comment l'annulation marche : avant chaque ordre, on photographie les unités concernées et le stock ; annuler = remettre
 * la photo. On n'annule donc que le DERNIER ordre (une pile) : une photo plus ancienne écraserait les ordres
 * suivants, et le stock (construction, équipement) dépend de tous les ordres précédents.
 *
 * Les unités concernées : l'unité sélectionnée, ou TOUS les membres du groupe sélectionné (ordres de groupe). L'appartenance
 * à un groupe (`groupId`) n'est jamais restaurée : un transfert fait entre deux ordres ne doit pas être défait par Z.
 *
 * Le carnet n'est PAS sauvegardé (les ordres eux le sont, ils sont dans l'unité). Charger une partie le vide.
 *
 * Analogie Angular : un petit service d'historique « undo », comme un CommandHistory.
 *
 * Pour qu'un nouvel ordre soit annulable : il passe par Game.order() (game.ts) et ne modifie que l'unité (ou le groupe)
 * sélectionnée et le stock. S'il touche autre chose, il faut élargir la photo (PlannedOrder ci-dessous) ;
 * le test src/engine/__tests__/planning.test.ts le détecte (état identique après annulation).
 */
import type { GameEvent, GameState, Id, Unit, World } from "../types";
import { findGroup, groupName, membersOf } from "./groups";
import { t } from "../../i18n";

/** Ce dont le carnet a besoin : Game le fournit tel quel (rien à écrire pour le brancher). */
export interface PlanHost {
	readonly paused: boolean;
	readonly state: GameState;
	readonly world: World;
	say(text: string): void;
	fail(text: string): void;
	onEvent(fn: (e: GameEvent) => void): () => void;
}

type Stock = GameState["stock"];

/** Un ordre noté : ce que la joueuse a entendu, et la photo des unités et du stock AVANT l'ordre. */
interface PlannedOrder {
	label: string;
	units: Unit[];
	stock: Stock;
	/** Ids des unités de la carte avant l'ordre : annuler retire celles que l'ordre a créées (recrutement). */
	unitIds: string[];
	/** La file de recrutement avant l'ordre : annuler la remet telle quelle. */
	recruits: NonNullable<World["recruits"]>;
}

/** Le carnet d'une pause. Il est lié à la partie affichée : si elle change (chargement), il est abandonné. */
interface Plan {
	state: GameState;
	worldId: Id;
	orders: PlannedOrder[];
}

const sentence = (text: string): string => (/[.!?…]$/.test(text.trim()) ? text.trim() : `${text.trim()}.`);
const signature = (units: Unit[], stock: Stock, unitIds: string[]): string => JSON.stringify([units, stock, unitIds]);

/** Qui reçoit les ordres : les membres du groupe sélectionné, sinon l'unité sélectionnée (liste vide : personne). */
function targetsOf(world: World): { units: Unit[]; name: string } {
	const group = findGroup(world, world.selectedGroup);
	if (group) return { units: membersOf(world, group), name: groupName(group) };
	const unit = world.selected === null ? undefined : world.units[world.selected];
	return unit ? { units: [unit], name: unit.name } : { units: [], name: "" };
}

/** Remet `target` exactement dans l'état de `source`, en gardant le même objet (d'autres le référencent peut-être). */
function overwrite<T extends object>(target: T, source: T): void {
	const record = target as unknown as Record<string, unknown>;
	for (const key of Object.keys(record)) if (!(key in source)) delete record[key];
	Object.assign(target, structuredClone(source));
}

/** Restaure une unité depuis sa photo, SAUF son groupe. */
function restore(unit: Unit, snapshot: Unit): void {
	const groupId = unit.groupId;
	overwrite(unit, snapshot);
	if (groupId === undefined) delete unit.groupId;
	else unit.groupId = groupId;
}

export class Planner {
	private readonly host: PlanHost;
	private current: Plan | null = null;

	constructor(host: PlanHost) {
		this.host = host;
	}

	/** Les ordres de la pause en cours (la liste est vide si le carnet ne correspond plus à la partie). */
	private session(): PlannedOrder[] {
		const { state } = this.host;
		const p = this.current;
		if (p && p.state === state && p.worldId === state.currentId) return p.orders;
		const fresh: Plan = { state, worldId: state.currentId, orders: [] };
		this.current = fresh;
		return fresh.orders;
	}

	/** Une pause commence : carnet vide. */
	begin(): void {
		this.current = null;
	}

	/** La reprise : vide le carnet et renvoie la phrase à dire. */
	end(): string {
		const n = this.session().length;
		this.current = null;
		return n === 0 ? t("planning:resumedNone") : t("planning:resumed", { count: n });
	}

	/** Les ordres en attente, du plus ancien au plus récent (vide hors pause). */
	labels(): string[] {
		return this.host.paused ? this.session().map((o) => o.label) : [];
	}

	/**
	 * Exécute un ordre du joueur. Hors pause : tel quel. En pause : s'il a changé quelque chose (il n'a pas été
	 * refusé), on le note avec sa phrase de confirmation habituelle, puis on dit combien d'ordres attendent.
	 */
	run(order: () => void): void {
		const { state, world } = this.host;
		const { units, name } = targetsOf(world);
		if (!this.host.paused || units.length === 0) {
			this.current = null;
			return order();
		}

		const before = { units: structuredClone(units), stock: structuredClone(state.stock), unitIds: world.units.map((x) => x.id), recruits: structuredClone(world.recruits ?? []) };
		const signatureBefore = signature(units, state.stock, before.unitIds);
		const heard: string[] = [];
		const stopListening = this.host.onEvent((e) => {
			if (e.type === "speak" || e.type === "note") heard.push(e.text);
		});
		try {
			order();
		} finally {
			stopListening();
		}
		if (
			signature(
				units,
				state.stock,
				world.units.map((x) => x.id),
			) === signatureBefore
		)
			return; // refusé ou sans effet : ce n'est pas un ordre

		const orders = this.session();
		orders.push({ label: heard[0] ?? t("planning:newOrder", { name }), ...before });
		this.host.say(t("planning:noted", { pending: t("planning:pending", { count: orders.length }) }));
	}

	/** Annule le dernier ordre de la pause (touche Z). */
	undo(): void {
		if (!this.host.paused) {
			return this.host.fail(t("planning:undoNotPaused"));
		}
		const orders = this.session();
		const last = orders.pop();
		if (!last) return this.host.fail(t("planning:noneToUndo"));

		for (const snapshot of last.units) {
			const unit = this.host.world.units.find((u) => u.id === snapshot.id);
			if (unit) restore(unit, snapshot);
		}
		overwrite(this.host.state.stock, last.stock);
		this.host.world.recruits = last.recruits;
		const roster = this.host.world.units;
		for (let i = roster.length - 1; i >= 0; i--) if (!last.unitIds.includes(roster[i].id)) roster.splice(i, 1); // recrues de l'ordre annulé
		const left = orders.length ? t("planning:pending", { count: orders.length }) : t("planning:noneLeft");
		this.host.say(t("planning:undone", { label: sentence(last.label), left }));
	}
}
