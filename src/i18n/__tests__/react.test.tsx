// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { i18n, setLanguage } from '../index';
import { useT } from '../react';

i18n.addResourceBundle('fr', 'ui', { close: 'Fermer' });
i18n.addResourceBundle('en', 'ui', { close: 'Close' });

afterEach(cleanup);

function Button() {
  const t = useT();
  return <button>{t('ui:close')}</button>;
}

describe('React', () => {
  it('le composant se redessine quand la langue change, et la page change de langue (attribut lang)', async () => {
    render(<Button />);
    expect(screen.getByRole('button').textContent).toBe('Fermer');
    await act(async () => setLanguage('en'));
    expect(screen.getByRole('button').textContent).toBe('Close');
    expect(document.documentElement.lang).toBe('en');
    await act(async () => setLanguage('fr-x-qps'));
    expect(screen.getByRole('button').textContent).toBe('⟦Fermer⟧');
    expect(document.documentElement.lang).toBe('fr'); // la langue de test se lit en français
  });
});
