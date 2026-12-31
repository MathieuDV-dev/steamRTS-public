/*
 * ANNONCEUR — la SEULE voix du jeu pour NVDA : une région `aria-live` (voir ui/Announcer.tsx).
 * Chaque message n’y reste que quelques secondes : le DOM n’accumule jamais d’historique, donc NVDA n’a
 * rien à relire en boucle. L’historique complet est consultable à la demande (touche J, dialogue du journal).
 *
 * Pas de pause artificielle entre deux phrases : elle dépendrait de la vitesse de lecture de chacun et gênerait
 * les plages braille. On découpe plutôt les phrases avec des virgules et des points (voir combat.ts).
 */
let region: HTMLElement | null = null;

export function registerRegion(el: HTMLElement | null): void {
  region = el;
}

export function speak(text: string, ttlMs = 5000): void {
  if (!region || !text) return;
  const p = document.createElement("p");
  p.textContent = text;
  region.append(p);
  window.setTimeout(() => p.remove(), ttlMs);
}

let lastOnce = { text: "", at: 0 };

/** Comme speak(), mais ignore un doublon immédiat (en développement, React joue chaque effet deux fois au démarrage). */
export function speakOnce(text: string, ttlMs = 5000): void {
  const now = Date.now();
  if (text === lastOnce.text && now - lastOnce.at < 500) return;
  lastOnce = { text, at: now };
  speak(text, ttlMs);
}
