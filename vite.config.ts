import { configDefaults, defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  base: './',
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg'],
      manifest: {
        name: 'SteamRTS',
        short_name: 'SteamRTS',
        lang: 'fr',
        // Un manifeste est unique (il ne suit pas la langue choisie en jeu) : la description est donnée dans les deux langues.
        description: 'Jeu de gestion steampunk jouable au clavier et à l\'audio. Steampunk strategy game playable with keyboard and audio.',
        theme_color: '#9a5b13',
        background_color: '#17140f',
        display: 'standalone',
        start_url: '.',
        icons: [
          { src: 'pwa-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'pwa-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      // Les sons (public/sounds) sont mis en cache pour le jeu hors-ligne.
      workbox: { globPatterns: ['**/*.{js,css,html,svg,png,ogg,mp3}'] },
    }),
  ],
  test: {
    environment: 'node',
    setupFiles: ['./src/test/setup.ts'],
    exclude: [...configDefaults.exclude, 'tools/files/**'],
  },
});
