/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

/* Eight pages: the game, its privacy and terms pages, and the five admin pages (the generator playground,
   the shared recipes, Tonight's generation config, the level pools and the players' reports). The others are their own chunks, so the
   game never downloads them; the admin ones are gated by sign-in plus public.admins. */
/* The dev server has its own port (5180): the auth emails link back to it, so a
   different app on localhost:5173 (a second Supabase project) would catch the login. */
export default defineConfig({
  plugins: [react()],
  server: { port: 5180, strictPort: true },
  build: {
    rolldownOptions: {
      input: { main: 'index.html', playground: 'playground.html', generation: 'generation.html', pools: 'pools.html', recipes: 'recipes.html', privacy: 'privacy.html', terms: 'terms.html', reports: 'reports.html' },
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['src/test/setup.ts'],
    /* the game's week now reaches 40 junctions; with the clock frozen (as the determinism tests do) a generated week takes several seconds */
    testTimeout: 90_000,
    css: { modules: { classNameStrategy: 'non-scoped' } },
    include: ['src/**/*.test.{ts,tsx,js}'],
    env: { VITE_SUPABASE_URL: 'https://example.supabase.co', VITE_SUPABASE_ANON_KEY: 'test-key' },
  },
});
