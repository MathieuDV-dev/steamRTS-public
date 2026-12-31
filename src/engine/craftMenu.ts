/* POSTES D'ARTISANAT dans la fiche d'un bâtiment (M > Charbonnière) : affecter ou retirer une unité. */
import type { Game } from "./game";
import type { MenuItem } from "./menus";
import { describeActivity } from "./describe";
import { assignCraft, canCraft, slotsOf, workersAt } from "./systems/craft";
import { stopUnit } from "./systems/units";
import type { Id, Unit } from "./types";
import { t } from "../i18n";

/** Sélectionne l'unité puis passe par le carnet de la pause : Z peut annuler. */
function order(game: Game, u: Unit, run: () => void): void {
	game.world.selectedGroup = null;
	game.world.selected = game.world.units.indexOf(u);
	game.runOrder(run);
}

export function craftEntries(game: Game, building: Id): MenuItem[] {
	const slots = slotsOf(game, building);
	if (!slots) return [];
	const workers = workersAt(game, building);
	const items: MenuItem[] = workers.map((u) => ({
		label: t("craft:remove", { name: u.name }),
		run: () =>
			order(game, u, () => {
				stopUnit(game, u);
				game.say(t("craft:removed", { name: u.name }));
			}),
	}));
	if (workers.length < slots) {
		for (const u of game.world.units) {
			if (workers.includes(u) || u.task?.type === "build" || !canCraft(game, u, building)) continue;
			items.push({ label: t("craft:assign", { name: u.name, activity: describeActivity(game, u), used: workers.length, slots }), run: () => order(game, u, () => assignCraft(game, u, building)) });
		}
	}
	return items;
}
