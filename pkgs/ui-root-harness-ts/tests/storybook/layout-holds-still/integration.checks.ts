import { readFileSync } from 'node:fs';
import { observeLayoutShifts } from '@pkgs/assert-root-shared-ts/layout-shift';
import { expect, type Page, test } from '@playwright/test';
import { KNOWN_DESKTOP_SHIFTS } from '../../../storybook/known-shifts';
import { waitingStories } from '../../../storybook/waiting-stories';
import { readStoryIndex } from '../story-index';

type Jumps = Readonly<Record<string, readonly string[]>>;
type Outcome = {
  readonly into: string;
  readonly moved: readonly string[] | null;
};

const SETTLE_MS = 120;

test.use({ trace: 'off', video: 'off' });

const index = readStoryIndex(
  new URL('../../../.cache/storybook/index.json', import.meta.url)
);

function isJumps(value: unknown): value is Jumps {
  return (
    typeof value === 'object' &&
    value !== null &&
    Object.values(value).every(
      (into) =>
        Array.isArray(into) && into.every((id) => typeof id === 'string')
    )
  );
}

function knownJumps(): Jumps {
  const parsed: unknown = JSON.parse(
    readFileSync(new URL('./known-jumps.json', import.meta.url), 'utf8')
  );
  if (!isJumps(parsed)) throw new Error('known-jumps.json is malformed');
  return parsed;
}

const known = knownJumps();

async function loadStories(
  page: Page,
  ids: readonly string[]
): Promise<readonly string[]> {
  return page.evaluate(async (storyIds) => {
    const get = (value: unknown, key: string): unknown =>
      typeof value === 'object' && value !== null
        ? Reflect.get(value, key)
        : undefined;
    const store = get(
      Reflect.get(window, '__STORYBOOK_PREVIEW__'),
      'storyStoreValue'
    );
    const load = get(store, 'loadStory');
    if (typeof load !== 'function') throw new Error('Storybook has no store');
    const args: Record<string, unknown> = {};
    const renders: string[] = [];
    for (const storyId of storyIds) {
      const story: unknown = await Reflect.apply(load, store, [{ storyId }]);
      args[storyId] = get(story, 'initialArgs');
      renders.push(String(get(story, 'originalStoryFn')));
    }
    Reflect.set(window, '__storyArgs', args);
    return renders;
  }, ids);
}

async function showArgs(
  page: Page,
  args: { readonly story: string; readonly of: string; readonly clear: string }
): Promise<void> {
  await page.evaluate(({ story, of, clear }) => {
    const isRecord = (value: unknown): value is Record<string, unknown> =>
      typeof value === 'object' && value !== null;
    const global = (name: string): Record<string, unknown> => {
      const value: unknown = Reflect.get(window, name);
      if (!isRecord(value)) throw new Error(`Storybook has no ${name}`);
      return value;
    };
    const all = global('__storyArgs');
    const argsOf = (id: string): Record<string, unknown> => {
      const args = all[id];
      return isRecord(args) ? args : {};
    };
    const cleared = Object.keys(argsOf(clear)).map(
      (key) => [key, undefined] as const
    );
    const channel = global('__STORYBOOK_ADDONS_CHANNEL__');
    const emit = channel['emit'];
    if (typeof emit !== 'function') throw new Error('Storybook has no channel');
    Reflect.apply(emit, channel, [
      'updateStoryArgs',
      {
        storyId: story,
        updatedArgs: { ...Object.fromEntries(cleared), ...argsOf(of) },
      },
    ]);
  }, args);
  await page.waitForTimeout(SETTLE_MS);
}

async function takeShifts(page: Page): Promise<readonly string[]> {
  return page.evaluate(() => {
    const shifts: unknown = Reflect.get(window, '__layoutShifts');
    if (!Array.isArray(shifts)) throw new Error('No layout shift observer');
    return shifts.splice(0).map(String);
  });
}

async function settle(
  page: Page,
  from: string,
  targets: readonly string[]
): Promise<readonly Outcome[]> {
  const [waitingRender, ...renders] = await loadStories(page, [
    from,
    ...targets,
  ]);
  const outcomes: Outcome[] = [];
  for (const [at, into] of targets.entries()) {
    if (renders[at] !== waitingRender) continue;
    await showArgs(page, { story: from, of: from, clear: into });
    await takeShifts(page);
    await showArgs(page, { story: from, of: into, clear: from });
    const moved = await takeShifts(page);
    outcomes.push({ into, moved: moved.length === 0 ? null : moved });
  }
  return outcomes;
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(
    `window.__layoutShifts = [];
     (${observeLayoutShifts.toString()})((shift) => window.__layoutShifts.push(shift.moved.join('; ')));`
  );
});

const waiting = waitingStories(Object.values(index.entries));

for (const story of waiting) {
  test(`storybook integration: layout holds still ${story.id}`, async ({
    page,
  }) => {
    test.setTimeout(10_000 + story.settlesInto.length * SETTLE_MS * 4);
    await page.goto(`/iframe.html?id=${story.id}&viewMode=story`);
    await expect(page.locator('#storybook-root')).toHaveAttribute(
      'data-story-ready',
      'true'
    );
    const outcomes = await settle(page, story.id, story.settlesInto);
    const moved = outcomes.filter((outcome) => outcome.moved !== null);
    const allowed = known[story.id] ?? [];
    const detail = moved
      .filter((outcome) => !allowed.includes(outcome.into))
      .map(
        (outcome) => `${outcome.into}\n  ${(outcome.moved ?? []).join('\n  ')}`
      )
      .join('\n');
    expect(
      moved.map((outcome) => outcome.into),
      `${story.id} must settle without moving anything. Moved:\n${detail}\nFix it, or if a listed jump is fixed, remove it from known-jumps.json.`
    ).toEqual(allowed);
  });
}

test('storybook integration: layout holds still known jumps are all real stories', () => {
  const ids = new Set(waiting.map((story) => story.id));
  expect(Object.keys(known).filter((id) => !ids.has(id))).toEqual([]);
});

test('storybook integration: layout holds still known shifts are all real stories', () => {
  const ids = [...KNOWN_DESKTOP_SHIFTS];
  expect(ids.filter((id) => index.entries[id] === undefined)).toEqual([]);
});
