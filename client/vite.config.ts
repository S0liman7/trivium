import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import type { Plugin } from 'vite';

/** Loads the fonts of every page's title and text together with the page, so the text does not jump. */
const fontsFirst: Plugin = {
  name: 'fonts-first',
  transformIndexHtml: (_html, { bundle = {} }) =>
    Object.keys(bundle)
      .filter((file) => /barlow(-condensed-latin-600|-latin-400)-normal.*\.woff2$/.test(file))
      .map((file) => ({ tag: 'link', attrs: { rel: 'preload', as: 'font', type: 'font/woff2', href: `/${file}`, crossorigin: true }, injectTo: 'head' })),
};

export default defineConfig({
  plugins: [react(), tailwindcss(), fontsFirst],
  // Three.js is large, but it is a file of its own that only the 3D views load.
  build: { chunkSizeWarningLimit: 1000 },
  server: {
    port: 5180,
    strictPort: true, // a clear error is better than quietly moving to another address
    // Only the website's own files and its packages. Without this the server would also hand out
    // server/prisma/dev.db, with everybody's email address in it.
    fs: { allow: ['.', '../node_modules'] },
    proxy: { '/api': { target: 'http://127.0.0.1:4180', xfwd: true } },
  },
});
