# SteamRTS

Jeu de gestion / stratégie steampunk jouable **au clavier et à l'audio** (pensé pour NVDA), dans l'esprit de SoundRTS.
PWA : installable et jouable hors-ligne.

Stack : **TypeScript + Vite + React 19** · `vite-plugin-pwa` · `vitest`.

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # 80 tests : moteur, données, sauvegardes, son, interface clavier
npm run build      # typecheck + build PWA dans dist/
npm run preview    # tester la version buildée (le service worker ne tourne qu'ici)
```

## Où modifier quoi (documentation, textes)

| Je veux changer…                                                           | Fichier                                     |
| -------------------------------------------------------------------------- | ------------------------------------------- |
| **La documentation de la touche F1** (tous les textes, selon la situation) | **`src/data/json/help.json`**               |
| La phrase d'aide propre à un type d'unité                                  | `src/data/json/units.json` (champ `help`)   |
| Le texte de l'écran de départ                                              | `src/data/json/help.json` (`intro`)         |
| Les phrases dites par le jeu (récolte, construction, combat…)              | `engine/describe.ts` et le système concerné |

`help.json` : chaque ligne est un texte, ou `{ "when": "idle+canBuild+!atTown", "text": "..." }` pour qu'elle ne s'affiche que dans
cette situation. Les `{variables}` et conditions disponibles sont listées dans `engine/helpSchema.ts` ; une faute de frappe est
signalée au démarrage avec la liste de ce qui existe.

## Codes de triche (console du navigateur)

Ouvrir la console (F12) : `caddgold(x)` et `caddwood(x)` (100 par défaut ; nombre ou texte) · `cevent("id")` déclenche un évènement tout
de suite (défaut `"attaque-loups"`) · `cevent("help")` liste les ids · `cwin` (ou `win()`) déclenche la victoire du scénario en cours
et enchaîne. Impossible pendant un dialogue ouvert. `chelp` rappelle la liste. **Désactivation complète** : `"cheats": false` dans
`src/data/json/game.json` (à faire pour une version publique : sur Netlify, tout visiteur peut sinon tricher).
Le code est dans `engine/cheats.ts` (les fonctions) et `input/consoleCheats.ts` (la liaison avec `window`).

## Déployer (Netlify)

`netlify.toml` à la racine :

```toml
[build]
  command = "npm run build"
  publish = "dist"

[build.environment]
  NODE_VERSION = "22"   # Vite 8 demande Node >= 20.19 (le fichier .nvmrc le dit aussi)
```

**Mise à jour depuis un ancien zip** : supprimez le dossier `src/` AVANT de décompresser. Sinon d'anciens fichiers qui n'existent plus
(`src/config/`, `src/engine/units.ts`…) restent et font échouer `tsc` (`npm run build` vérifie les types de TOUT `src/`).
Pour lister les fichiers périmés : `unzip -Z1 steamrts.zip | sed 's#^steamrts/##' | sort > /tmp/new.txt; find src public -type f | sort > /tmp/old.txt; comm -13 /tmp/new.txt /tmp/old.txt`

## Commandes

| Touche                                             | Action                                                                                                                                                                                                                                                       |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **F1**                                             | Aide contextuelle (dépend de la sélection : rien, ouvrier, fantassin ; de l'endroit ; de l'activité)                                                                                                                                                         |
| **F2**                                             | Menu des actions de l'unité : **uniquement les actions possibles maintenant**. ↑ ↓ lisent, Entrée valide                                                                                                                                                     |
| Dans F2 : **R / A / C / S**                        | Lance directement : Récolter, Aller vers, Construire, Arrêter (F2 puis R). 1, 2… dans un sous-menu                                                                                                                                                           |
| **Échap**                                          | **Ferme la fenêtre ouverte si elle est fermable** (aide, journal, menu…), et seulement s'il n'y en a pas, ouvre le menu du jeu : reprendre, **sauvegarder**, **charger**. Un dialogue du moteur (évènement, combat) n'est pas fermable : il faut répondre    |
| **Alt + →** · **Alt + ←** · Retour arrière         | Unité suivante / précédente · désélectionner (au début, rien n'est sélectionné)                                                                                                                                                                              |
| **Alt + ↓** · **Alt + ↑**                          | Lieu suivant / précédent (campement, ressources, champ fertile) : lecture seule, rien ne bouge. G envoie l'unité sur un lieu                                                                                                                                 |
| Pavé numérique 1-9, rangée de chiffres, ou flèches | Déplacer d'une case (flèches : 4 directions ; diagonales par 7 9 1 3)                                                                                                                                                                                        |
| 5                                                  | Décrire la case de l'unité                                                                                                                                                                                                                                   |
| R · G · B · U · S                                  | Récolter · Aller vers · Construire · Outils (équiper) · Arrêter (sans passer par F2)                                                                                                                                                                         |
| I · O · L · E · T                                  | Ressources + population + jokers · objectif · carte · unités · temps                                                                                                                                                                                         |
| **V** · **X**                                      | Inventaire de l'unité sélectionnée (menu détaillé) · lecture rapide en une phrase : ce qu'elle porte et son équipement                                                                                                                                       |
| **H** · **P** · **Z**                              | Liste de toutes les touches · ordres en attente de la pause · annuler le dernier ordre de la pause                                                                                                                                                           |
| **F**                                              | Tableau des flux de ressources (entrants / sortants / prochaine arrivée)                                                                                                                                                                                     |
| **J**                                              | **Journal** : historique complet, zone focalisable et défilante, parcourable avec NVDA                                                                                                                                                                       |
| Espace                                             | Pause                                                                                                                                                                                                                                                        |
| **Pendant un combat** : J · E · A                  | **Journal du combat** (le plus récent d'abord, une ligne par action avec les dégâts et les PV restants) · **liste des ennemis** · **liste de vos troupes** (nom, PV, ligne, portée). Listes parcourables ligne par ligne avec NVDA ; Échap revient au combat |

Ctrl n'est pas utilisé (NVDA s'en sert pour couper la parole). Les lettres utilisent le caractère tapé : OK en AZERTY. Alt + flèche sert à changer d'unité et de lieu : le jeu bloque le « page précédente / suivante » de Firefox qui utilise les mêmes touches.

## Règles du jeu actuelles

- **Ouvrier** : récolte en **allers-retours** ressource ↔ campement et dépose en arrivant sur le campement.
  Il doit être **sur la case du campement** pour construire, et reste occupé jusqu'à la fin (S annule et rembourse).
- **Rythme de récolte** : chaque ressource a un temps par unité (`resources.json > gatherSeconds` : or 10 s, bois 6 s ; un
  gisement peut avoir le sien dans le scénario). Un ouvrier a une **vitesse de travail** (1 = temps normal, 2 = moitié moins)
  et une **capacité de portage** (1 = une unité par voyage). Durée d'un voyage = marche + (quantité × temps par unité ÷ vitesse) + retour.
- **Outils** (`tools.json`) : au campement, F2 puis E (ou U), un ouvrier achète un **sac** (capacité ×2) ou une **pioche**
  (vitesse ×2). Un outil par emplacement ; les effets se multiplient. Les durées du tableau des flux (F) en tiennent compte.
- **Combat sur deux lignes** : première ligne (contact) et arrière (distance), `game.json > combat.rows` donne les places par ligne.
  Un combattant **corps à corps** ne vise que la première ligne adverse (puis l'arrière si elle est tombée) ; un combattant
  **à distance** ou **volant** vise toutes les lignes. Le **fusillier** (arrière, à distance) est donc protégé par le fantassin
  et les ouvriers, tant qu'ils tiennent. Pour une seule unité à distance par groupe : `"back": 1`.
- **Bâtiments** : nombre limité par type selon le niveau du campement (`data/json/town.json` : 3 fermes, 1 caserne).
  Le jeu dit « ferme en construction : 2 sur 3 ».
- **Nourriture** = limite de population (comme Warcraft), pas un stock. Chaque ferme ajoute ce que donne la
  **fertilité de la carte** (`fertility` du scénario) : pomme de terre sur la base, foin dans le scénario 1.
- **Jokers** (non punitif mais avec du défi) : stock de viande, cadeau diplomatique, contrebandier endetté, donnés au départ.
  Attaque de loups : combattre, **utiliser le joker viande**, ou fuir (on perd un ouvrier).
- **Récompenses de scénario** propres à chacun (`rewards` du JSON). Survie : +10 or par minute une fois terminé.
- **Sauvegardes** : autosave01 → 02 → 03 toutes les 2 minutes de jeu, la 4e écrase la 1re ; sauvegardes nommées à tout moment ;
  chargement à tout moment (avec confirmation). Pas de sauvegarde pendant un dialogue.
- **Sons** : un son par action et par unité (`units.json > sounds`), en boucle pendant l'action, avec panoramique. Voir `public/sounds/README.md`.

## Architecture

Principe : **le moteur ne connaît pas React**. L'interface lit une vue (`GameView`) et envoie des ordres.

```
src/
  data/
    .json/               CONTENU DU JEU en JSON (aucun code pour ajouter une unité, un scénario…)
      game.json units.json enemies.json buildings.json tools.json town.json jokers.json events.json resources.json
      scenarios/*.json   un fichier par scénario (l'id = le nom du fichier)
      phases/ heroes/    données associées en JSON
    docs/                guides du contenu et des scénarios (README.md)
    loader.ts            valide toutes les références au démarrage (erreurs lisibles)
    index.ts             charge les fichiers JSON
  engine/                LOGIQUE, sans DOM ni React
    types.ts             tous les types (données / état sauvegardé / vue)
    game.ts              FAÇADE mince : état, tick(), abonnements, délégation
    context.ts           ce que les systèmes ont le droit d'utiliser (interface de Game)
    systems/             LES RÈGLES, un fichier par sujet
      units.ts movement.ts harvest.ts tools.ts construction.ts town.ts supply.ts
      jokers.ts incomes.ts rewards.ts objectives.ts events.ts battle.ts scenario.ts
    commands/orders.ts   ordres du joueur ; commands/info.ts lectures (I, O, L, E, T)
    combat.ts            combat au tour par tour, fonctions pures
    menus.ts help.ts flows.ts describe.ts view.ts state.ts grid.ts
  save/                  storage.ts (KeyValueStore) · SaveManager.ts (rotation, noms) · serialize.ts
  audio/                 AudioManager.ts (bips, fichiers, boucles) · soundscape.ts (quelles boucles jouer)
  a11y/announcer.ts      la seule voix de NVDA : région aria-live éphémère
  input/useKeyboard.ts   toutes les touches
  hooks/useGame.ts       lien React <-> moteur
  ui/                    Modal accessible, dialogues (aide, journal, flux, saisie), panneaux visuels
  App.tsx                câblage moteur <-> voix <-> sons <-> clavier <-> dialogues
```

### Pour un dev Angular / Ionic

| Ici                              | Équivalent Angular                                                   |
| -------------------------------- | -------------------------------------------------------------------- |
| `Game` (+ `subscribe`/`getView`) | un service racine qui expose un Observable                           |
| `useGame(game)`                  | le pipe `async`                                                      |
| `useGameLoop`                    | un `interval()` RxJS                                                 |
| `engine/systems/*`               | des services métier (un par sujet)                                   |
| `GameContext`                    | l'interface du service injecté                                       |
| `ui/*.tsx`                       | des composants « dumb » (ils reçoivent la vue, n'ont aucune logique) |
| `KeyValueStore`                  | un service de stockage (en Ionic : Capacitor Preferences / Storage)  |
| `useEffect`                      | `ngOnInit` / `ngOnChanges` / `ngOnDestroy` selon ses dépendances     |

### Où ajouter quoi

| Je veux…                                                                         | Je touche…                                                               |
| -------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| une unité, un ennemi, un bâtiment, un outil, un joker, un évènement, un scénario | un `.json` de `src/data` (rien d'autre)                                  |
| un son pour une unité                                                            | `units.json > sounds` + un fichier dans `public/sounds`                  |
| une nouvelle règle (ex. entraînement, commerce)                                  | un fichier dans `engine/systems/`, appelé depuis `Game.tick()`           |
| un nouveau type d'objectif / récompense / évènement / tâche                      | `types.ts` + le `switch` du système concerné (un seul endroit, commenté) |
| un nouvel ordre                                                                  | `commands/orders.ts` + une ligne de délégation dans `Game`               |
| une action dans F2                                                               | `engine/menus.ts > actionMenu` (avec sa condition « possible »)          |
| un texte lu par NVDA                                                             | `engine/describe.ts` (ou le système concerné)                            |
| une touche                                                                       | `input/useKeyboard.ts`                                                   |

## Accessibilité (NVDA)

- Le jeu est un conteneur `role="application"` : NVDA laisse passer les touches. Les **dialogues sont hors** de ce conteneur :
  NVDA y navigue normalement (tableau : Ctrl+Alt+flèches ; aide : H pour passer de titre en titre).
- **Une seule** région `aria-live`, éphémère (5 s). Les évènements de fond (dépôt, mine épuisée, sauvegarde auto…) ne sont que des
  **sons** ; `game.json > speak` permet de les faire lire aussi. Le journal est consultable à la demande (J).
- Le temps s'arrête pendant les dialogues et menus (`pauseWhileMenuOpen`).
- **Tab ne sort jamais de la page** (onglets, barre d'adresse) : `input/focusTrap.ts` garde le focus dans le jeu ou dans le dialogue ouvert. Ctrl+Tab, F6 et Ctrl+L restent libres, pour qu'on puisse quitter volontairement.
- Le navigateur bloque le son avant un geste : l'écran « Commencer » sert aussi à le débloquer.

## Pistes suivantes

Entraînement d'unités à la caserne (le test `canAddUnit` de `supply.ts` est prêt), niveaux de campement (`townLevel`), commerce
avec la métropole (jeton « cadeau diplomatique »), évènement bandits (joker « contrebandier »), écran d'options (`speak`, volumes),
sauvegarde dans IndexedDB si les sauvegardes grossissent.

## Environnements (local / preprod / prod)

Les **sons venant de fichiers audio** (`public/sounds` : pas, récolte, cris de combat) ne jouent qu'en préproduction et en production.
Sur votre machine (`npm run dev`) ils sont coupés ; les bips synthétisés restent actifs partout. La console du navigateur le rappelle.

| Commande                | Mode Vite   | Environnement | Sons de fichiers |
| ----------------------- | ----------- | ------------- | ---------------- |
| `npm run dev`           | development | local         | non              |
| `npm run dev:preprod`   | preprod     | preprod       | oui              |
| `npm run build:preprod` | preprod     | preprod       | oui              |
| `npm run build`         | production  | prod          | oui              |
| `npm test`              | test        | local         | non              |

- Les fichiers `.env.development`, `.env.preprod` et `.env.production` fixent `VITE_APP_ENV`. Pour tester les sons chez vous sans changer
  de commande : créez `.env.local` (non versionné) avec `VITE_APP_ENV=preprod`.
- Les environnements qui jouent les sons de fichiers sont dans `src/data/json/game.json > audio.sampleEnvironments` (défaut : preprod et prod).
- Le code est dans `src/environment.ts` (choix de l'environnement) et `audio/AudioManager.ts` (option `samples`).
- Netlify (`netlify.toml`) : la production garde `npm run build` ; pour la préproduction (déploiements de branche et de prévisualisation) :

```toml
[context.branch-deploy]
  command = "npm run build:preprod"
[context.deploy-preview]
  command = "npm run build:preprod"
```
