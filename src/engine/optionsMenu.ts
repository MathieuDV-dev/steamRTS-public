/*
 * OPTIONS — ce que le panneau Échap > Options… affiche et permet de changer. Aucune interface ici : de simples DONNÉES, comme les menus.
 *
 *   optionsEntry()  l'entrée « Options… » du menu du jeu (menus.ts > gameMenu). C'est un item « panneau » (PanelItem) : l'interface
 *                   (App.tsx) ouvre ui/OptionsDialog.tsx au lieu d'un sous-menu.
 *   optionRows()    une LIGNE par option, dans l'ordre : la langue (s'il y en a au moins deux), puis un volume par canal
 *                   (options/options.ts > VOLUME_CHANNELS).
 *
 * Une ligne se lit avec Tab ou les flèches haut / bas ; les flèches gauche / droite appellent `change(-1)` / `change(1)`.
 * `label` est le nom stable du bouton, `description` sa valeur actuelle. La ligne change la valeur, la mémorise (game.options)
 * et la DIT ; le panneau n'a donc aucune règle. `choices` ne sert qu'au regard (« 0 1 2 3 4 5 » avec le niveau actuel marqué).
 *
 * Pour ajouter une option : une ligne ici (et son texte dans src/locales/<langue>/options.json), rien dans l'interface.
 * Régler une option n'est pas un ordre de la partie : ni carnet de la pause, ni `unsavedChanges`.
 */
import type { Game } from "./game";
import type { MenuItem } from "./menus";
import { VOLUME_CHANNELS, VOLUME_MAX, type VolumeChannel } from "../options/options";
import { LANGUAGES, getLanguage, languageName, t } from "../i18n";

/** Une valeur possible, pour le regard. */
export interface OptionChoice {
	text: string;
	current: boolean;
}

export interface OptionRow {
	/** Identifiant stable (sert de clé d'affichage : le focus reste sur la ligne quand elle change). */
	id: string;
	/** Nom stable du bouton. */
	label: string;
	/** Valeur actuelle, décrite à l'entrée dans le bouton. */
	description: string;
	/** Les valeurs, pour le regard seulement (aria-hidden). */
	choices: OptionChoice[];
	/** Flèche gauche (-1) ou droite (1) : change la valeur, la mémorise et la dit. */
	change(delta: -1 | 1): void;
}

/** Une entrée de menu qui ouvre un panneau de l'interface plutôt qu'un sous-menu (voir App.tsx). */
export interface PanelItem extends MenuItem {
	panel: "options";
}
export const isPanelItem = (item: MenuItem): item is PanelItem => (item as Partial<PanelItem>).panel === "options";

/** L'entrée « Options… » du menu du jeu : une liste, pour s'étaler d'un coup avec `...` comme languageEntry. */
export const optionsEntry = (_game: Game): PanelItem[] => [{ label: t("options:entry"), shortcut: "o", panel: "options" }];

function languageRow(game: Game): OptionRow {
	const current = getLanguage();
	return {
		id: "language",
		label: t("options:language.label"),
		description: languageName(current),
		choices: LANGUAGES.map((lng) => ({ text: languageName(lng), current: lng === current })),
		change: (delta) => {
			const at = Math.max(0, LANGUAGES.indexOf(current));
			game.changeLanguage(LANGUAGES[(at + delta + LANGUAGES.length) % LANGUAGES.length]); // dit lui-même « Langue : English. »
		},
	};
}

function volumeRow(game: Game, channel: VolumeChannel): OptionRow {
	const level = game.options.volume(channel);
	const name = t(`options:channels.${channel}`);
	return {
		id: `volume-${channel}`,
		label: t("options:volume.label", { channel: name }),
		description: String(level),
		choices: Array.from({ length: VOLUME_MAX + 1 }, (_, l) => ({ text: String(l), current: l === level })),
		change: (delta) => {
			const kept = game.options.setVolume(channel, level + delta); // aux bornes (0 ou 5) rien ne change, mais on redit la valeur
			if (channel === "cues" && kept > 0) game.emit({ type: "cue", cue: "ok" }); // le seul canal qu'on peut écouter tout de suite : un bip au nouveau volume
			game.emit({ type: "speak", text: String(kept), log: false });
		},
	};
}

/** Les lignes du panneau. Recalculées à chaque affichage : elles reflètent toujours les options et la langue en cours. */
export function optionRows(game: Game): OptionRow[] {
	const rows: OptionRow[] = [];
	if (LANGUAGES.length > 1) rows.push(languageRow(game));
	for (const { id } of VOLUME_CHANNELS) rows.push(volumeRow(game, id));
	return rows;
}
