import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { SPACE_STORY_VIEWPOINTS } from '@pkgs/space-ui-client-ts/fixtures/space-story-viewpoint';
import { storyNameFromExport, toId } from 'storybook/internal/csf';
import {
  type StoryGlobalsMatrix,
  storyGlobalsCombinations,
  storyGlobalsMatrices,
  supportsStoryViewport,
  visualScenarios,
} from '../storybook/scenarios';

const APP_BAR = {
  id: 'screens-shell-app-bar--spaces-current',
  importPath: '../../libs/app-root-client-ts/src/app-bar-view.stories.tsx',
  tags: ['viewport-desktop'],
};

// regression: storybook-sidebar-compact-viewport
test('storybook app bar viewport matrix captures where the app bar exists', () => {
  expect(visualScenarios(APP_BAR).map(({ width }) => ({ width }))).toEqual([
    { width: 1440 },
  ]);
});

test('storybook untagged chrome retains its existing responsive coverage', () => {
  for (const id of ['screens-shell-tab-bar--spaces-current']) {
    expect([
      ...new Set(
        visualScenarios({ ...APP_BAR, id, tags: [] }).map((s) => s.width)
      ),
    ]).toEqual([390, 1440]);
  }
  expect([
    ...new Set(
      visualScenarios({
        ...APP_BAR,
        id: 'layouts-appframe--states',
        tags: [],
      }).map((s) => s.width)
    ),
  ]).toEqual([390, 1440, 768]);
});

test('storybook literal Search and Notifications headers retain desktop coverage without unsupported phone captures', () => {
  for (const name of ['search-current', 'notifications-current']) {
    expect(
      visualScenarios({
        ...APP_BAR,
        id: `screens-shell-app-bar--${name}`,
      }).map(({ width, height }) => ({ width, height }))
    ).toEqual([{ width: 1440, height: 844 }]);
  }
});

// regression: storybook-sidebar-compact-viewport
test('storybook viewport eligibility follows the production desktop boundary', () => {
  expect(
    [390, 768, 1023, 1024, 1440].map((width) =>
      supportsStoryViewport(APP_BAR, width)
    )
  ).toEqual([false, false, false, true, true]);
  expect(
    [390, 768, 1440].map((width) => supportsStoryViewport({ tags: [] }, width))
  ).toEqual([true, true, true]);
  expect(supportsStoryViewport({}, 390)).toBe(true);
});

// regression: storybook-explicit-responsive-baselines-unowned
test('storybook responsive tags own phone and desktop evidence for game components', () => {
  const stories = [
    {
      id: 'games-battleship-placement-layout--enlarged',
      slice: 'battleship-placement-layout',
    },
    {
      id: 'games-battleship-target-layout--precise',
      slice: 'battleship-target-layout',
    },
    { id: 'product-wordtileworkbench--recovery', slice: 'word-tile-workbench' },
  ];
  for (const { id, slice } of stories) {
    const story = {
      id,
      importPath: `../ui-root-client-ts/src/${slice}/${slice}.stories.tsx`,
      tags: ['viewport-responsive'],
    };
    const scenarios = visualScenarios(story);
    expect(scenarios.map(({ width }) => ({ width }))).toEqual([
      { width: 390 },
      { width: 1440 },
    ]);
    expect(
      scenarios
        .filter(({ width }) => width === 1440)
        .map(({ suffix }) => suffix)
    ).toEqual(['-1440']);
    expect(
      visualScenarios({ ...story, tags: [] }).map(({ width }) => width)
    ).toEqual([390]);
  }
});

test('storybook responsive tags compose with desktop-only eligibility without duplicate scenarios', () => {
  expect(
    visualScenarios({
      ...APP_BAR,
      tags: ['viewport-responsive', 'viewport-desktop'],
    }).map(({ width }) => width)
  ).toEqual([1440]);
  expect(
    visualScenarios({ ...APP_BAR, tags: ['viewport-responsive'] }).map(
      ({ width }) => width
    )
  ).toEqual([390, 1440]);
});

// regression: storybook-desktop-captured-at-phone-height
test('a story asking for native heights captures each width at its own viewport height', () => {
  const frame = {
    ...APP_BAR,
    id: 'screens-game-sessions-stage--your-turn',
    tags: ['viewport-native-height'],
  };
  expect(
    visualScenarios(frame).map(({ width, height }) => ({ width, height }))
  ).toEqual([
    { width: 390, height: 844 },
    { width: 1440, height: 900 },
  ]);
  expect(
    new Set(visualScenarios({ ...frame, tags: [] }).map(({ height }) => height))
  ).toEqual(new Set([844]));
});

test('stories without a globals matrix keep their scenario names', () => {
  const scenarios = visualScenarios({
    ...APP_BAR,
    id: 'screens-shell-tab-bar--spaces-current',
    tags: [],
  });
  expect(scenarios.map(({ suffix, globals }) => ({ suffix, globals }))).toEqual(
    [
      { suffix: '', globals: {} },
      { suffix: '-1440', globals: {} },
    ]
  );
});

test('globals combinations cross every value in declaration order', () => {
  expect(storyGlobalsCombinations(undefined)).toEqual([{}]);
  expect(
    storyGlobalsCombinations({ game: ['a', 'b'], role: ['x', 'y'] })
  ).toEqual([
    { game: 'a', role: 'x' },
    { game: 'a', role: 'y' },
    { game: 'b', role: 'x' },
    { game: 'b', role: 'y' },
  ]);
});

test('a globals-matrix story owns one scenario per combination and width', () => {
  const story = {
    id: 'space-in-game--screen',
    importPath:
      '../space-ui-client-ts/src/space-in-game-template/space-in-game-template.stories.tsx',
    tags: ['viewport-responsive'],
  };
  const scenarios = visualScenarios(story);
  expect(scenarios).toHaveLength(70);
  expect(new Set(scenarios.map(({ suffix }) => suffix)).size).toBe(70);
  expect(
    scenarios
      .filter(
        ({ width, globals }) =>
          width === 390 && globals['spaceGame'] === 'chess'
      )
      .map(({ suffix }) => suffix)
  ).toEqual(SPACE_STORY_VIEWPOINTS.map((viewpoint) => `-chess-${viewpoint}`));
  const hearts = scenarios.filter(
    ({ globals }) =>
      globals['spaceGame'] === 'hearts' && globals['spaceViewpoint'] === 'host'
  );
  expect(
    hearts.map(({ width, suffix, globals }) => ({
      width,
      suffix,
      globals,
    }))
  ).toEqual(
    HEARTS_WIDTHS.map(([width, size]) => ({
      width,
      suffix: `${size}-hearts-host`,
      globals: { spaceGame: 'hearts', spaceViewpoint: 'host' },
    }))
  );
  expect(
    visualScenarios({ ...story, id: 'space-choosing--screen' }).map(
      ({ suffix }) => suffix
    )
  ).toEqual(
    ['', '-1440'].flatMap((width) =>
      SPACE_STORY_VIEWPOINTS.map(
        (viewpoint) => `${width}-light-cycles-${viewpoint}`
      )
    )
  );
});

type SpaceMatrix = {
  games: readonly string[];
  viewpoints: readonly string[];
};

const HEARTS_WIDTHS: readonly (readonly [number, string])[] = [
  [390, ''],
  [1440, '-1440'],
];

function fieldOf(value: unknown, key: string): unknown {
  return typeof value === 'object' && value !== null && key in value
    ? Reflect.get(value, key)
    : undefined;
}

function isStringList(value: unknown): value is string[] {
  return (
    Array.isArray(value) && value.every((item) => typeof item === 'string')
  );
}

function spaceMatrixOf(doc: unknown): SpaceMatrix | undefined {
  const matrix = fieldOf(fieldOf(doc, 'parameters'), 'spaceMatrix');
  const games = fieldOf(matrix, 'games');
  const viewpoints = fieldOf(matrix, 'viewpoints');
  return isStringList(games) && isStringList(viewpoints)
    ? { games, viewpoints }
    : undefined;
}

function storyIdentity(meta: unknown): string | undefined {
  const id = fieldOf(meta, 'id');
  if (typeof id === 'string') return id;
  const title = fieldOf(meta, 'title');
  return typeof title === 'string' ? title : undefined;
}

async function collectSpaceMatrices(
  file: string,
  path: string,
  declared: Record<string, StoryGlobalsMatrix>
): Promise<void> {
  const loaded: unknown = await import(file);
  if (typeof loaded !== 'object' || loaded === null) return;
  const meta = fieldOf(loaded, 'default');
  for (const [name, story] of Object.entries(loaded)) {
    if (name === 'default') continue;
    const matrix = spaceMatrixOf(story) ?? spaceMatrixOf(meta);
    if (!matrix) continue;
    const id = toId(storyIdentity(meta) ?? path, storyNameFromExport(name));
    declared[id] = {
      spaceGame: matrix.games,
      spaceViewpoint: matrix.viewpoints,
    };
  }
}

async function declaredSpaceMatrices(
  root: string
): Promise<Record<string, StoryGlobalsMatrix>> {
  const declared: Record<string, StoryGlobalsMatrix> = {};
  for (const pattern of [
    'pkgs/*/src/**/*.stories.tsx',
    'libs/*/src/**/*.stories.tsx',
  ])
    for (const path of new Bun.Glob(pattern).scanSync({ cwd: root })) {
      const file = resolve(root, path);
      if (!readFileSync(file, 'utf8').includes('spaceMatrix')) continue;
      await collectSpaceMatrices(file, path, declared);
    }
  return declared;
}

test('the globals-matrix registry matches every story that declares a space matrix', async () => {
  const root = resolve(import.meta.dirname, '../../..');
  expect(await declaredSpaceMatrices(root)).toEqual(storyGlobalsMatrices);
});
