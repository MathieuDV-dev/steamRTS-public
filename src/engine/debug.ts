/*
 * JOURNAL DE DÉBOGAGE (console du navigateur, F12) — pour comprendre POURQUOI quelque chose s’est ou ne s’est pas passé :
 * tirages au hasard (« tirage 1d100 = 46, chance 40 % → raté »), tuiles ignorées et pourquoi, etc.
 * Activé automatiquement avec les codes de triche (game.json > cheats) ; `cdebug` dans la console l’active / le désactive.
 * Rien n’est écrit tant qu’il est désactivé (les tests restent silencieux).
 */
let enabled = false;

export const setDebug = (on: boolean): void => { enabled = on; };
export const isDebug = (): boolean => enabled;

export function debugLog(text: string): void {
  if (enabled) console.log(`[SteamRTS] ${text}`);
}
