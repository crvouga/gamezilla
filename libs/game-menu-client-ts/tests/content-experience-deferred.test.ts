import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';

const menuChoices = readFileSync(
  new URL('../src/game-menu-choices.tsx', import.meta.url),
  'utf8'
);

// regression: game-menu-deferred-chunk
test('puzzle pack screens load apart from the game menu', () => {
  expect(menuChoices).not.toMatch(
    /import\s*\{[^}]*ContentExperience[^}]*\}\s*from\s*['"]@libs\/game-puzzle-client-ts\/content-experience['"]/
  );
  expect(menuChoices).toContain(
    "import('@libs/game-puzzle-client-ts/content-experience')"
  );
  expect(menuChoices).toContain('deferredComponent(');
});
