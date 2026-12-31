/*
 * CHEATS DANS LA CONSOLE DU NAVIGATEUR (F12 > Console) : caddgold(), caddwood(), cevent(), cwin, cgear, creveal, cdissipe(), cdebug, chelp.
 * Tous les noms commencent par « c » pour ne JAMAIS entrer en conflit avec les fonctions natives du navigateur
 * (l'ancien `event` masquait window.event).
 * Les fonctions sont posées sur `window` ; elles ne servent que si game.json > cheats est vrai (voir App.tsx).
 * Les définitions des cheats eux-mêmes sont dans engine/cheats.ts.
 */
import { createCheats } from "../engine/cheats";
import { isDebug, setDebug } from "../engine/debug";
import type { Game } from "../engine/game";

/** Installe les cheats sur window. Retourne la fonction qui les retire. */
export function installConsoleCheats(game: Game): () => void {
	const c = createCheats(game);
	const target = window as unknown as Record<string, unknown>;
	const names: string[] = [];

	const define = (name: string, descriptor: PropertyDescriptor) => {
		try {
			Object.defineProperty(target, name, { configurable: true, ...descriptor });
			names.push(name);
		} catch {
			console.warn(`[SteamRTS] Impossible de définir « ${name} » sur window.`);
		}
	};
	/** Une propriété qui AGIT quand on la lit : taper `cwin` suffit, sans parenthèses (cwin() marche aussi). */
	const action = (run: () => string) => ({
		get() {
			const text = run();
			return Object.assign(() => text, { toString: () => text });
		},
	});

	define("caddgold", { value: (x?: number | string) => c.addgold(x) });
	define("caddwood", { value: (x?: number | string) => c.addwood(x) });
	define("caddstone", { value: (x?: number | string) => c.addstone(x) });
	define("cevent", { value: (id?: string) => c.event(id) });
	define("cdissipe", { value: (cells?: string) => c.dissipate(cells) });
	define("cwin", action(c.win));
	define("cgear", action(c.gear));
	define("cxp", { value: (levels?: number) => c.xp(levels) });
	define("cheros", { value: (id?: string) => c.hero(id) });
	define("cchoice", { value: (id?: string, option?: string) => c.choice(id, option) });
	define("cscore", { value: (id?: string, amount?: number | string) => c.score(id, amount) });
	define("creveal", action(c.reveal));
	define("chelp", action(c.help));
	// Journal de débogage (tirages au hasard, tuiles ignorées…) : actif par défaut avec les cheats ; `cdebug` l’active / le coupe.
	setDebug(true);
	define(
		"cdebug",
		action(() => {
			setDebug(!isDebug());
			return `Journal de débogage ${isDebug() ? "activé" : "désactivé"}.`;
		}),
	);

	console.info(
		'[SteamRTS] Codes de triche actifs : caddgold(x), caddwood(x), cevent("id"), cevent("help"), cwin, cgear, creveal, cdissipe("F1:F8"), cdebug. Tapez `chelp` pour le rappel.',
	);
	return () => {
		setDebug(false);
		names.forEach((n) => delete target[n]);
	};
}
