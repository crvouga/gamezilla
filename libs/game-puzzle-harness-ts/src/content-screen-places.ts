import { Handles } from '@libs/test-ids-shared-ts/handles';
import { fireEvent } from '@solidjs/testing-library';

export type ContentScreen = {
  queryByTestId(id: string): HTMLElement | null;
  getByTestId(id: string): HTMLElement;
};

export type ContentScreenWait = (ready: () => boolean) => Promise<void>;

export type ContentScreenSection = 'play' | 'build' | 'history';

const SECTION_CHOICE: Record<ContentScreenSection, string> = {
  play: Handles.gameChoice('puzzle-library'),
  build: Handles.gameChoice('puzzle-build'),
  history: Handles.gameChoice('puzzle-history'),
};

const SECTION_HOME: Record<ContentScreenSection, string> = {
  play: 'content-play-packs',
  build: 'content-library-mine',
  history: 'content-library-history',
};

type Place = {
  readonly home: string;
  readonly row: string;
  readonly mark: string;
};

const BUILDER_HOME = 'content-author-stage';
const ATTEMPT_HOME = 'content-open-progress';

const PLACES = {
  playtests: {
    home: SECTION_HOME.build,
    row: 'content-library-tab-playtests',
    mark: 'content-library-playtests',
  },
  details: {
    home: BUILDER_HOME,
    row: 'content-author-open-details',
    mark: 'content-author-details',
  },
  board: {
    home: BUILDER_HOME,
    row: BUILDER_HOME,
    mark: BUILDER_HOME,
  },
  preview: {
    home: BUILDER_HOME,
    row: 'content-preview',
    mark: 'content-author-preview',
  },
  publish: {
    home: BUILDER_HOME,
    row: 'content-open-publish',
    mark: 'content-author-publish',
  },
  copies: {
    home: BUILDER_HOME,
    row: 'content-open-copies',
    mark: 'content-author-copies',
  },
  progress: {
    home: ATTEMPT_HOME,
    row: 'content-open-progress',
    mark: 'content-attempt-progress',
  },
} as const satisfies Record<string, Place>;

export type ContentScreenPlace = keyof typeof PLACES;

export type ContentScreenStage = 'builder' | 'attempt';

const HOMES: Record<ContentScreenStage, string> = {
  builder: BUILDER_HOME,
  attempt: ATTEMPT_HOME,
};

const shows = (view: ContentScreen, id: string): boolean =>
  view.queryByTestId(id) !== null;

function enabled(view: ContentScreen, id: string): boolean {
  const control = view.queryByTestId(id);
  return (
    control !== null && !control.matches(':disabled, [aria-disabled="true"]')
  );
}

export function pressContentBack(view: ContentScreen): void {
  fireEvent.click(view.getByTestId(Handles.navBack));
}

export async function showContentHome(
  wait: ContentScreenWait,
  view: ContentScreen,
  stage: ContentScreenStage
): Promise<void> {
  const home = HOMES[stage];
  for (let steps = 0; steps < 3 && !shows(view, home); steps += 1)
    pressContentBack(view);
  await wait(() => shows(view, home));
}

const SETTLED = [
  'content-library',
  'content-author',
  'content-attempt',
  'content-edition',
] as const;

function stepToSection(
  view: ContentScreen,
  section: ContentScreenSection
): boolean {
  if (shows(view, SECTION_HOME[section])) return true;
  if (shows(view, SECTION_CHOICE[section])) {
    fireEvent.click(view.getByTestId(SECTION_CHOICE[section]));
    return shows(view, SECTION_HOME[section]);
  }
  if (SETTLED.some((root) => shows(view, root)) && shows(view, Handles.navBack))
    pressContentBack(view);
  return false;
}

export async function openContentSection(
  wait: ContentScreenWait,
  view: ContentScreen,
  section: ContentScreenSection
): Promise<void> {
  await wait(() => stepToSection(view, section));
}

export async function openContentPlace(
  wait: ContentScreenWait,
  view: ContentScreen,
  place: ContentScreenPlace
): Promise<void> {
  const { home, row, mark } = PLACES[place];
  if (home === SECTION_HOME.build)
    await openContentSection(wait, view, 'build');
  const stage = Object.values(PLACES)
    .filter((entry) => entry.home === home)
    .map((entry) => entry.mark);
  await wait(
    () => shows(view, home) || stage.some((other) => shows(view, other))
  );
  if (shows(view, mark)) return;
  for (let steps = 0; steps < 3 && !shows(view, home); steps += 1)
    pressContentBack(view);
  if (row === mark) {
    await wait(() => shows(view, mark));
    return;
  }
  await wait(() => enabled(view, row));
  fireEvent.click(view.getByTestId(row));
  await wait(() => shows(view, mark));
}

export function contentPlaceOffered(
  view: ContentScreen,
  place: ContentScreenPlace
): boolean | null {
  return shows(view, PLACES[place].row)
    ? enabled(view, PLACES[place].row)
    : null;
}

function listsOf(
  entry: string
): readonly (readonly [ContentScreenSection, ContentScreenPlace | null])[] {
  if (/^content-(draft-|create-|library-tab-playtests$)/.test(entry))
    return [['build', null]];
  if (entry.startsWith('content-attempt-'))
    return [
      ['history', null],
      ['build', 'playtests'],
    ];
  return [['play', null]];
}

function stepToList(
  view: ContentScreen,
  [section, place]: readonly [ContentScreenSection, ContentScreenPlace | null]
): boolean {
  if (place !== null && shows(view, PLACES[place].mark)) return true;
  if (!stepToSection(view, section)) return false;
  if (place === null) return true;
  if (enabled(view, PLACES[place].row))
    fireEvent.click(view.getByTestId(PLACES[place].row));
  return shows(view, PLACES[place].mark);
}

export async function showLibraryEntry(
  wait: ContentScreenWait,
  view: ContentScreen,
  entry: string
): Promise<void> {
  const lists = listsOf(entry);
  let at = 0;
  await wait(() => {
    if (shows(view, entry)) return true;
    const list = lists[at % lists.length];
    if (list === undefined || !stepToList(view, list)) return false;
    if (shows(view, entry)) return true;
    at += 1;
    return false;
  });
}

export async function openLibraryEntry(
  wait: ContentScreenWait,
  view: ContentScreen,
  entry: string
): Promise<void> {
  await showLibraryEntry(wait, view, entry);
  fireEvent.click(view.getByTestId(entry));
}
