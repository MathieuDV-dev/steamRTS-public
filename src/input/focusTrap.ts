/*
 * PIÈGE À TAB — Tab et Maj+Tab ne sortent jamais de la page (onglets, barre d'adresse, barre de favoris du navigateur).
 *
 * Sans ça, comme #game est le seul élément qui prend le focus, un Tab envoyait le focus au navigateur : NVDA se mettait
 * à lire les onglets et le jeu ne recevait plus les touches.
 *   - Aucun dialogue ouvert : le focus reste sur le jeu (#game).
 *   - Un dialogue ouvert : Tab passe au bouton, au champ ou au choix de menu suivant, Maj+Tab au précédent,
 *     et on boucle (après le dernier, retour au premier).
 * On n'empêche PAS de quitter volontairement : Ctrl+Tab, Ctrl+L, F6 et Alt+D ne passent pas par ici.
 * Appelé par input/useKeyboard.ts.
 */
const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex="0"], [data-item]';

/** Déplace le focus à l'intérieur de la page (`back` : Maj+Tab). */
export function keepFocusInside(back: boolean, doc: Document = document): void {
	const dialogs = doc.querySelectorAll<HTMLElement>(".dialog");
	const dialog = dialogs[dialogs.length - 1]; // le dernier ouvert
	if (!dialog) {
		doc.getElementById("game")?.focus();
		return;
	}
	const items = [...dialog.querySelectorAll<HTMLElement>(FOCUSABLE)];
	if (!items.length) return;
	const i = items.indexOf(doc.activeElement as HTMLElement);
	const next = i < 0 ? (back ? items.length - 1 : 0) : (i + (back ? -1 : 1) + items.length) % items.length;
	items[next].focus();
}
