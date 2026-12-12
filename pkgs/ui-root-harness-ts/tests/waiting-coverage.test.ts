import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { slashPath } from '@pkgs/os-shared-ts/slash-path';
import {
  componentModule,
  files,
  imports,
  resolveComponentImport,
  source,
} from '../scripts/storybook-source';

const ROOT = slashPath(resolve(import.meta.dirname, '../../..'));
const DRAWS_A_WAIT = /<(?:LoadingState|Spinner)\b/;
const WAITING_EXPORT =
  /^export const \w*(?:Loading|Downloading|Reading|Pending|Waiting|Opening|Saving|Sending|Creating|Uploading|Checking|Connecting|Searching|Signing|Working)/m;
const CONNECTED: ReadonlySet<string> = new Set([
  'libs/friends-client-ts/src/profile-friends-stats-view.tsx',
]);
const MAX_HOPS = 5;

const sources = new Map(
  ['pkgs', 'libs']
    .flatMap((tier) => files(resolve(ROOT, tier)))
    .filter((path) => /-client-ts\/src\/.+\.tsx$/.test(path))
    .map((path) => [path.slice(ROOT.length + 1), path] as const)
);

const pathOfModule = new Map(
  [...sources.keys()].flatMap((path) => {
    const module = componentModule(path);
    return module === null ? [] : [[module, path] as const];
  })
);

function importedPaths(path: string): readonly string[] {
  const file = sources.get(path);
  if (file === undefined) return [];
  return imports(source(file)).flatMap(({ module }) => {
    const example = module.endsWith('.example')
      ? path.replace(/[^/]+$/, `${module.split('/').at(-1) ?? ''}.tsx`)
      : undefined;
    const found =
      example ?? pathOfModule.get(resolveComponentImport(path, module));
    return found === undefined ? [] : [found];
  });
}

function shownIn(stories: readonly string[]): ReadonlySet<string> {
  const shown = new Set(stories);
  let frontier = [...stories];
  for (let hop = 0; hop < MAX_HOPS && frontier.length > 0; hop++) {
    frontier = [...new Set(frontier.flatMap(importedPaths))].filter(
      (path) => !shown.has(path)
    );
    for (const path of frontier) shown.add(path);
  }
  return shown;
}

function text(path: string): string {
  return readFileSync(resolve(ROOT, path), 'utf8');
}

function mustBeShown(path: string): boolean {
  return (
    !CONNECTED.has(path) &&
    (path.startsWith('pkgs/') || path.endsWith('-view.tsx')) &&
    DRAWS_A_WAIT.test(text(path))
  );
}

test('every component that draws a wait has a story that shows it waiting', () => {
  const shown = shownIn(
    [...sources.keys()].filter(
      (path) => path.endsWith('.stories.tsx') && WAITING_EXPORT.test(text(path))
    )
  );
  const unseen = [...pathOfModule.values()].filter(
    (path) => mustBeShown(path) && !shown.has(path)
  );
  expect(unseen).toEqual([]);
});
