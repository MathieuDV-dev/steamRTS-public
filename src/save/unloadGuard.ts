/*
 * GARDE-FOU DE SORTIE — le navigateur demande confirmation quand on risque de perdre la partie en cours.
 *
 * Il se déclenche pour : fermer l'onglet ou la fenêtre, recharger, bouton « Précédent », changer d'adresse.
 * Il ne se déclenche PAS s'il n'y a rien à perdre (Game.unsavedChanges : la partie n'a pas bougé depuis la dernière
 * sauvegarde, automatique ou manuelle). La boîte de dialogue est celle du navigateur : son texte n'est pas modifiable,
 * NVDA la lit comme n'importe quelle boîte du navigateur.
 *
 * Branché une fois dans App.tsx : useEffect(() => installUnloadGuard(() => game.unsavedChanges), [game]);
 */

/** Installe le garde-fou. Retourne la fonction qui le retire (utile pour useEffect et pour les tests). */
export function installUnloadGuard(hasUnsavedChanges: () => boolean): () => void {
  const onBeforeUnload = (e: BeforeUnloadEvent) => {
    if (!hasUnsavedChanges()) return;
    e.preventDefault();
    e.returnValue = ''; // requis par certains navigateurs pour afficher la boîte
  };
  window.addEventListener('beforeunload', onBeforeUnload);
  return () => window.removeEventListener('beforeunload', onBeforeUnload);
}
