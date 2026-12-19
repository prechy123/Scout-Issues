import { defineConfig } from 'astro/config';

// GitHub Pages serves from /<repo-name>; Vercel serves from /.
// pages.yml sets ASTRO_BASE=/<repo-name> and ASTRO_SITE=https://<owner>.github.io
export default defineConfig({
  site: process.env.ASTRO_SITE ?? 'https://prechy123.github.io',
  base: process.env.ASTRO_BASE ?? '/',
  trailingSlash: 'ignore',
});
