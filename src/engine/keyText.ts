/*
 * NOMS DES TOUCHES DANS LES TEXTES — « Appuyez sur {key:select-next} » devient « Appuyez sur Alt + flèche droite ».
 *
 * Le texte d'un évènement (tutoriel, indice…) ne doit JAMAIS écrire le nom d'une touche en dur : quand la touche est remappée,
 * tous les textes seraient faux. On écrit l'IDENTIFIANT de l'action, celui de input/keymap.ts (BINDINGS > action), et le nom lu
 * vient de keymap.json > bindings > <action> > shown, dans la langue en cours. F1, F2 et Échap : {key:F1}, {key:F2}, {key:Escape}.
 *
 * Pour REMAPPER une touche : changer ses `keys` dans keymap.ts ET son `shown` dans src/locales/<langue>/keymap.json
 * (c'est la même source que la liste de la touche H) : tous les textes qui disent {key:…} suivent.
 * Un identifiant inconnu est signalé par la console et remplacé par l'identifiant ; signals.test.ts vérifie tous les textes du jeu.
 */
import { BINDINGS } from "../input/keymap";
import { t } from "../i18n";

const PLACEHOLDER = /\{key:([\w-]+)\}/g;
/** Touches gérées hors de BINDINGS (keymap.json > global). */
const GLOBAL_IDS = ["F1", "F2", "Escape"];

/** Le nom lu d'une touche, ou null si l'identifiant n'existe pas. */
export function keyName(id: string): string | null {
	const binding = BINDINGS.find((b) => b.action === id);
	if (binding) return binding.shown;
	return GLOBAL_IDS.includes(id) ? t(`keymap:global.${id}.shown`) : null;
}

/** Les identifiants de touche cités dans un texte. */
export const keyIdsIn = (text: string): string[] => [...text.matchAll(PLACEHOLDER)].map((m) => m[1]);

/** Remplace chaque {key:…} par le nom de la touche. Un texte sans {key:…} est rendu tel quel. */
export function fillKeys(text: string): string {
	if (!text.includes("{key:")) return text;
	return text.replace(PLACEHOLDER, (_, id: string) => {
		const name = keyName(id);
		if (name === null) console.warn(`[SteamRTS] Texte : touche inconnue {key:${id}} (voir input/keymap.ts).`);
		return name ?? id;
	});
}
