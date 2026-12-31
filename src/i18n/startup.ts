/*
 * LANGUE AU DÉMARRAGE — appelée une fois par main.tsx, avant d'afficher le jeu.
 *
 * Ordre : « ?lang=… » dans l'adresse (pour essayer une langue, ou la langue de test : ?lang=fr-x-qps), puis la langue des options
 * (Échap > Options > Langue : voir options/options.ts), puis celle du navigateur, puis le français. Les tests n'appellent jamais
 * ceci : ils restent en français.
 */
import { loadOptions } from '../options/options';
import { LocalStorageStore } from '../save/storage';
import { resolveLanguage, setLanguage } from './index';

/** La langue à prendre. Fonction pure : testable. */
export function initialLanguage(env: { search: string; stored: string | null; browser: readonly string[] }): string {
  const forced = new URLSearchParams(env.search).get('lang');
  return resolveLanguage({ stored: forced ?? env.stored, browser: env.browser });
}

export function initLanguage(): void {
  let stored: string | null = null;
  try {
    stored = loadOptions(new LocalStorageStore()).language;
  } catch {
    /* stockage indisponible : on se rabat sur le navigateur */
  }
  setLanguage(initialLanguage({ search: location.search, stored, browser: navigator.languages ?? [] }));
}
