import { defineConfig } from 'astro/config';

// Deployed to GitHub Pages at https://<owner>.github.io/<repo-name>/.
// pages.yml sets ASTRO_BASE=/<repo-name> and ASTRO_SITE=https://<owner>.github.io;
// locally (`pnpm site:dev`) the site is served from /.
export default defineConfig({
  site: process.env.ASTRO_SITE ?? 'https://prechy123.github.io',
  base: process.env.ASTRO_BASE ?? '/',
  trailingSlash: 'ignore',
});
