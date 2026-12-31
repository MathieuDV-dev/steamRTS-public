/*
 * RESSOURCES — lit tous les fichiers src/locales/<langue>/<espace>.json au démarrage (import.meta.glob, comme src/data/index.ts).
 * Un fichier = un « espace de noms » (namespace) : t("describe:stock.line") lit la clé stock.line du fichier describe.json.
 * Les clés qui commencent par _ sont des commentaires pour les traducteurs : elles sont retirées ici.
 */
export type Bundle = { [key: string]: string | Bundle };
export type Resources = Record<string, Record<string, Bundle>>;

function strip(value: Bundle): Bundle {
  return Object.fromEntries(
    Object.entries(value)
      .filter(([k]) => !k.startsWith('_'))
      .map(([k, v]) => [k, typeof v === 'string' ? v : strip(v)]),
  );
}

/** Construit { langue: { espace: contenu } } depuis les chemins de fichiers. Fonction pure : testable. */
export function buildResources(files: Record<string, Bundle>): Resources {
  const out: Resources = {};
  for (const [path, json] of Object.entries(files)) {
    const m = /\/locales\/([^/]+)\/([^/]+)\.json$/.exec(path);
    if (!m) continue;
    (out[m[1]] ??= {})[m[2]] = strip(json);
  }
  return out;
}

const files = import.meta.glob('../locales/*/*.json', { eager: true, import: 'default' }) as Record<string, Bundle>;
export const RESOURCES: Resources = buildResources(files);
