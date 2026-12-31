# Musique et sons d'ambiance

Aucune musique n'est embarquée dans l'application : elle est lue **en streaming** depuis un lien `https://` (musique libre de droits)
ou depuis un fichier que vous posez dans `public/music/`. Tout se règle dans `src/data/json/music.json` et les autres JSON de `src/data/json/`, sans toucher au code.

> **Entendre les sons en local** : dans l'environnement `local`, aucun fichier son ni musique ne joue (seuls les bips). Pour les tester,
> créez un fichier `.env.local` contenant `VITE_APP_ENV=preprod` (voir `src/environment.ts` et `game.json > audio.sampleEnvironments`).

## 1. La musique : `music.json`

```json
{
	"tracks": {
		"vapeur": { "url": "https://exemple.org/vapeur.mp3" },
		"engrenages": { "url": "https://exemple.org/engrenages.mp3", "volume": 0.7 },
		"bataille": { "url": "bataille.mp3" }
	},
	"playlists": {
		"normal": { "tracks": ["vapeur", "engrenages"], "shuffle": true },
		"combat": { "tracks": ["bataille"] }
	},
	"default": "normal",
	"combat": "combat"
}
```

- `tracks` : une piste = un lien `https://…` **ou** un nom de fichier de `public/music/` (ex. `bataille.mp3`).
  `volume` (0 à 1, facultatif) équilibre une piste trop forte.
- `playlists` : des listes de pistes. `shuffle: true` : ordre aléatoire, refait à chaque tour. Une playlist d'une seule piste tourne en boucle.
- `default` : la playlist jouée quand rien d'autre ne le demande. `combat` : celle jouée pendant un combat.
- Laisser `tracks` et `playlists` vides = pas de musique.

Le lien doit pointer **directement sur le fichier audio** (mp3, ogg…), pas sur une page web. Pas besoin de CORS pour la musique.
Une piste qui ne charge pas est signalée une fois dans le journal (touche J), puis sautée.

### Où trouver de la musique libre

Vérifiez toujours la licence (attribution demandée ? usage commercial ?) : Free Music Archive, Incompetech (Kevin MacLeod), Pixabay Music,
OpenGameArt, Musopen. Un lien d'un site tiers peut disparaître : pour de la musique importante, préférez `public/music/` ou votre propre hébergement.

### Qui décide de la musique (de la plus forte à la plus faible)

1. **Un combat en cours** : `events.json > <attaque> > music`. Absent : `music.json > combat`. `null` : la musique ne change pas.
   À la fin du combat (victoire ou fuite), elle s'arrête et la musique normale **reprend** (à la piste suivante de sa liste).
2. **Un évènement** `dialog` ou `hint` avec `"music": "calme"` : remplace la musique de la carte. `"music": null` : retour à la normale.
   Même chose depuis un choix de dialogue : `"effects": [{ "type": "music", "playlist": "calme" }]` (et `"playlist": null` pour revenir).
   Une récompense de scénario peut aussi en donner une.
3. **La carte** : `scenarios/<id>.json > music`.
4. **Par défaut** : `music.json > default`.

Le volume vient de `game.json > audio.musicVolume` (0 à 1) et du réglage « musique » du menu Options.

## 2. Sons de proximité

Quand une unité (ou un groupe) est sélectionnée, on entend **autour d'elle** :

- **l'ambiance du terrain** : `terrains.json > <terrain> > sound` (nom d'un fichier de `public/sounds/`) et `soundRange` (distance en cases).
  Ex. `riviere` : `"sound": "riviere", "soundRange": 4`. Plus on est près, plus c'est fort ; le son vient de la gauche ou de la droite selon
  la position de la rivière. Une zone d'un scénario peut aussi avoir son propre `sound` / `soundRange`. Seules les cases **découvertes** s'entendent.
  Canal de volume : « ambiance ».
- **le travail des autres unités** (`game.json > audio.hearOnlySelected: false`) : plus ou moins fort et placé selon la distance et le côté.
  `game.json > audio.hearRange` : la portée en cases (défaut 4). Mettre `hearOnlySelected: true` pour n'entendre que la sélection.
- **un son par ressource ou bâtiment** : `resources.json > <ressource> > sounds.gather` (ex. le bois : `coupe_bois`) et
  `buildings.json > <bâtiment> > sounds.build` remplacent le son de récolte / de construction de l'unité (`units.json > sounds`).

L'auditeur est l'unité sélectionnée, ou le premier membre du groupe sélectionné ; sans sélection, le campement. Rien ne joue en pause ou pendant un menu.

### Fichiers sons à ajouter

Posez-les dans `public/sounds/` (`.ogg` ou `.mp3`), en boucle propre :

- `riviere.ogg` : bruit de rivière ;
- `coupe_bois.ogg` : bruit de hache sur le bois.

Un son peut aussi être un lien `https://` complet (`"sound": "https://exemple.org/riviere.ogg"`), mais le site doit alors autoriser notre origine (CORS) :
sinon, hébergez le fichier vous-même. Un fichier absent est signalé une fois dans le journal.
