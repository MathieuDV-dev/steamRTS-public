/*
 * CONTEXTE DE JEU — ce que les "systèmes" et "commandes" ont le droit d'utiliser.
 *
 * Analogie Angular : c'est l'interface du service injecté dans chaque système. La classe Game l'implémente.
 * Chaque système (units, construction, events…) reçoit `ctx` en premier paramètre, ce qui permet de
 * les tester sans interface graphique et de ne jamais importer Game directement (pas de cycle).
 */
import type { LazyParams } from "./systems/signals";
import type { GameData, GameEvent, GameState, Id, Prompt, World } from './types';

export interface GameContext {
  /** Contenu du jeu (JSON validés). */
  readonly data: GameData;
  /** État complet de la partie (c'est ce qu'on sauvegarde). */
  readonly state: GameState;
  /** Raccourci : la carte en cours. */
  readonly world: World;
  /** Aléatoire injectable (les tests le fixent pour être déterministes). */
  rng(): number;
  /** Envoie un évènement à l'interface (voix, son). */
  emit(e: GameEvent): void;
  /** Retour à une action du joueur : lu par NVDA + ajouté au journal. */
  say(text: string): void;
  /** Comme say() mais avec un son d'erreur. */
  fail(text: string): void;
  /** Ouvre un dialogue bloquant (le temps est arrêté tant qu'il est ouvert). Si un dialogue est déjà ouvert, celui-ci attend son tour. */
  ask(prompt: Prompt): void;
  /**
   * Écrit dans le journal sans le faire lire. FACULTATIF : les contextes de test minimaux (cast `as unknown as GameContext`)
   * ne l'ont pas, d'où l'appel `ctx.logOnly?.(…)`.
   */
  logOnly?(text: string): void;
  /**
   * Un fait de jeu vient d'avoir lieu : réveille les évènements qui l'attendent (systems/signals.ts). FACULTATIF pour la même
   * raison ; les systèmes passent par `signal(ctx, "nom", params)` qui gère l'absence.
   */
  signal?(name: string, params?: LazyParams): void;
  /**
   * Choisit la musique d'une couche : "scene" (évènement, dialogue) ou "battle" (combat en cours, prioritaire). `null` : la couche
   * s'efface et la musique d'en dessous reprend. FACULTATIF (contextes de test minimaux), appeler `ctx.setMusic?.(…)`.
   */
  setMusic?(layer: "scene" | "battle", playlist: Id | null): void;
}
