import { fn } from 'storybook/test';
import type {
  CatalogueLoadCopy,
  CatalogueLoadJob,
} from './catalogue-load-client';
import type { CatalogueLoadScreenViewProps } from './catalogue-load-screen-view';
import type { CatalogueSourceView } from './catalogue-load-view';

export const STORY_LOAD_COPY: CatalogueLoadCopy = {
  title: () => 'Load chess puzzles',
  subtitle: () =>
    'Upload a missing Lichess file, then load its puzzles into this environment.',
  sourceName: 'Lichess file',
  fileLabel: () => 'Lichess puzzle database',
  fileAccept: '.csv,.csv.zst,.zst,text/csv',
  fileHint: () => 'Choose a .csv or .csv.zst file.',
};

const FILE = 'lichess_db_puzzle.csv.zst';

export const STORY_SOURCE_SAVED: CatalogueSourceView = {
  status: 'saved',
  filename: FILE,
  chosen: null,
  checkError: null,
  saveError: null,
  upload: null,
};

export const STORY_SOURCE_MISSING: CatalogueSourceView = {
  ...STORY_SOURCE_SAVED,
  status: 'missing',
  filename: null,
};

export const STORY_SOURCE_CHOSEN: CatalogueSourceView = {
  ...STORY_SOURCE_MISSING,
  status: 'chosen',
  chosen: FILE,
};

export const STORY_SOURCE_UPLOADING: CatalogueSourceView = {
  ...STORY_SOURCE_CHOSEN,
  status: 'uploading',
  upload: {
    progress: 0.42,
    sentBytes: 42_000_000,
    totalBytes: 100_000_000,
    stoppable: true,
  },
};

export const STORY_LOAD_JOB: CatalogueLoadJob = {
  status: 'adding',
  source: FILE,
  progress: 13 / 40,
  processed: 1_250_000,
  added: 1_198_400,
  updated: 48_210,
  broken: 12,
  duplicates: 3_378,
  error: null,
  updatedAt: '2023-11-14T22:10:00.000Z',
  finishedAt: null,
};

export const STORY_LOAD_ARGS = {
  frame: {
    kind: 'routed',
    parent: { name: 'Puzzle catalogues', href: '/admin/puzzles' },
    onBack: fn(),
  },
  copy: STORY_LOAD_COPY,
  stage: 'ready',
  place: { screen: 'load' },
  onOpen: fn(),
  link: 'live',
  pool: 1_246_610,
  job: null,
  source: STORY_SOURCE_SAVED,
  onSelectFile: fn(),
  onSave: fn(async () => undefined),
  onRecheck: fn(),
  onStart: fn(async () => undefined),
  onStop: fn(async () => undefined),
} satisfies CatalogueLoadScreenViewProps;
