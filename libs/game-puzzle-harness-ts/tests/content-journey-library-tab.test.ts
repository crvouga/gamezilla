import { expect, test } from 'bun:test';
import {
  contentPlaceOf,
  contentSectionOf,
  contentTap,
  leaveContentStage,
} from '@libs/game-puzzle-harness-ts/content-journey-device';
import { journeyScreensDriver } from './journey-screens-driver';

const DRAFT = 'content-draft-ffcf8f02-68a8-421c-a9b8-f92873bbaa61';

const PLAY = 'game-choice-puzzle-library';
const BUILD = 'game-choice-puzzle-build';

const SCREENS = {
  choices: ['game-choices', PLAY, BUILD],
  packs: ['content-library', 'content-play-packs', 'content-bundled-b1'],
  creations: [
    'content-library',
    'content-library-mine',
    'content-create-puzzle',
    DRAFT,
  ],
  board: [
    'content-author',
    'content-author-stage',
    'content-pack-order',
    'content-open-publish',
    'content-draft-save-status',
  ],
  publish: [
    'content-author',
    'content-author-publish',
    'content-validate',
    'content-draft-save-status',
  ],
} as const;

const LEADS = {
  [`choices:${PLAY}`]: 'packs',
  [`choices:${BUILD}`]: 'creations',
  'packs:nav-back': 'choices',
  'creations:nav-back': 'choices',
  [`creations:${DRAFT}`]: 'board',
  'board:content-open-publish': 'publish',
  'board:nav-back': 'creations',
  'publish:nav-back': 'board',
  'board:content-pack-order': 'board',
};

// regression: numberlink-draft-hidden-library-tab — the draft was pressed
// while its list was hidden. Drafts are under Build puzzles, a choice of
// its own: the journey opens it from the game's choices, then the draft.
test('opens Build puzzles from the game choices before the draft listed there', async () => {
  const device = journeyScreensDriver({
    start: 'choices',
    screens: SCREENS,
    leads: LEADS,
  });
  await contentTap({ ui: device.ui, timeoutMs: 100 }, DRAFT);
  expect(device.taps).toEqual([BUILD, DRAFT]);
  expect(device.screen()).toBe('board');
});

test('from Play puzzles, the journey goes Back to the choices before opening Build', async () => {
  const device = journeyScreensDriver({
    start: 'packs',
    screens: SCREENS,
    leads: LEADS,
  });
  await contentTap({ ui: device.ui, timeoutMs: 100 }, DRAFT);
  expect(device.taps).toEqual(['nav-back', BUILD, DRAFT]);
});

test('a builder control on another screen is reached by Back to the board, and leaving returns to Build', async () => {
  const device = journeyScreensDriver({
    start: 'publish',
    screens: SCREENS,
    leads: LEADS,
  });
  await contentTap({ ui: device.ui, timeoutMs: 100 }, 'content-pack-order');
  expect(device.taps).toEqual(['nav-back', 'content-pack-order']);
  await leaveContentStage({ ui: device.ui, timeoutMs: 100 });
  expect(device.taps.slice(2)).toEqual(['nav-back']);
  expect(device.screen()).toBe('creations');
});

test('each control is held by one small screen or section; shell and home controls by none', () => {
  const held = (id: string) => contentPlaceOf(id);
  const section = (id: string) => contentSectionOf(id);
  expect(section('content-published-r1')).toBe('play');
  expect(section('content-more-published')).toBe('play');
  expect(section('content-bundled-b1')).toBe('play');
  expect(section('content-draft-d1')).toBe('build');
  expect(section('content-create-pack')).toBe('build');
  expect(section('content-attempt-a1')).toBe('history');
  expect(section('content-draft-save-status')).toBeNull();
  expect(held('content-title')).toBe('details');
  expect(held('content-pack-item-p1')).toBe('board');
  expect(held('content-undo-draft-edit')).toBe('board');
  expect(held('content-preview-puzzle-p1')).toBe('preview');
  expect(held('content-validate')).toBe('publish');
  expect(held('content-start-playtest')).toBe('publish');
  expect(held('content-use-copy-c1')).toBe('copies');
  expect(held('content-attempt-complete')).toBe('progress');
  expect(held('content-next-puzzle')).toBe('progress');
  expect(held('content-position-p1')).toBe('progress');
  for (const everywhere of [
    'content-draft-save-status',
    'content-position-save-status',
    'content-attempt-rules-changed',
    'content-withdraw-confirm',
    'content-author',
    'content-attempt',
    'content-preview',
    'content-restart',
    'content-pack-next',
    'content-pack-puzzle-r1',
    'content-published-r1',
    'content-draft-d1',
    'numberlink-board-cell-1',
  ])
    expect(held(everywhere)).toBeNull();
});
