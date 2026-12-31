// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { installUnloadGuard } from '../unloadGuard';

let remove: (() => void) | null = null;
afterEach(() => remove?.());

/** Simule la fermeture de l'onglet : retourne true si le navigateur doit demander confirmation. */
const closeTab = (): boolean => {
  const e = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(e);
  return e.defaultPrevented;
};

describe('garde-fou de sortie', () => {
  it('demande confirmation quand la partie a des modifications non sauvegardées', () => {
    remove = installUnloadGuard(() => true);
    expect(closeTab()).toBe(true);
  });

  it('ne dit rien quand tout est sauvegardé', () => {
    remove = installUnloadGuard(() => false);
    expect(closeTab()).toBe(false);
  });

  it("relit l'état à chaque fois (la partie est sauvegardée entre deux tentatives)", () => {
    let unsaved = true;
    remove = installUnloadGuard(() => unsaved);
    expect(closeTab()).toBe(true);
    unsaved = false;
    expect(closeTab()).toBe(false);
  });

  it('une fois retiré, il ne réagit plus', () => {
    installUnloadGuard(() => true)();
    expect(closeTab()).toBe(false);
  });
});
