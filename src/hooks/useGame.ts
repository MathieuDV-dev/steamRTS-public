/*
 * HOOKS REACT qui relient l'interface au moteur.
 * (Analogie Angular : useGame ≈ le pipe `async` sur un Observable ; useGameLoop ≈ un `interval()` RxJS.)
 */
import { useEffect, useSyncExternalStore } from 'react';
import type { Game } from '../engine/game';
import type { GameView } from '../engine/types';

/** Lit la vue du moteur ; React re-rend le composant à chaque changement. */
export function useGame(game: Game): GameView {
  return useSyncExternalStore(game.subscribe, game.getView);
}

/** Fait avancer le moteur en temps réel (game.json > tickMs, timeScale). */
export function useGameLoop(game: Game): void {
  useEffect(() => {
    let last = performance.now();
    const { tickMs, timeScale } = game.data.game;
    const id = window.setInterval(() => {
      const now = performance.now();
      const dt = Math.min((now - last) / 1000, 0.5) * timeScale; // plafonné : un onglet en arrière-plan ne "saute" pas le jeu
      last = now;
      game.tick(dt);
    }, tickMs);
    return () => window.clearInterval(id);
  }, [game]);
}
