import { defineConfig } from 'astro/config';
import angular from '@analogjs/astro-angular';
import vercel from '@astrojs/vercel';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  output: 'static',
  adapter: vercel(),
  integrations: [angular()],
  vite: {
    plugins: [tailwindcss()],
  },
});
