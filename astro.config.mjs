import { randomUUID } from 'node:crypto';
import { defineConfig } from 'astro/config';
import react from '@astrojs/react';

export default defineConfig({
  output: 'static',
  devToolbar: { enabled: false },
  trailingSlash: 'always',
  integrations: [react()],
  vite: {
    define: { 'import.meta.env.PUBLIC_SITE_BUILD': JSON.stringify(randomUUID()) },
    server: {
      proxy: {
        '/api/games/': { target: 'https://microservicio-render.onrender.com', changeOrigin: true },
      },
    },
    build: {
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [{ name: 'firebase-auth', test: /\/node_modules\/@firebase\/auth\// }],
          },
        },
      },
    },
  },
});
