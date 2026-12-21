// @ts-check
import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import tailwindcss from '@tailwindcss/vite';

// 배포 도메인이 정해지면 환경변수 SITE_URL 로 덮어쓴다.
// 예) SITE_URL=https://modumoa.com npm run build
const SITE_URL = (process.env.SITE_URL || 'https://modumoa-site.pages.dev').replace(/\/$/, '');

export default defineConfig({
  site: SITE_URL,
  output: 'static',
  trailingSlash: 'always',
  integrations: [sitemap()],
  vite: {
    plugins: [tailwindcss()],
  },
});
