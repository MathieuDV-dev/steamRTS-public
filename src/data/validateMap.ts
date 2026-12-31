/*
 * VALIDATION (appelée par data/loader.ts) : taille de la carte, cases découvertes, vapeur, exploration, audio.
 * Les messages disent le fichier et le champ fautifs, comme le reste du chargeur.
 */
type Need = (ok: boolean, message: string) => void;
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- on valide à la main : le contenu est inconnu ici
type Loose = Record<string, any>;

/** "F3" ou "A1:E5" */
const SPEC = /^[A-Z][0-9]+(:[A-Z][0-9]+)?$/;
const ENVIRONMENTS = ['local', 'preprod', 'prod'];

/** veils.json : chaque type de vapeur est complet, et ce qu'il devient en se dissipant existe. */
export function checkVeils(veils: Loose, need: Need): void {
  for (const [id, v] of Object.entries<Loose>(veils)) {
    need(typeof v.label === 'string' && typeof v.announce === 'string', `veils.json : "${id}" doit avoir label et announce (du texte)`);
    need(typeof v.walkable === 'boolean', `veils.json : "${id}".walkable doit être true ou false`);
    need(v.dissipatesTo == null || Object.prototype.hasOwnProperty.call(veils, v.dissipatesTo), `veils.json : "${id}".dissipatesTo "${v.dissipatesTo}" est inconnu`);
  }
}

/** game.json > audio.sampleEnvironments : une liste d'environnements connus. */
export function checkAudio(audio: Loose | undefined, need: Need): void {
  const list = audio?.sampleEnvironments;
  if (list === undefined) return;
  need(Array.isArray(list) && list.every((e: unknown) => typeof e === 'string' && ENVIRONMENTS.includes(e)), `game.json : audio.sampleEnvironments doit être une liste parmi ${ENVIRONMENTS.join(', ')}`);
}

/**
 * Taille et cases d'un scénario. `size: 5` reste accepté : il devient width = height = 5, de sorte que le moteur
 * ne voie que `width` et `height`.
 */
export function checkMap(s: Loose, at: string, need: Need, veils: Loose): void {
  if (s.width === undefined && typeof s.size === 'number') {
    s.width = s.size;
    s.height = s.size;
  }
  need(Number.isInteger(s.width) && s.width >= 1 && s.width <= 26, `${at} : width doit être un entier de 1 à 26 (ou utilisez size pour une carte carrée)`);
  need(Number.isInteger(s.height) && s.height >= 1 && s.height <= 99, `${at} : height doit être un entier de 1 à 99`);

  const inMap = (spec: unknown): boolean =>
    typeof spec === 'string' &&
    SPEC.test(spec) &&
    spec.split(':').every((c) => {
      const x = c.charCodeAt(0) - 65;
      const y = parseInt(c.slice(1), 10) - 1;
      return x < s.width && y >= 0 && y < s.height;
    });
  const has = (id: unknown): boolean => typeof id === 'string' && Object.prototype.hasOwnProperty.call(veils, id);

  if (s.discovered !== undefined) need(Array.isArray(s.discovered), `${at} : discovered doit être une liste de cases ou de zones (ex. ["A1:E5"])`);
  for (const spec of Array.isArray(s.discovered) ? s.discovered : []) {
    need(inMap(spec), `${at} : discovered "${spec}" n'est pas une case ou une zone de la carte (ex. "A1:E5")`);
  }
  for (const z of s.veils ?? []) {
    need(has(z.kind), `${at} : veils, type de vapeur inconnu "${z.kind}" (voir veils.json)`);
    for (const spec of z.cells ?? []) need(inMap(spec), `${at} : veils "${z.kind}" : "${spec}" n'est pas une case ou une zone de la carte`);
  }
  need(s.defaultVeil === undefined || has(s.defaultVeil), `${at} : defaultVeil "${s.defaultVeil}" inconnu (voir veils.json)`);
  const radius = s.exploration?.radius;
  need(radius === undefined || (Number.isInteger(radius) && radius >= 0), `${at} : exploration.radius doit être un entier >= 0`);
}
