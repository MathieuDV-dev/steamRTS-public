/*
 * STOCKAGE — où sont écrites les sauvegardes.
 *
 * On passe par une petite interface (`KeyValueStore`) pour pouvoir changer de support sans toucher au
 * reste : localStorage aujourd'hui, IndexedDB ou Capacitor Preferences demain (en Ionic, c'est l'équivalent
 * d'un service de stockage injecté). Les tests utilisent MemoryStore.
 *
 * Pourquoi localStorage ? Une sauvegarde pèse quelques Ko, l'API est synchrone (donc simple) et
 * disponible hors-ligne. IndexedDB ne serait utile que pour de grosses sauvegardes.
 */
export interface KeyValueStore {
  get(key: string): string | null;
  set(key: string, value: string): void;
  remove(key: string): void;
  keys(): string[];
}

export class LocalStorageStore implements KeyValueStore {
  get = (key: string) => localStorage.getItem(key);
  set = (key: string, value: string) => localStorage.setItem(key, value);
  remove = (key: string) => localStorage.removeItem(key);
  keys = () => Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)!).filter(Boolean);
}

export class MemoryStore implements KeyValueStore {
  private data = new Map<string, string>();
  get = (key: string) => this.data.get(key) ?? null;
  set = (key: string, value: string) => void this.data.set(key, value);
  remove = (key: string) => void this.data.delete(key);
  keys = () => [...this.data.keys()];
}
