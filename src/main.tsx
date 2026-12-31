import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App';
import { initLanguage } from './i18n/startup';
import './styles.css';

registerSW({ immediate: true }); // PWA : mise en cache pour jouer hors-ligne
initLanguage(); // la langue choisie (adresse, mémoire, navigateur) avant le premier affichage

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
