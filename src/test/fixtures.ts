/*
 * DONNÉES DE TEST — un jeu FIXE pour les tests du moteur.
 *
 * Pourquoi : les tests de mécanique ne doivent pas dépendre de l'équilibrage ou du scénario d'introduction. Le départ, la carte,
 * ses terrains, ses gisements, ses objectifs et ses évènements sont donc fixés à part. Les définitions (unités, bâtiments, textes,
 * etc.) viennent toujours des vraies données.
 *
 * `classicData()` rend une COPIE (modifier le résultat ne touche jamais GAME_DATA) :
 *   - base : carte 6 x 8, 2 ouvriers, 1 fantassin, 1 fusillier (ni héros, ni perce-brume), chacun comptant pour 1 de population ;
 *   - aucune ressource de départ (le stock est à 0) ;
 *   - un groupe de combat : 3 places devant, 1 derrière (4 unités) ;
 *   - les loups attaquent à 30 s dans la base (dans le vrai jeu, ce minuteur est coupé : l'embuscade est sur une case).
 * Les textes sont ceux de la langue en cours au moment de l'appel : l'appeler DANS le test (le setup remet le français avant chacun).
 */
import { GAME_DATA } from "../data";
import type { GameData } from "../engine/types";
import { classicOf } from "./classic";

export const classicData = (): GameData => classicOf(GAME_DATA);
