import { defineConfig } from 'astro/config';

// GitHub Pages serves from /scoutissues; Vercel serves from /.
// pages.yml sets ASTRO_BASE=/scoutissues and ASTRO_SITE=https://prechy123.github.io
export default defineConfig({
  site: process.env.ASTRO_SITE ?? 'https://prechy123.github.io',
  base: process.env.ASTRO_BASE ?? '/',
  trailingSlash: 'ignore',
});
