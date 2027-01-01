import { describe, expect, it } from 'vitest';
import index from '../../index.html?raw';
import generation from '../../generation.html?raw';
import playground from '../../playground.html?raw';
import pools from '../../pools.html?raw';
import recipes from '../../recipes.html?raw';
import manifest from '../../public/manifest.webmanifest?raw';
import reports from '../../reports.html?raw';
import privacy from '../../privacy.html?raw';
import terms from '../../terms.html?raw';
import { GAME_NAME } from './brand';

describe('the game name', () => {
  it('is the one the static pages carry', () => {
    expect(index).toContain(`<title>${GAME_NAME}</title>`);
    expect(index).toContain(`name="apple-mobile-web-app-title" content="${GAME_NAME}"`);
    for (const page of [generation, playground, pools, recipes, privacy, terms, reports]) expect(page).toContain(`<title>${GAME_NAME} · `);
  });

  it('is the one an installed app carries', () => {
    expect(JSON.parse(manifest)).toMatchObject({ name: GAME_NAME, short_name: GAME_NAME });
  });
});
