/*
 * CODES DE TRICHE — pour tester sans attendre. Aucune règle ici : ce sont des raccourcis qui appellent le moteur.
 * La liaison avec la console du navigateur est dans input/consoleCheats.ts (noms préfixés par « c » :
 * caddgold, caddwood, cevent, cwin, cgear, creveal, cdissipe, chelp) ; le drapeau d'activation est
 * game.json > cheats (mettre false pour désactiver complètement, par exemple pour une version publique).
 *
 * Chaque cheat retourne la phrase de résultat (la console l'affiche) ; elle est aussi écrite dans le journal.
 * Pour en ajouter un : une fonction ici + une ligne dans input/consoleCheats.ts.
 */
import type { Game } from "./game";
import { discoverAll, dissipate as dissipateVeils } from "./systems/discovery";
import { giveStartKit } from "./systems/inventory";
import { listEvents, triggerEventById } from "./systems/events";
import { forceWin } from "./systems/scenario";
import { giveHeroCheat, giveXpCheat } from "./systems/heroes/cheats";
import { STORY, addScore, setChoice } from "./systems/story";

export const DEFAULT_EVENT = "attaque-loups";

export interface Cheats {
	addgold(x?: number | string): string;
	addwood(x?: number | string): string;
	addstone(x?: number | string): string;
	event(id?: string): string;
	win(): string;
	/** Donne à chaque unité son équipement de départ (utile avec une vieille sauvegarde). */
	gear(): string;
	/** Découvre toute la carte en cours. */
	reveal(): string;
	/** Dissipe la vapeur de ces cases : "F1:F8", ou plusieurs séparées par des virgules : "F1:F8, E8". */
	dissipate(cells?: string): string;
	/** Donne n niveaux (1 par défaut) aux héros sélectionnés (le héros choisi, ou ceux du groupe choisi). */
	xp(levels?: number): string;
	/** Ajoute un héros (par défaut le premier) sur le campement de la carte en cours. */
	hero(id?: string): string;
	/** Fait un choix d'histoire (passe outre le verrou) : cchoice("garreth", "robot"). */
	choice(id?: string, option?: string): string;
	/** Ajoute à une jauge d'histoire : cscore("demon", 3). */
	score(id?: string, amount?: number | string): string;

	help(): string;
}

export function createCheats(game: Game): Cheats {
	const ok = (text: string) => (game.say(`Triche : ${text}`), text);
	const ko = (text: string) => (game.fail(`Triche impossible : ${text}`), text);
	const dialogOpen = () => (game.promptOpen ? "un dialogue est ouvert, répondez-y d’abord." : null);
	const storyList = () =>
		`Choix : ${Object.entries(STORY.choices)
			.map(([id, c]) => `${id} (${Object.keys(c.options).join(" / ")})`)
			.join(", ")}. Jauges : ${Object.keys(STORY.scores).join(", ")}.`;

	/** Ajoute (ou retire, si négatif) une ressource. Accepte un nombre ou un texte numérique ("50"). */
	const add = (kind: string, x: number | string): string => {
		const n = Math.trunc(Number(x));
		if (!Number.isFinite(n)) return ko(`quantité invalide « ${x} ».`);
		const total = Math.max(0, (game.state.stock[kind] ?? 0) + n);
		game.state.stock[kind] = total;
		return ok(`${n >= 0 ? "+" : ""}${n} ${game.data.resources[kind].label}. Total : ${total}.`);
	};

	const eventList = () => {
		const list = listEvents(game)
			.map((e) => `${e.id} (${e.title})`)
			.join(", ");
		return `Évènements disponibles : ${list}.`;
	};

	return {
		addgold: (x = 100) => add("gold", x),
		addwood: (x = 100) => add("wood", x),
		addstone: (x = 100) => add("stone", x),
		event(id = DEFAULT_EVENT) {
			if (id === "help") {
				const text = eventList();
				game.logOnly(`Triche : ${text}`);
				return text;
			}
			const blocked = dialogOpen();
			if (blocked) return ko(blocked);
			if (!triggerEventById(game, id)) return ko(`évènement inconnu « ${id} ». ${eventList()}`);
			return ok(`évènement « ${id} » déclenché.`);
		},

		win() {
			const blocked = dialogOpen();
			if (blocked) return ko(blocked);
			return forceWin(game) ? ok("victoire du scénario en cours.") : ko("l’objectif de ce scénario est déjà accompli.");
		},

		gear() {
			giveStartKit(game.data, game.world.units);
			return ok("équipement de départ remis à toutes les unités de la carte.");
		},

		reveal() {
			discoverAll(game.world);
			return ok("toute la carte est découverte.");
		},

		dissipate(cells) {
			if (!cells) return ko('indiquez des cases, par exemple cdissipe("F1:F8").');
			const n = dissipateVeils(
				game,
				cells
					.split(",")
					.map((s) => s.trim())
					.filter(Boolean),
			);
			return n > 0 ? ok(`vapeur dissipée sur ${n} case${n > 1 ? "s" : ""}.`) : ko("aucune vapeur sur ces cases.");
		},

		xp: (levels = 1) => giveXpCheat(game, ok, ko, levels),
		hero: (id) => giveHeroCheat(game, ok, ko, id),

		choice(id, option) {
			if (!id || !option) return ko(`indiquez un choix et une option, par exemple cchoice("garreth", "robot"). ${storyList()}`);
			return setChoice(game, id, option, true) ? ok(`choix « ${id} » : « ${option} ».`) : ko(`choix ou option inconnu. ${storyList()}`);
		},
		score(id, amount = 1) {
			const n = Math.trunc(Number(amount));
			if (!id || !Object.prototype.hasOwnProperty.call(STORY.scores, id) || !Number.isFinite(n))
				return ko(`indiquez une jauge et un nombre, par exemple cscore("demon", 3). ${storyList()}`);
			return ok(`jauge « ${id} » : ${addScore(game, id, n)}.`);
		},

		help: () =>
			'caddgold(x) · caddwood(x) (défaut 100) · cevent("id") (défaut "attaque-loups"), cevent("help") liste les ids · cwin (victoire du scénario en cours) · cgear (équipement de départ pour toutes les unités) · creveal (découvre toute la carte) · cdissipe("F1:F8") (dissipe la vapeur de ces cases) · cxp(n) (n niveaux aux héros sélectionnés, 1 par défaut) · cheros("garreth") (ajoute un héros au campement)',
	};
}
