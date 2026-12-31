/*
 * LE CODE FACE AUX TEXTES FRANÇAIS — chaque appel t("espace:clé", { variables }) écrit dans le code :
 *  - utilise une clé qui existe dans src/locales/fr ;
 *  - fournit toutes les {{variables}} de ce texte ;
 *  - fournit `count` quand le texte a des formes de pluriel.
 * Complète locales.test.ts (qui compare les langues entre elles) : ici on compare le CODE au français, sans avoir à jouer
 * chaque phrase. Les clés construites à l'exécution (t(`world:direction.${key}`)) ne sont pas vues ; leurs textes sont couverts
 * par les tests de jeu.
 */
import { describe, expect, it } from 'vitest';
import { RESOURCES } from '../resources';
import { flatten, variablesOf } from '../parity';

/** Tous les fichiers source (sans les tests ni les textes), lus tels quels par Vite. */
const SOURCES = import.meta.glob(['../../**/*.ts', '../../**/*.tsx', '!../../**/__tests__/**', '!../../**/*.test.*', '!../../locales/**', '!../../test/**', '!../../i18n/**'], {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

const FR = Object.fromEntries(Object.entries(RESOURCES.fr).map(([ns, bundle]) => [ns, flatten(bundle)]));
const FORM = /_(zero|one|two|few|many|other|male|female|neutral)$/;

/** Les textes d'une clé : elle-même, ou ses formes (pluriel, genre). */
function textsOf(ns: string, key: string): { form: string; text: string }[] {
  const flat = FR[ns];
  if (!flat) return [];
  return [...flat].filter(([k]) => k === key || (k.startsWith(`${key}_`) && FORM.test(k) && k.slice(key.length + 1).indexOf('.') < 0)).map(([k, text]) => ({ form: k.slice(key.length + 1), text }));
}

/** Découpe `a, b(c, d), {e, f}` aux virgules du premier niveau (hors chaînes). */
function splitTop(s: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let quote: string | null = null;
  let cur = '';
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quote) {
      cur += c;
      if (c === '\\') cur += s[++i];
      else if (c === quote) quote = null;
    } else if (c === '"' || c === "'" || c === '`') {
      quote = c;
      cur += c;
    } else if ('([{'.includes(c)) {
      depth++;
      cur += c;
    } else if (')]}'.includes(c)) {
      depth--;
      cur += c;
    } else if (c === ',' && depth === 0) {
      out.push(cur);
      cur = '';
    } else cur += c;
  }
  if (cur.trim()) out.push(cur);
  return out;
}

/** Position de la parenthèse fermante qui correspond à celle de `open`. */
function closing(s: string, open: number): number {
  let depth = 0;
  let quote: string | null = null;
  for (let j = open; j < s.length; j++) {
    const c = s[j];
    if (quote) {
      if (c === '\\') j++;
      else if (c === quote) quote = null;
    } else if (c === '"' || c === "'" || c === '`') quote = c;
    else if (c === '(') depth++;
    else if (c === ')' && --depth === 0) return j;
  }
  return -1;
}

describe('appels à t() dans le code', () => {
  it('le motif de fichiers trouve bien le code', () => {
    expect(Object.keys(SOURCES).length).toBeGreaterThan(50);
  });

  it('chaque clé existe en français, avec ses variables et son count', () => {
    const problems: string[] = [];
    let calls = 0;
    for (const [file, source] of Object.entries(SOURCES)) {
      const where = file.replace('../../', 'src/');
      for (const m of source.matchAll(/(?<![\w.])t\(/g)) {
        const open = m.index! + m[0].length - 1;
        const end = closing(source, open);
        if (end < 0) continue;
        const args = splitTop(source.slice(open + 1, end));
        const keys = [...(args[0] ?? '').matchAll(/["'`]([a-zA-Z]+):([\w.-]+)["'`]/g)].map((k) => [k[1], k[2]]);
        if (!keys.length || /\$\{/.test(args[0])) continue;
        calls++;
        const given = new Set<string>();
        let unknown = false;
        const options = (args[1] ?? '').trim();
        if (options.startsWith('{')) {
          for (const part of splitTop(options.slice(1, options.lastIndexOf('}')))) {
            const p = part.trim();
            const name = /^(\w+)\s*(?::|$)/.exec(p);
            if (!p || p.startsWith('...') || !name) unknown = true;
            else given.add(name[1]);
          }
        } else if (options) unknown = true; // options dans une variable : non vérifiable
        for (const [ns, key] of keys) {
          if (!(ns in FR)) continue; // pas une clé de traduction
          const texts = textsOf(ns, key);
          if (!texts.length) {
            problems.push(`${where} : clé absente « ${ns}:${key} »`);
            continue;
          }
          if (unknown) continue;
          const needed = new Set(texts.flatMap((x) => variablesOf(x.text)));
          needed.delete('count');
          const lacking = [...needed].filter((v) => !given.has(v));
          if (lacking.length) problems.push(`${where} : « ${ns}:${key} » : variables manquantes {{${lacking.join('}}, {{')}}}`);
          if (texts.some((x) => /^(zero|one|two|few|many|other)$/.test(x.form)) && !given.has('count')) problems.push(`${where} : « ${ns}:${key} » : pluriel sans count`);
        }
      }
    }
    expect(problems).toEqual([]);
    expect(calls).toBeGreaterThan(100); // garde-fou : le test voit bien des appels à t()
  });
});
