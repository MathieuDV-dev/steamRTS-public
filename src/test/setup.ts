/*
 * INITIALISATION DES TESTS (vite.config.ts > test.setupFiles) — chaque test repart en français, et échoue s'il a demandé une clé
 * de traduction qui n'existe pas (au lieu de laisser « units.ouvrier.label » passer dans une phrase).
 */
import { afterEach, beforeEach, expect } from 'vitest';
import { FALLBACK, setLanguage, takeMissing } from '../i18n';
import '../i18n/react'; // les composants React trouvent l'instance sans fournisseur : App se teste sans changement

beforeEach(() => {
  setLanguage(FALLBACK);
  takeMissing();
});
afterEach(() => {
  expect(takeMissing(), 'clés de traduction manquantes').toEqual([]);
});
