/*
 * TRADUCTION CÔTÉ REACT — à importer UNE fois (main.tsx, et le fichier d'initialisation des tests d'interface).
 * `useT()` fait la même chose que `t`, mais le composant se redessine quand la langue change.
 */
import { setI18n, useTranslation } from 'react-i18next';
import { i18n, t } from './index';

setI18n(i18n);

export function useT(): typeof t {
  useTranslation();
  return t;
}
