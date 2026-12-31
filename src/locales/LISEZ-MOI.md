# Les textes du jeu par langue

Tout ce que le joueur lit ou entend est ici, **un dossier par langue** (`fr/`, `en/`…), **un fichier par sujet** (« espace de noms »).
Le code ne contient plus de phrases : il appelle `t("espace:cle", { variables })` (`src/i18n/index.ts`).

```ts
t("describe:stock.line", { label: "or", count: 3 })   // fichier describe.json, clé stock.line
```

* **Le français est la référence** et la langue de secours : une clé absente d'une langue s'affiche en français.
* Une clé qui commence par `_` est un commentaire pour les traducteurs (retirée au chargement).
* `meta.json` : `name` = le nom de la langue dans cette langue (« Français », « English »), lu par le menu de choix de la langue.
* Pour ajouter une langue : copier `fr/` en `xx/`, traduire. `npm test` dit ce qui manque, avec le fichier et la clé.

## Variables, pluriels, genre, listes, nombres

| Besoin | Dans le texte | Dans le code |
| --- | --- | --- |
| variable | `Bonjour {{name}}.` | `t("k", { name })` |
| pluriel | `k_one` : `{{count}} point de vie` · `k_other` : `{{count}} points de vie` | `t("k", { count: n })` — en français 0 et 1 sont au singulier |
| genre | `label` : `Ouvrier` · `label_female` : `Ouvrière` (facultatif : sans lui, `label` sert) | `t("k", { context: "female" })` |
| liste | `{{items, list}}` → « a, b et c » / « a, b, and c » | `t("k", { items: ["a", "b", "c"] })` |
| nombre | `{{v, num}}` → « 2,5 » / « 2.5 » (2 décimales au plus, jamais de séparateur de milliers) | `t("k", { v: 2.5 })` |
| minuscule / majuscule | `{{unit, lowercase}}` · `{{x, capitalize}}` | |

Ne JAMAIS construire une phrase en collant des morceaux traduits : l'ordre des mots change d'une langue à l'autre. Une phrase = une clé,
avec ses variables. Les alternatives (« avec / sans ») sont des clés différentes, choisies dans le code.

## Langue de test

`setLanguage("fr-x-qps")` affiche tout le français entre ⟦ ⟧. Dans un jeu lancé avec cette langue, **tout texte dit sans ces crochets
est une phrase oubliée dans le code** (elle n'est pas passée par `t`).

## Hors traduction (volontairement)

Messages pour le développeur : erreurs de validation des données (`DataError`), `console.warn`, codes de triche. Ils restent en français.
