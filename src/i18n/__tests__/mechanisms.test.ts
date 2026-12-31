import { describe, expect, it } from 'vitest';
import { FALLBACK, PSEUDO, i18n, resolveLanguage, setLanguage, t, takeMissing } from '../index';

/* Des textes de test (espace « demo »), indépendants de src/locales : on vérifie les MÉCANISMES, pas le contenu du jeu. */
i18n.addResourceBundle('fr', 'demo', {
  apostrophe: "l'ouvrier arrive",
  hello: 'Bonjour {{name}}.',
  points_one: '{{count}} point de vie',
  points_many: '{{count}} de points de vie',
  points_other: '{{count}} points de vie',
  worker: 'Ouvrier',
  worker_female: 'Ouvrière',
  unit: 'Perce-brume',
  list: 'Unités : {{items, list}}.',
  speed: 'vitesse x{{v, num}}',
  lower: 'permet de recruter : {{unit, lowercase}}',
  cap: '{{x, capitalize}} arrive',
  only_fr: 'Seulement en français',
});
i18n.addResourceBundle('en', 'demo', {
  points_one: '{{count}} hit point',
  points_other: '{{count}} hit points',
  worker: 'Worker',
  list: 'Units: {{items, list}}.',
  speed: 'speed x{{v, num}}',
});

describe('t()', () => {
  it("ne protège pas les apostrophes (du texte pour NVDA, pas du HTML)", () => {
    expect(t('demo:apostrophe')).toBe("l'ouvrier arrive");
    expect(t('demo:hello', { name: "l'Ouvrière <1>" })).toBe("Bonjour l'Ouvrière <1>.");
  });

  it('pluriel français : 0 et 1 au singulier, 2 au pluriel', () => {
    expect([0, 1, 2, 18].map((count) => t('demo:points', { count }))).toEqual(['0 point de vie', '1 point de vie', '2 points de vie', '18 points de vie']);
  });

  it('pluriel anglais : 0 est au pluriel', () => {
    setLanguage('en');
    expect([0, 1, 2].map((count) => t('demo:points', { count }))).toEqual(['0 hit points', '1 hit point', '2 hit points']);
  });

  it('genre : le contexte choisit la forme, et sans forme la clé de base sert (comme labelNeutral)', () => {
    expect(t('demo:worker')).toBe('Ouvrier');
    expect(t('demo:worker', { context: 'female' })).toBe('Ouvrière');
    expect(t('demo:unit', { context: 'female' })).toBe('Perce-brume');
    expect(t('demo:unit', { context: 'neutral' })).toBe('Perce-brume');
  });

  it('liste : « a, b et c » en français, « a, b, and c » en anglais', () => {
    expect(t('demo:list', { items: ['Ouvrier 1'] })).toBe('Unités : Ouvrier 1.');
    expect(t('demo:list', { items: ['Ouvrier 1', 'Fantassin 1'] })).toBe('Unités : Ouvrier 1 et Fantassin 1.');
    expect(t('demo:list', { items: ['A', 'B', 'C'] })).toBe('Unités : A, B et C.');
    setLanguage('en');
    expect(t('demo:list', { items: ['A', 'B', 'C'] })).toBe('Units: A, B, and C.');
  });

  it('nombre : virgule en français, point en anglais, jamais de séparateur de milliers', () => {
    expect(t('demo:speed', { v: 1.5 })).toBe('vitesse x1,5');
    expect(t('demo:speed', { v: 2.25 })).toBe('vitesse x2,25');
    expect(t('demo:speed', { v: 3.3750001 })).toBe('vitesse x3,38');
    expect(t('demo:speed', { v: 12345 })).toBe('vitesse x12345');
    setLanguage('en');
    expect(t('demo:speed', { v: 1.5 })).toBe('speed x1.5');
  });

  it('minuscule et majuscule initiale', () => {
    expect(t('demo:lower', { unit: 'Perce-brume' })).toBe('permet de recruter : perce-brume');
    expect(t('demo:cap', { x: 'ferme' })).toBe('Ferme arrive');
  });
});

describe('langue de secours et clés manquantes', () => {
  it("une clé absente d'une langue s'affiche en français (c'est locales.test.ts qui signale l'oubli, pas l'exécution)", () => {
    setLanguage('en');
    expect(t('demo:only_fr')).toBe('Seulement en français');
  });

  it("une clé qui n'existe nulle part rend la clé, et est notée (le test qui la demande échoue dans setup.ts)", () => {
    expect(t('demo:nexiste.pas')).toBe('nexiste.pas');
    expect(takeMissing()).toEqual(['fr:demo:nexiste.pas']);
  });
});

describe('langue de test', () => {
  it('met le français entre ⟦ ⟧, y compris avec variables, pluriel et liste ; le pluriel reste celui du français', () => {
    setLanguage(PSEUDO);
    expect(t('demo:hello', { name: 'Bob' })).toBe('⟦Bonjour Bob.⟧');
    expect(t('demo:points', { count: 0 })).toBe('⟦0 point de vie⟧');
    expect(t('demo:list', { items: ['A', 'B', 'C'] })).toBe('⟦Unités : A, B et C.⟧');
    setLanguage(FALLBACK);
    expect(t('demo:hello', { name: 'Bob' })).toBe('Bonjour Bob.');
  });

  it("une clé forcée dans une autre langue n'est pas marquée", () => {
    setLanguage(PSEUDO);
    expect(t('demo:worker', { lng: 'en' })).toBe('Worker');
  });
});

describe('choix de la langue au démarrage', () => {
  const have = ['fr', 'en'];
  it('mémorisée > navigateur > français', () => {
    expect(resolveLanguage({ stored: 'en', browser: ['fr-FR'] }, have)).toBe('en');
    expect(resolveLanguage({ stored: null, browser: ['de-DE', 'en-GB'] }, have)).toBe('en');
    expect(resolveLanguage({ stored: 'xx', browser: ['de'] }, have)).toBe('fr');
    expect(resolveLanguage({}, have)).toBe('fr');
  });
  it('la langue de test est acceptée quand on la demande', () => {
    expect(resolveLanguage({ stored: PSEUDO }, have)).toBe(PSEUDO);
  });
});
