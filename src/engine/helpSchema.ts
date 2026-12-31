/*
 * VOCABULAIRE DE data/json/help.json : les {variables} et les conditions `when` que l'on peut y écrire.
 * Ce fichier est volontairement SANS import : le validateur (data/loader.ts) et le générateur (engine/help.ts)
 * s'en servent tous les deux. Pour ajouter une variable ou une condition : l'ajouter ici ET dans engine/help.ts.
 */

/** {unit} nom de l'unité · {unitLabel} son type · {unitHelp} sa phrase dans units.json · {cell} sa case ·
 *  {where} ", sur le campement" / ", sur : mine d'or" / vide · {capacity} {speed} ses statistiques de travail ·
 *  {tools} ses outils · {toolsToBuy} les outils achetables · {row} {reach} sa place et sa portée au combat. */
export const HELP_PLACEHOLDERS = ["unit", "unitLabel", "unitHelp", "cell", "where", "capacity", "speed", "tools", "toolsToBuy", "row", "reach", "il", "Il"] as const;

/** building : construit · harvesting : récolte · moving : se déplace (sans tâche) · idle : au repos ·
 *  canHarvest / canBuild : capacités du type d'unité · onResource : sur un gisement non épuisé · atTown : sur le campement ·
 *  hasTools : équipée · toolsToBuy : il reste des outils à acheter. Combinaison : "idle+canBuild+!atTown". */
export const HELP_CONDITIONS = ["building", "harvesting", "moving", "idle", "canHarvest", "canBuild", "onResource", "atTown", "hasTools", "toolsToBuy"] as const;
