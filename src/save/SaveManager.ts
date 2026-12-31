/*
 * GESTIONNAIRE DE SAUVEGARDES
 *
 *  - 3 sauvegardes automatiques en rotation : autosave01, autosave02, autosave03, puis la 4e écrase la 1re.
 *    (le numéro de la prochaine est mémorisé : la rotation continue même après un rechargement de la page)
 *  - sauvegardes manuelles : le joueur choisit un nom, à tout moment.
 * Chaque sauvegarde est un fichier JSON { meta, state } rangé dans le KeyValueStore.
 */
import type { SaveData } from './serialize';
import type { KeyValueStore } from './storage';

export interface SaveMeta {
  id: string;
  name: string;
  kind: 'auto' | 'manual';
  savedAt: number;
  scenarioName: string;
  playTime: number;
}
export type SaveInfo = Pick<SaveMeta, 'scenarioName' | 'playTime'>;
interface SaveFile { meta: SaveMeta; state: SaveData }

const PREFIX = 'steamrts:save:';
const META_KEY = 'steamrts:meta';

export class SaveManager {
  constructor(private readonly store: KeyValueStore, private readonly autoSlots: number) {}

  /** Nettoie un nom saisi. Retourne null s'il est vide ou réservé (autosave…). */
  static cleanName(name: string): string | null {
    const n = name.replace(/\s+/g, ' ').trim().slice(0, 40);
    return n && !/^autosave/i.test(n) ? n : null;
  }

  /** Toutes les sauvegardes, la plus récente d'abord. */
  list(): SaveMeta[] {
    const metas: SaveMeta[] = [];
    for (const key of this.store.keys().filter((k) => k.startsWith(PREFIX))) {
      try {
        metas.push((JSON.parse(this.store.get(key)!) as SaveFile).meta);
      } catch {
        /* sauvegarde corrompue : ignorée */
      }
    }
    return metas.sort((a, b) => b.savedAt - a.savedAt);
  }

  exists(name: string): boolean {
    return this.store.get(PREFIX + this.manualId(name)) !== null;
  }

  read(id: string): SaveData | null {
    const raw = this.store.get(PREFIX + id);
    return raw ? (JSON.parse(raw) as SaveFile).state : null;
  }

  saveManual(name: string, state: SaveData, info: SaveInfo): SaveMeta {
    const meta: SaveMeta = { id: this.manualId(name), name, kind: 'manual', savedAt: Date.now(), ...info };
    this.write(meta, state);
    return meta;
  }

  /** Écrit dans autosave0N puis prépare le suivant (après la dernière : retour à 01). */
  autosave(state: SaveData, info: SaveInfo): SaveMeta {
    const n = this.nextAutosave();
    const name = `autosave${String(n).padStart(2, '0')}`;
    const meta: SaveMeta = { id: name, name, kind: 'auto', savedAt: Date.now(), ...info };
    this.write(meta, state);
    this.store.set(META_KEY, JSON.stringify({ nextAutosave: (n % this.autoSlots) + 1 }));
    return meta;
  }

  private nextAutosave(): number {
    try {
      const n = (JSON.parse(this.store.get(META_KEY) ?? '{}') as { nextAutosave?: number }).nextAutosave;
      return n && n >= 1 && n <= this.autoSlots ? n : 1;
    } catch {
      return 1;
    }
  }

  private manualId = (name: string) => `manual:${name.toLowerCase()}`;

  private write(meta: SaveMeta, state: SaveData): void {
    const file: SaveFile = { meta, state };
    this.store.set(PREFIX + meta.id, JSON.stringify(file));
  }
}
