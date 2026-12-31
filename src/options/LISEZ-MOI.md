# Les options du joueur

Langue et volumes. **Ce ne sont pas des données de partie** : elles sont rangées à part des sauvegardes, sous UNE clé
(`steamrts:options`, JSON), valables pour toutes les parties. Charger une partie ne les change pas, et en perdre une
ne coûte aucune progression.

| Quoi | Où |
| --- | --- |
| les valeurs, leur réparation, leur lecture/écriture | `options/options.ts` (`Options`, `OptionsStore`, `sanitizeOptions`) |
| les lignes du panneau `Échap > Options…` (données) | `engine/optionsMenu.ts` (`optionRows`, `optionsEntry`) ; textes dans `locales/<langue>/options.json` |
| le panneau (flèches haut/bas : choisir, gauche/droite : modifier) | `ui/OptionsDialog.tsx`, ouvert par `App.tsx` |
| la langue au démarrage | `i18n/startup.ts` (lit `options.language`) |
| l'accès depuis le jeu | `game.options` (un `OptionsStore`) |

## Utilisation

`Échap > Options…` ouvre le panneau. **Haut / bas** : passer d'une option à l'autre (Début / Fin : première / dernière).
**Gauche / droite** : changer la valeur de l'option choisie ; elle est appliquée, mémorisée et dite tout de suite :

```
Langue : Français                  → gauche / droite : Français, English (on boucle)
Volume des pas : 3 sur 5   0 1 2 [3] 4 5   → gauche / droite : 0 (désactivé) à 5
Volume du travail : 5 sur 5 …
```

Échap (ou « Fermer ») revient au menu du jeu.

## Volumes : un niveau de 0 à 5 par canal

`0` = désactivé, `5` = plein volume. Le niveau devient un gain (`volumeGain`, table `VOLUME_GAINS`) que l'audio multiplie
aux réglages de base de `game.json > audio`. Les canaux (`VOLUME_CHANNELS`) : `movement` (pas), `work` (récolte,
construction), `effects` (sélection, cris d'attaque), `cues` (bips), `ambience` (rivières, vent… : prévu), `music` (prévu).

* **Ajouter un canal** : une ligne dans `VOLUME_CHANNELS`, son nom dans `options.json` (`channels > <id>`, en français ET dans
  chaque langue livrée), et l'audio qui joue ses sons le nomme.
* **Ajouter une autre sorte d'option** (case à cocher, choix dans une liste) : un champ dans `Options`, sa valeur par défaut
  (`defaultOptions`), sa réparation (`sanitizeOptions`), un setter dans `OptionsStore`, une ligne dans `optionRows` (`optionsMenu.ts`) avec son texte dans `options.json` : le panneau ne change pas.
* Un fichier d'options abîmé ou ancien n'est jamais refusé : il est réparé (champs manquants aux défauts, niveaux ramenés dans
  0..5, canaux inconnus oubliés). Si la forme change un jour : incrémenter `OPTIONS_VERSION` et convertir dans `loadOptions`.

## Qui joue sur quel canal (audio/)

| Canal | Quels sons | D'où vient le canal |
| --- | --- | --- |
| `movement` | les pas (boucle `units.json > sounds.walk`) | `audio/soundscape.ts > CHANNEL_OF_ACTIVITY` |
| `work` | récolte et construction (boucles `gather` / `build`) | idem |
| `effects` | sons ponctuels : sélection d'une unité, cris d'attaque (évènements `sample`) | canal par défaut de `AudioManager.play` |
| `cues` | les bips synthétisés (arrivée, dépôt, alerte…) | `AudioManager.cue` |
| `ambience`, `music` | rien pour l'instant | à nommer dans le `LoopSpec` / l'appel de `play` de la future source |

Volume final d'un son = réglage de base de `game.json > audio` x gain du canal. Un canal à 0 ne joue rien : un fichier n'est même
pas demandé, une boucle ne démarre pas. `AudioManager` reçoit `gain(canal)` à sa création (App : `game.options.gain`) et le relit à
chaque son ; `App` appelle `audio.refreshGains()` quand une option change, pour que les boucles en cours suivent tout de suite.
Dans le panneau, régler le volume des signaux joue un bip de contrôle au nouveau volume (les autres canaux n'ont rien à écouter sur place).

## Ce qui reste à faire

1. **Sauvegardes** : plus aucun nom traduit dans le fichier (`incomes.source`, `SaveInfo.scenarioName`, noms d'unités et de gisements),
   version incrémentée, sans migration.
2. Retirer `LANGUAGE_KEY` de `i18n/index.ts` : plus aucun appelant, la langue est dans les options.
