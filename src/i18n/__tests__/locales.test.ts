/*
 * PARITÉ DES LANGUES : toutes les langues ont les mêmes fichiers, les mêmes clés et les mêmes {{variables}} que le français.
 * Un texte oublié dans une langue (ou une variable mal écrite) fait échouer ce test, avec le fichier et la clé.
 */
import { describe, expect, it } from 'vitest';
import { FALLBACK } from '../index';
import { compareLocales, flatten, variablesOf, type Resources } from '../parity';
import { RESOURCES } from '../resources';

describe('les vraies langues', () => {
  it('le français existe et déclare son nom', () => {
    expect(RESOURCES[FALLBACK]).toBeDefined();
    expect(flatten(RESOURCES[FALLBACK].meta).get('name')).toBeTruthy();
  });

  for (const lang of Object.keys(RESOURCES).filter((l) => l !== FALLBACK)) {
    it(`${lang} a les mêmes clés et les mêmes variables que le français`, () => {
      expect(compareLocales(RESOURCES, FALLBACK, lang)).toEqual([]);
    });
  }

  it('aucune clé ne contient de séparateur ambigu (« : » est réservé à espace:clé)', () => {
    for (const [lang, spaces] of Object.entries(RESOURCES))
      for (const [ns, bundle] of Object.entries(spaces)) for (const key of flatten(bundle).keys()) expect(key, `${lang}/${ns}.json`).not.toMatch(/[:{}]/);
  });
});

describe('le comparateur', () => {
  const fr: Resources = {
    fr: {
      a: {
        hello: 'Bonjour {{name}}.',
        points_one: '{{count}} point',
        points_other: '{{count}} points',
        worker: 'Ouvrier',
        worker_female: 'Ouvrière',
        group: { title: 'Groupe {{n, num}}' },
      },
    },
  };
  const good: Resources = {
    ...fr,
    en: { a: { hello: 'Hello {{name}}.', points_one: 'a point', points_other: '{{count}} points', worker: 'Worker', group: { title: 'Group {{n, num}}' } } },
  };

  it('accepte une langue complète : pas de genre exigé, {{count}} facultatif, « many » du français jamais exigé', () => {
    expect(compareLocales(good, 'fr', 'en')).toEqual([]);
    expect(compareLocales(good, 'fr', 'fr')).toEqual([]);
  });

  it('signale fichier manquant, clé manquante, clé en trop, pluriel incomplet, variable fausse, texte vide', () => {
    const bad: Resources = {
      ...fr,
      en: {
        a: { hello: 'Hello {{nom}}.', points_other: '{{count}} points', worker: ' ', extra: 'x', group: {} },
        b: { y: 'z' },
      },
    };
    expect(compareLocales(bad, 'fr', 'en')).toEqual([
      "en/b.json : n'existe pas en fr",
      'en/a.json : « hello » : variables {{nom}} au lieu de {{name}} (fr)',
      "en/a.json : « points » : forme de pluriel « one » manquante",
      'en/a.json : « worker » est vide',
      'en/a.json : clé manquante « group.title »',
      'en/a.json : clé « extra » absente de fr',
    ]);
    expect(compareLocales(fr, 'fr', 'de')).toEqual(['de/a.json : fichier manquant']);
  });

  it("un texte qui n'existe qu'en genres (les pronoms : pas de texte de base) : chaque genre est exigé, la base ne l'est pas", () => {
    const frG: Resources = { fr: { g: { pronoun_male: 'il', pronoun_female: 'elle', pronoun_neutral: 'iel' } } };
    const ok: Resources = { ...frG, en: { g: { pronoun_male: 'he', pronoun_female: 'she', pronoun_neutral: 'they' } } };
    const bad: Resources = { ...frG, en: { g: { pronoun_male: 'he', pronoun_neutral: 'they' } } };
    expect(compareLocales(ok, 'fr', 'en')).toEqual([]);
    expect(compareLocales(bad, 'fr', 'en')).toEqual(["en/g.json : « pronoun » : forme « female » manquante (pas de texte de base : chaque genre est exigé)"]);
  });

  it('variablesOf lit {{x}}, {{ x }} et {{x, format}}', () => {
    expect(variablesOf('{{b}} et {{ a, list }} et {{b, num}}')).toEqual(['a', 'b']);
  });
});
