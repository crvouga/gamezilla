import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function field(value: unknown, key: string): unknown {
  return isRecord(value) ? value[key] : undefined;
}

function componentsOf(text: string): Record<string, unknown> {
  const components = field(JSON.parse(text), 'components');
  if (!isRecord(components)) throw new Error('manifest has no components');
  return components;
}

function storiesOf(component: unknown): unknown[] {
  const stories = field(component, 'stories');
  return Array.isArray(stories) ? stories : [];
}

// regression: board-story-manifest-authoring
test('board interaction stories expose usable generated contracts', () => {
  const components = componentsOf(
    readFileSync(
      new URL('../.cache/storybook/manifests/components.json', import.meta.url),
      'utf8'
    )
  );
  for (const [family, names] of [
    // regression: catalog-lesson-story-manifest
    ['screens-game-home-how-to-play', ['first-move', 'place-a-wall']],
    ['screens-game-home', ['open-how-to-play']],
    [
      'screens-games-battleship-board',
      ['fire-a-shot', 'hit-a-ship', 'sink-a-ship', 'sink-the-fleet'],
    ],
    [
      'screens-games-light-cycles-stage',
      [
        'steer-up',
        'duel-steering',
        'quad-steering',
        'shared-keyboard',
        'shared-swipe',
      ],
    ],
  ] as const) {
    const component = components[family];
    expect(field(component, 'error')).toBeUndefined();
    for (const name of names) {
      const story = storiesOf(component).find(
        (entry) => field(entry, 'id') === `${family}--${name}`
      );
      expect(story).toBeDefined();
      expect(field(story, 'error')).toBeUndefined();
    }
  }
});
