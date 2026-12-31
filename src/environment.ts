/*
 * ENVIRONNEMENT — où tourne le jeu : "local" (npm run dev sur votre machine), "preprod" ou "prod".
 *
 * Comment il est choisi (dans cet ordre) :
 *   1. VITE_APP_ENV, définie dans .env.development / .env.preprod / .env.production (ou dans .env.local, qui n'est
 *      pas versionné : pratique pour tester les sons chez soi : VITE_APP_ENV=preprod) ;
 *   2. sinon le mode de Vite : development -> local, preprod -> preprod, production -> prod, test (vitest) -> local.
 *
 * À quoi il sert : game.json > audio.sampleEnvironments liste les environnements où les SONS VENANT DE FICHIERS
 * (public/sounds : pas, récolte, cris de combat…) sont joués. En local ils sont coupés ; les bips synthétisés
 * (arrivée, dépôt, victoire…) restent actifs partout.
 */
export type AppEnv = 'local' | 'preprod' | 'prod';

const ENVS: readonly string[] = ['local', 'preprod', 'prod'];
const BY_MODE: Record<string, AppEnv> = { development: 'local', test: 'local', preprod: 'preprod', production: 'prod' };

/** Choisit l'environnement à partir des variables de Vite (fonction pure : testable). */
export function resolveEnv(vars: { MODE?: string; VITE_APP_ENV?: string }): AppEnv {
  const explicit = vars.VITE_APP_ENV;
  if (explicit && ENVS.includes(explicit)) return explicit as AppEnv;
  return BY_MODE[vars.MODE ?? ''] ?? 'local';
}

/** L'environnement de cette exécution. */
export const APP_ENV: AppEnv = resolveEnv(import.meta.env);

/** Valeur par défaut de game.json > audio.sampleEnvironments. */
export const DEFAULT_SAMPLE_ENVIRONMENTS: readonly string[] = ['preprod', 'prod'];

/** Les sons de fichiers doivent-ils jouer dans cet environnement ? */
export const samplesEnabled = (allowed: readonly string[] = DEFAULT_SAMPLE_ENVIRONMENTS, env: AppEnv = APP_ENV): boolean =>
  allowed.includes(env);
