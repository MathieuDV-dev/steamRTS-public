/*
 * PARITÉ DES LANGUES — compare une langue au français (la référence) : mêmes fichiers, mêmes clés, mêmes {{variables}}.
 * Fonction pure, sans lecture de fichier : locales.test.ts l'appelle sur les vrais textes, mechanisms-like tests sur des exemples.
 *
 * Ce qui est exigé :
 *  - mêmes espaces de noms (fichiers) et mêmes clés ;
 *  - PLURIEL : cle_one, cle_other… comptent pour UNE clé ; la langue doit fournir les formes que ses règles de pluriel utilisent
 *    (anglais : one + other ; polonais : one + few + many + other…). Le « many » du français, de l'espagnol, de l'italien, du
 *    portugais et du catalan ne sert qu'aux millions : il n'est jamais exigé ;
 *  - GENRE : cle_female, cle_male, cle_neutral sont FACULTATIVES (sans elles, la clé de base sert) : l'anglais n'en a pas besoin ;
 *    SAUF quand le français n'a PAS de clé de base (pronoun_male, pronoun_female, pronoun_neutral) : chaque genre est alors exigé,
 *    sans quoi la forme manquante s'afficherait en français ;
 *  - mêmes variables : le français dit {{name}} ? Toutes les langues disent {{name}} (union des formes de pluriel et de genre ;
 *    {{count}} peut manquer : « a single unit » n'a pas besoin du nombre).
 */
import type { Bundle } from './resources';

const PLURAL = ['zero', 'one', 'two', 'few', 'many', 'other'];
const CONTEXT = ['male', 'female', 'neutral'];
const NO_MANY = ['fr', 'es', 'it', 'pt', 'ca'];

export type Flat = Map<string, string>;

/** { a: { b: "x" } } -> Map { "a.b" => "x" } */
export function flatten(bundle: Bundle, prefix = ''): Flat {
  const out: Flat = new Map();
  for (const [k, v] of Object.entries(bundle)) {
    const path = prefix ? `${prefix}.${k}` : k;
    if (typeof v === 'string') out.set(path, v);
    else for (const [p, s] of flatten(v, path)) out.set(p, s);
  }
  return out;
}

/** Les {{variables}} d'un texte : « {{n, num}} » -> n ; les $t(...) imbriqués sont aussi des dépendances. */
export function variablesOf(text: string): string[] {
  const names = [
    ...[...text.matchAll(/\{\{\s*([\w.]+)\s*(?:,[^}]*)?\}\}/g)].map((m) => m[1]),
    // textes à trous remplis par le code lui-même (help.json : {unit}, events.json : {count}) : une seule accolade
    ...[...text.matchAll(/(?<!\{)\{(\w+)\}(?!\})/g)].map((m) => m[1]),
  ];
  return [...new Set(names)].sort();
}

interface Entry {
  forms: Map<string, string>; // « one », « female »… ("" pour la forme de base)
  variables: Set<string>;
}

/** Regroupe cle_one / cle_other / cle_female sous « cle ». */
function group(flat: Flat): Map<string, Entry> {
  const out = new Map<string, Entry>();
  for (const [path, text] of flat) {
    const m = /^(.*)_([a-z]+)$/.exec(path);
    const form = m && [...PLURAL, ...CONTEXT].includes(m[2]) ? m[2] : '';
    const base = form ? m![1] : path;
    const e = out.get(base) ?? { forms: new Map(), variables: new Set() };
    e.forms.set(form, text);
    for (const v of variablesOf(text)) e.variables.add(v);
    out.set(base, e);
  }
  return out;
}

const required = (lang: string): string[] => {
  const base = lang.split('-')[0];
  const cats = new Intl.PluralRules(lang).resolvedOptions().pluralCategories as string[];
  return NO_MANY.includes(base) ? cats.filter((c) => c !== 'many') : cats;
};

export type Resources = Record<string, Record<string, Bundle>>;

/** Les problèmes d'une langue par rapport à la référence (liste vide : tout va bien). */
export function compareLocales(all: Resources, reference: string, lang: string): string[] {
  const problems: string[] = [];
  const ref = all[reference] ?? {};
  const other = all[lang] ?? {};
  for (const ns of Object.keys(ref)) if (!other[ns]) problems.push(`${lang}/${ns}.json : fichier manquant`);
  for (const ns of Object.keys(other)) if (!ref[ns]) problems.push(`${lang}/${ns}.json : n'existe pas en ${reference}`);

  for (const ns of Object.keys(ref)) {
    if (!other[ns]) continue;
    const where = `${lang}/${ns}.json`;
    const a = group(flatten(ref[ns]));
    const b = group(flatten(other[ns]));
    for (const [key, entry] of a) {
      const mine = b.get(key);
      if (!mine) {
        problems.push(`${where} : clé manquante « ${key} »`);
        continue;
      }
      const isPlural = [...entry.forms.keys()].some((f) => PLURAL.includes(f));
      if (isPlural) {
        for (const cat of required(lang)) if (!mine.forms.has(cat)) problems.push(`${where} : « ${key} » : forme de pluriel « ${cat} » manquante`);
      } else if (entry.forms.has('')) {
        if (!mine.forms.has('')) problems.push(`${where} : « ${key} » : texte de base manquant`);
      } else {
        // le français n'a que des genres (pas de texte de base) : toutes les formes sont exigées
        for (const form of entry.forms.keys()) if (!mine.forms.has(form)) problems.push(`${where} : « ${key} » : forme « ${form} » manquante (pas de texte de base : chaque genre est exigé)`);
      }
      const expected = [...entry.variables].filter((v) => v !== 'count').sort();
      const got = [...mine.variables].filter((v) => v !== 'count').sort();
      if (expected.join() !== got.join()) problems.push(`${where} : « ${key} » : variables {{${got.join('}}, {{')}}} au lieu de {{${expected.join('}}, {{')}}} (${reference})`);
      for (const [form, text] of mine.forms) if (!text.trim()) problems.push(`${where} : « ${key}${form ? `_${form}` : ''} » est vide`);
    }
    for (const key of b.keys()) if (!a.has(key)) problems.push(`${where} : clé « ${key} » absente de ${reference}`);
  }
  return problems;
}
