/*
 * HISTOIRE — le texte d'ambiance (roleplay) d'une unité ou d'un bâtiment : units.json / buildings.json > lore.
 *
 * Un paragraphe = une ligne du menu, lue avec les flèches haut et bas (comme la liste des objets).
 * Les paragraphes sont séparés par un retour à la ligne dans le texte de `lore`.
 * Sans texte, le menu le dit : on peut remplir les données plus tard sans toucher au code.
 * Les TEXTES lus sont dans src/locales/<langue>/loreMenu.json.
 */
import type { Menu, MenuItem } from "./menus";
import { t } from "../i18n";

/** L'histoire de `title`, un paragraphe par ligne. */
export function loreMenu(title: string, lore?: string): Menu {
	const paragraphs = (lore ?? "")
		.split(/\n+/)
		.map((p) => p.trim())
		.filter(Boolean);
	return {
		title: t("loreMenu:title", { title }),
		text: paragraphs.length ? t("loreMenu:text", { count: paragraphs.length }) : t("loreMenu:none"), // dit à la place du menu quand il est vide
		items: paragraphs.map((label) => ({ label })),
	};
}

/** L'entrée « Histoire… » (touche H) à poser dans une fiche. */
export const loreItem = (title: string, lore?: string): MenuItem => ({ label: t("loreMenu:item"), shortcut: "h", submenu: () => loreMenu(title, lore) });
