/*
 * MENU DE LA LANGUE — Échap > Langue… (touche L). De simples données, comme les autres menus (voir menus.ts).
 *
 * Une entrée par langue livrée (un dossier dans src/locales), nommée dans SA langue (locales/<langue>/meta.json > name) :
 * on peut donc retrouver la sienne même quand on ne lit pas la langue en cours. Le choix est fait par Game.changeLanguage().
 * L'entrée « Langue… » n'existe que s'il y a au moins deux langues : avec le français seul, le menu du jeu ne change pas.
 * Les TEXTES lus sont dans src/locales/<langue>/languageMenu.json.
 */
import type { Game } from "./game";
import type { Menu, MenuItem } from "./menus";
import { LANGUAGES, getLanguage, languageName, t } from "../i18n";

export function languageMenu(game: Game): Menu {
	const items: MenuItem[] = LANGUAGES.map((lng, i) => ({
		label: t(lng === getLanguage() ? "languageMenu:current" : "languageMenu:item", { name: languageName(lng) }),
		shortcut: i < 9 ? String(i + 1) : undefined,
		run: () => game.changeLanguage(lng),
	}));
	return { title: t("languageMenu:title"), text: t("languageMenu:text"), items };
}

/** L'entrée du menu du jeu (une liste : vide quand il n'y a qu'une langue, pour s'étaler d'un coup avec `...`). */
export const languageEntry = (game: Game): MenuItem[] =>
	LANGUAGES.length > 1 ? [{ label: t("languageMenu:entry"), shortcut: "l", submenu: () => languageMenu(game) }] : [];
