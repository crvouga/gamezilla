import { Handles } from '@libs/test-ids-shared-ts/handles';
import { fireEvent } from '@solidjs/testing-library';

/** What a mounted content screen offers a driver: lookups by handle. */
export type ContentScreen = {
  queryByTestId(id: string): HTMLElement | null;
  getByTestId(id: string): HTMLElement;
};

/** Waits until `ready` holds, as the harness that mounted the screen waits. */
export type ContentScreenWait = (ready: () => boolean) => Promise<void>;

/** One of the game's puzzle choices, by the handle of its menu choice. */
export type ContentScreenSection = 'play' | 'build' | 'history';

const SECTION_CHOICE: Record<ContentScreenSection, string> = {
  play: Handles.gameChoice('puzzle-library'),
  build: Handles.gameChoice('puzzle-build'),
  history: Handles.gameChoice('puzzle-history'),
};

/** A section's own list, by a handle only it has. */
const SECTION_HOME: Record<ContentScreenSection, string> = {
  play: 'content-play-packs',
  build: 'content-library-mine',
  history: 'content-library-history',
};

type Place = {
  /** The stage's home handle: its presence says the stage is on its home. */
  readonly home: string;
  /** The home's control (or the stage's one control onward) that opens the place. */
  readonly row: string;
  /** A handle only the place itself has. */
  readonly mark: string;
};

const BUILDER_HOME = 'content-author-stage';
const ATTEMPT_HOME = 'content-open-progress';

/** The small screens of the puzzle template a driver can ask for. */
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

/** A stage of the template, by the home it opens on. */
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

/** Press the host's Back, as a person does to return from a small screen. */
export function pressContentBack(view: ContentScreen): void {
  fireEvent.click(view.getByTestId(Handles.navBack));
}

/**
 * Return to the home of what is open (the builder's board, the attempt's
 * board), by Back, as a person does: a driver that read or acted on
 * another small screen leaves the device where it found it.
 */
export async function showContentHome(
  wait: ContentScreenWait,
  view: ContentScreen,
  stage: ContentScreenStage
): Promise<void> {
  const home = HOMES[stage];
  // A previewed pack puzzle is two steps from the board.
  for (let steps = 0; steps < 3 && !shows(view, home); steps += 1)
    pressContentBack(view);
  await wait(() => shows(view, home));
}

/** The roots of the template's screens, once each has drawn. */
const SETTLED = [
  'content-library',
  'content-author',
  'content-attempt',
  'content-edition',
] as const;

/**
 * One step toward `section`'s list, as a person does: its choice from the
 * game's choices, else Back toward them. `true` once the list shows.
 */
function stepToSection(
  view: ContentScreen,
  section: ContentScreenSection
): boolean {
  if (shows(view, SECTION_HOME[section])) return true;
  if (shows(view, SECTION_CHOICE[section])) {
    fireEvent.click(view.getByTestId(SECTION_CHOICE[section]));
    return shows(view, SECTION_HOME[section]);
  }
  // Back only from a screen that has settled; one still loading is waited for.
  if (SETTLED.some((root) => shows(view, root)) && shows(view, Handles.navBack))
    pressContentBack(view);
  return false;
}

/**
 * Open one of the game's puzzle choices the way a person does: Back to the
 * game's choices, then the choice. Nothing happens when its list shows.
 */
export async function openContentSection(
  wait: ContentScreenWait,
  view: ContentScreen,
  section: ContentScreenSection
): Promise<void> {
  await wait(() => stepToSection(view, section));
}

/**
 * Open one of the template's small screens the way a person does: from its
 * stage's home, by its control; from another small screen of the same
 * stage, Back to the home first. Waits for the stage itself (a builder, an
 * attempt, a section's list) to be there.
 */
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
  // The stage is open once its home or any of its small screens shows.
  await wait(
    () => shows(view, home) || stage.some((other) => shows(view, other))
  );
  if (shows(view, mark)) return;
  for (let steps = 0; steps < 3 && !shows(view, home); steps += 1)
    pressContentBack(view);
  // The board is the builder's home itself.
  if (row === mark) {
    await wait(() => shows(view, mark));
    return;
  }
  await wait(() => enabled(view, row));
  fireEvent.click(view.getByTestId(row));
  await wait(() => shows(view, mark));
}

/** Whether a stage's home offers a way into `place` (`null`: it shows none). */
export function contentPlaceOffered(
  view: ContentScreen,
  place: ContentScreenPlace
): boolean | null {
  return shows(view, PLACES[place].row)
    ? enabled(view, PLACES[place].row)
    : null;
}

/**
 * The lists that may hold a row, by the row's handle, most likely first: a
 * pack or a published puzzle Play's, a draft Build's, a saved attempt
 * History's or, a playtest, Build's playtests.
 */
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

/** One step toward a list: its section, then the list's own row. */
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

/**
 * Bring a row of a section's list into view: open the list that may hold
 * it, trying the next one while it is not there, and wait until the row
 * has arrived.
 */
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
    // Not on this list (yet): look on the next one, then come back.
    at += 1;
    return false;
  });
}

/** Open a row of a section's list: bring it into view, then press it. */
export async function openLibraryEntry(
  wait: ContentScreenWait,
  view: ContentScreen,
  entry: string
): Promise<void> {
  await showLibraryEntry(wait, view, entry);
  fireEvent.click(view.getByTestId(entry));
}
