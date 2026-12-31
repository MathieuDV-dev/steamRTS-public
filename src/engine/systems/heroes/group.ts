/*
 * GROUPE D'UN HÉROS — qui est dans le même groupe que cette unité.
 *
 * Les groupes militaires (systems/groups.ts) rangent les unités par `unit.groupId` : les membres d'un groupe sont les unités qui
 * partagent ce groupId. Ce fichier n'a donc besoin que des unités de la carte, sans lire la liste des groupes.
 * Un héros doit être « groupable » (units.json / heroes/<id>.json : "groupable": true) pour entrer dans un groupe.
 */
import type { Unit } from "../../types";

/** Les unités du groupe de `u` (lui compris). Sans groupe : `u` seul. */
export function groupMates(units: Unit[], u: Unit): Unit[] {
	return u.groupId ? units.filter((x) => x.groupId === u.groupId) : [u];
}
