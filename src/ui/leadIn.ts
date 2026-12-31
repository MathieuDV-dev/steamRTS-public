/*
 * ATTAQUE DE LECTURE — le temps d'une prise de focus, NVDA lit `lead` AVANT le texte de la ligne.
 *
 * Pourquoi : à l'ouverture d'un menu, NVDA doit dire en UNE fois « titre. explication. première ligne », sans région vocale
 * (dont l'ordre avec le focus n'est pas garanti) et sans « dialogue ». On glisse donc, juste avant de donner le focus, un
 * <span class="sr-only"> au début de la ligne : lu par NVDA, INVISIBLE à l'écran. Dès que le focus quitte la ligne, il disparaît
 * (les flèches relisent la ligne normalement). Appeler leadIn deux fois (React StrictMode rejoue les effets) ne le double pas.
 */

/** Une phrase se termine par un signe de ponctuation : on n'en ajoute un que s'il manque (pas de « .. »). */
export const sentence = (text: string): string => {
	const t = text.trim();
	return /[.!?…:]$/.test(t) ? t : `${t}.`;
};

export function leadIn(el: HTMLElement, lead: string): void {
	if (!lead.trim()) return;
	el.querySelector(':scope > [data-lead]')?.remove();
	const span = document.createElement('span');
	span.className = 'sr-only';
	span.dataset.lead = '';
	span.textContent = `${sentence(lead)} `;
	el.prepend(span);
	const restore = () => {
		span.remove();
		el.removeEventListener('blur', restore);
	};
	el.addEventListener('blur', restore);
}
