/*
 * HORLOGE D'UNE PHASE — le temps écoulé depuis le début de la phase en cours d'une carte.
 *
 * `world.time` compte tout le temps passé sur la carte (il ne tourne que quand on y est). Une phase (voir systems/phases.ts)
 * démarre à un instant donné de cette horloge : `world.phaseStart`. Les « at: 60 » des évènements et les objectifs « survive »
 * d'une phase comptent depuis CE début, pas depuis la création de la carte.
 * Sans phase, phaseStart est absent (= 0) : le résultat est world.time, rien ne change.
 */
import type { World } from "./types";

export const phaseTime = (w: Pick<World, "time" | "phaseStart">): number => w.time - (w.phaseStart ?? 0);
