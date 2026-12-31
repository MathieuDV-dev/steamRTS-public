/*
 * SYSTÈME : UNITÉS — le chef d’orchestre d’une unité à chaque tick.
 *  1. si elle marche : avancer ;  2. à chaque case atteinte : découverte de la case (exploration.ts) ;
 *  3. à l’arrivée : déposer / enchaîner la tâche ;  4. tuiles déclencheuses (texte, évènement) ;
 *  5. si elle est immobile : faire progresser sa tâche (récolte, construction…).
 *
 * Pour ajouter un type de tâche (ex. patrouille) : créer systems/patrol.ts avec update() et
 * éventuellement arrive(), ajouter son type dans types.ts (Task), puis l’ajouter dans les `switch` ci-dessous.
 */
import { shouldAnnounce, subjectName } from "./groups";
import type { GameContext } from "../context";
import { describeCell } from "../describe";
import * as construction from "./construction";
import * as craft from "./craft";
import { enterCell } from "./exploration";
import { cellLabel } from "../grid";
import { signal } from "./signals";
import * as harvest from "./harvest";
import { advanceMovement } from "./movement";
import { enterTile } from "./tiles";
import { stepFn } from "./travel";
import type { Unit } from "../types";
import { t } from "../../i18n";

export function updateUnit(ctx: GameContext, u: Unit, dt: number): void {
	const fromX = u.cell.x;
	const fromY = u.cell.y;
	const moved = advanceMovement(u, dt, stepFn(ctx, u));
	if (moved !== "still") {
		const entered = u.cell.x !== fromX || u.cell.y !== fromY;
		// La découverte passe d’abord : les descriptions de la case (arrivée, tuiles) sont alors celles d’une case connue.
		if (entered) enterCell(ctx, u, moved === "arrived");
		if (moved === "arrived") onArrive(ctx, u);
		if (entered) enterTile(ctx, u, moved === "arrived");
		return;
	}
	const task = u.task;
	if (!task) return;
	switch (task.type) {
		case "harvest":
			return harvest.update(ctx, u, task, dt);
		case "build":
			return construction.update(ctx, u, task, dt);
		case "craft":
			return craft.update(ctx, u, task, dt);
	}
}

function onArrive(ctx: GameContext, u: Unit): void {
	signal(ctx, "arrive", () => ({ unit: u.kind, cell: cellLabel(u.cell), place: "" })); // évènements à signal et objectifs comptés (systems/signals.ts)
	const task = u.task;
	if (task?.type === "harvest") return harvest.arrive(ctx, u, task);
	if (task?.type === "build" && task.phase === "toSite") return construction.arrive(ctx, u, task);
	harvest.depositIfAtTown(ctx, u); // une unité qui revient au campement avec des ressources les dépose
	// Sans les textes de tuile : ils sont dits par la tuile elle-même (systems/tiles.ts).
	if (!task && shouldAnnounce(ctx, u, "arrive")) ctx.emit({ type: "note", text: t("world:arrive", { name: subjectName(ctx.world, u), cell: describeCell(ctx, u.cell, false, false) }), cue: "arrive" });
}

/** Arrête l’unité : annule sa tâche (une construction est remboursée) et termine son pas en cours. */
export function stopUnit(ctx: GameContext, u: Unit): void {
	if (u.task?.type === "build") construction.cancelBuild(ctx, u);
	u.task = null;
	if (u.path.length > 1) u.path = u.path.slice(0, 1);
}
