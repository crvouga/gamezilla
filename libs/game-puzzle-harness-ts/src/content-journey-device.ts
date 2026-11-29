import { Handles } from '@libs/test-ids-shared-ts/handles';
import type { Driver } from '@pkgs/ui-testing-root-shared-ts/driver';

export type ContentJourneyDevice = { ui: Driver; timeoutMs: number };
export type PublishedJourneyContent = {
  documentId: string;
  revisionId: string;
  title: string;
};
export type ContentJourneyBoard = {
  edit(device: ContentJourneyDevice): Promise<void>;
  preview(device: ContentJourneyDevice): Promise<void>;
  solve(device: ContentJourneyDevice): Promise<void>;
};

type Place = {
  /** The stage's root: every one of its small screens carries it. */
  readonly root: string;
  /** The stage's home handle: visible while the stage is on its home. */
  readonly home: string;
  /** The home's control (or the stage's one control onward) that opens the place. */
  readonly row: string;
  /** A handle only the place itself has. */
  readonly mark: string;
  /** The stage's save line and what it says once nothing is left to save. */
  readonly saved?: readonly [id: string, text: string];
};

/** One of the game's puzzle choices: playing, building, or looking back. */
export type ContentJourneySection = 'play' | 'build' | 'history';

/** Each section's menu choice and its own list, by their handles. */
const SECTIONS: Record<
  ContentJourneySection,
  { readonly choice: string; readonly mark: string }
> = {
  play: {
    choice: Handles.gameChoice('puzzle-library'),
    mark: 'content-play-packs',
  },
  build: {
    choice: Handles.gameChoice('puzzle-build'),
    mark: 'content-library-mine',
  },
  history: {
    choice: Handles.gameChoice('puzzle-history'),
    mark: 'content-library-history',
  },
};

const LIBRARY = {
  root: 'content-library',
  home: SECTIONS.build.mark,
};
const BUILDER = {
  root: 'content-author',
  home: 'content-author-stage',
  saved: ['content-draft-save-status', 'Saved on this device.'],
} as const;
const ATTEMPT = {
  root: 'content-attempt',
  home: 'content-open-progress',
  saved: ['content-position-save-status', 'Progress saved on this device.'],
} as const;

/** The small screens of the puzzle template a journey can ask for. */
const PLACES = {
  playtests: {
    ...LIBRARY,
    row: 'content-library-tab-playtests',
    mark: 'content-library-playtests',
  },
  details: {
    ...BUILDER,
    row: 'content-author-open-details',
    mark: 'content-author-details',
  },
  board: {
    ...BUILDER,
    row: BUILDER.home,
    mark: BUILDER.home,
  },
  preview: {
    ...BUILDER,
    row: 'content-preview',
    mark: 'content-author-preview',
  },
  publish: {
    ...BUILDER,
    row: 'content-open-publish',
    mark: 'content-author-publish',
  },
  copies: {
    ...BUILDER,
    row: 'content-open-copies',
    mark: 'content-author-copies',
  },
  progress: {
    ...ATTEMPT,
    row: 'content-open-progress',
    mark: 'content-attempt-progress',
  },
} as const satisfies Record<string, Place>;

export type ContentJourneyPlace = keyof typeof PLACES;

/**
 * The small screen that holds a control, by the control's handle; `null`
 * for a control every screen of its stage has (the save line, a confirm
 * dialog), one a hub holds, or one that is no content control at all (a
 * game's own board).
 */
const HELD: readonly (readonly [RegExp, ContentJourneyPlace])[] = [
  [/^content-(title|description|difficulty|details-done)$/, 'details'],
  [
    /^content-(add-puzzle-|pack-item-|create-in-pack$|open-pack-puzzle$|pack-order$|pack-menu$|pack-up$|pack-down$|pack-remove$|undo-draft-edit$|redo-draft-edit$)/,
    'board',
  ],
  [/^content-preview-puzzle-/, 'preview'],
  [
    /^content-(validate|publish|validation-passed|validation-step|publication-status|publication-steps|publication-pending|start-playtest|open-playtest|withdraw|proof)$/,
    'publish',
  ],
  [/^content-use-copy-(?!confirm$|dismiss$)/, 'copies'],
  [
    /^content-(attempt-complete|attempt-solved-before|next-puzzle|return-pack|return-builder)$/,
    'progress',
  ],
  [/^content-position-(?!save-status$|confirm$|dismiss$)/, 'progress'],
];

/** The section whose list holds a row, by the row's handle. */
const SECTION_HELD: readonly (readonly [RegExp, ContentJourneySection])[] = [
  [/^content-(published-|more-published$|bundled-)/, 'play'],
  [/^content-(draft-(?!save-status$)|create-puzzle$|create-pack$)/, 'build'],
  [/^content-library-tab-playtests$/, 'build'],
  [/^content-attempt-(?!rules-changed$|complete$|solved-before$)/, 'history'],
];

export function contentSectionOf(id: string): ContentJourneySection | null {
  return SECTION_HELD.find(([shape]) => shape.test(id))?.[1] ?? null;
}

export function contentPlaceOf(id: string): ContentJourneyPlace | null {
  return HELD.find(([shape]) => shape.test(id))?.[1] ?? null;
}

type Stage = {
  readonly root: string;
  readonly home: string;
  /** The stage's save line and what it says once nothing is left to save. */
  readonly saved?: readonly [id: string, text: string];
};

/**
 * Before Back, a person lets the save in flight settle: the host's Back
 * asks before interrupting one.
 */
async function waitUntilSaved(
  device: ContentJourneyDevice,
  stage: Stage
): Promise<void> {
  if (stage.saved === undefined) return;
  const [id, text] = stage.saved;
  await device.ui.get(id).expect.text(text, { ...device, exact: false });
}

/** The home (a builder's or an attempt's board) that holds a control, by its handle. */
const HUB_HELD: readonly (readonly [RegExp, Stage])[] = [
  [
    /^content-(author-open-details|author-next|author-leave|open-waiting|preview|open-publish|open-copies|view-publication)$/,
    BUILDER,
  ],
  [
    /^content-(undo|redo|restart|open-restart|open-progress|board-next-puzzle)$/,
    ATTEMPT,
  ],
];

/** Back until `stage`'s hub shows; nothing happens when it already does. */
async function showHub(
  device: ContentJourneyDevice,
  stage: Stage
): Promise<void> {
  const ui = device.ui;
  // A previewed pack puzzle is two steps from the hub.
  for (let steps = 0; steps < 3; steps += 1) {
    if (await ui.get(stage.home).isVisible()) return;
    await waitUntilSaved(device, stage);
    await ui.get(Handles.navBack).tap(device);
    await ui.get(stage.root).expect.visible(device);
  }
  await ui.get(stage.home).expect.visible(device);
}

/** The roots of the template's screens, once each has drawn. */
const SETTLED = [
  'content-library',
  'content-author',
  'content-attempt',
  'content-edition',
];

/** Back toward the game's choices is at most this many steps from anywhere. */
const SECTION_STEPS = 8;

/**
 * Open one of the game's puzzle choices the way a person does: Back until
 * the game's choices show (letting a save in flight settle first), then the
 * choice. Nothing happens when its list already shows.
 */
export async function openContentSection(
  device: ContentJourneyDevice,
  section: ContentJourneySection
): Promise<void> {
  const ui = device.ui;
  const { choice, mark } = SECTIONS[section];
  for (let steps = 0; steps < SECTION_STEPS; steps += 1) {
    await ui
      .get(mark)
      .wait('visible', { ...device, visibleOr: [choice, ...SETTLED] })
      .catch(() => undefined);
    if (await ui.get(mark).isVisible()) return;
    if (await ui.get(choice).isVisible()) {
      await ui.get(choice).tap(device);
      await ui.get(mark).expect.visible(device);
      return;
    }
    for (const stage of [BUILDER, ATTEMPT])
      if (await ui.get(stage.root).isVisible())
        await waitUntilSaved(device, stage);
    await ui.get(Handles.navBack).wait('enabled', device);
    await ui.get(Handles.navBack).tap(device);
  }
  await ui.get(mark).expect.visible(device);
}

/**
 * Open one of the template's small screens the way a person does: from its
 * stage's home, by its control; from another small screen of the same
 * stage, Back to the home first. Waits for the stage itself (a builder, an
 * attempt, Build's list) to be there.
 */
export async function openContentPlace(
  device: ContentJourneyDevice,
  place: ContentJourneyPlace
): Promise<void> {
  const held: Place = PLACES[place];
  const { root, row, mark } = held;
  const ui = device.ui;
  if (root === LIBRARY.root) await openContentSection(device, 'build');
  await ui.get(root).expect.visible(device);
  if (await ui.get(mark).isVisible()) return;
  await showHub(device, held);
  if (row === mark) return;
  await ui.get(row).wait('enabled', device);
  await ui.get(row).tap(device);
  await ui.get(mark).expect.visible(device);
}

/**
 * Return to the hub of whichever stage is open (the attempt's board), by
 * Back: a journey that read or acted on another small screen leaves the
 * device where a person would continue from. Nothing happens on a home, or
 * on a screen that is none of the template's.
 */
export async function showContentHome(
  device: ContentJourneyDevice
): Promise<void> {
  for (const stage of [BUILDER, ATTEMPT]) {
    if (!(await device.ui.get(stage.root).isVisible())) continue;
    await showHub(device, stage);
    return;
  }
}

/**
 * Leave what is open as a person does from its home: first back to the
 * home (a board) when a small screen is shown, then one Back, which leads
 * to what it was opened from (a puzzle to its pack, a playtest to its
 * builder, else the section's list).
 */
export async function leaveContentStage(
  device: ContentJourneyDevice
): Promise<void> {
  await showContentHome(device);
  await device.ui.get(Handles.navBack).wait('enabled', device);
  await device.ui.get(Handles.navBack).tap(device);
}

/**
 * A control of a hub (a row, the attempt's own commands): back to that hub
 * when one of its stage's small screens is shown instead.
 */
async function showHubControl(
  device: ContentJourneyDevice,
  id: string
): Promise<void> {
  const stage = HUB_HELD.find(([shape]) => shape.test(id))?.[1];
  if (stage === undefined) return;
  await device.ui
    .get(id)
    .wait('visible', { ...device, visibleOr: [stage.root] })
    .catch(() => undefined);
  if (await device.ui.get(id).isVisible()) return;
  if (await device.ui.get(stage.root).isVisible()) await showHub(device, stage);
}

/**
 * Brings the control `id` into view: opens the small screen that holds it
 * (`place`, else the one its handle says). A section's row opens that
 * section unless the row is on screen already; a control no place is known
 * for is left where it is.
 */
export async function showContentControl(
  device: ContentJourneyDevice,
  id: string,
  place: ContentJourneyPlace | null = contentPlaceOf(id)
): Promise<void> {
  const section = place === null ? contentSectionOf(id) : null;
  if (section !== null) {
    if (await device.ui.get(id).isVisible()) return;
    await openContentSection(device, section);
    if (id === PLACES.playtests.row) return;
    if (section === 'history' && !(await device.ui.get(id).isVisible())) {
      // A playtest is on Build's own list of them.
      await device.ui
        .get(id)
        .wait('visible', device)
        .catch(() => openContentPlace(device, 'playtests'));
    }
    return;
  }
  if (place === null) {
    await showHubControl(device, id);
    return;
  }
  const { root } = PLACES[place];
  await device.ui
    .get(id)
    .wait('visible', { ...device, visibleOr: [root] })
    .catch(() => undefined);
  if (await device.ui.get(id).isVisible()) return;
  if (!(await device.ui.get(root).isVisible())) return;
  await openContentPlace(device, place);
}

/** Taps `id`, first opening the small screen that holds it (`place`, else the one its handle says). */
export async function contentTap(
  device: ContentJourneyDevice,
  id: string,
  place?: ContentJourneyPlace
): Promise<void> {
  await showContentControl(device, id, place);
  await device.ui.get(id).wait('enabled', device);
  await device.ui.get(id).tap(device);
}

export async function contentAttribute(
  device: ContentJourneyDevice,
  id: string,
  attribute: string
): Promise<string> {
  await showContentControl(device, id);
  await device.ui.get(id).expect.visible(device);
  const value = await device.ui.get(id).attribute(attribute);
  if (value === null || value === '')
    throw new Error(`${id} does not identify its ${attribute}`);
  return value;
}

export async function contentInput(
  device: ContentJourneyDevice,
  id: string,
  value: string
): Promise<void> {
  await showContentControl(device, id);
  await device.ui.get(id).clear();
  await device.ui.get(id).input(value, device);
}

/** Waits until `id`, on the small screen that holds it, says `text`. */
export async function contentExpectText(
  device: ContentJourneyDevice,
  id: string,
  text: string,
  exact = false
): Promise<void> {
  await showContentControl(device, id);
  await device.ui.get(id).expect.text(text, { ...device, exact });
}

/** The builder's details form (title, description, difficulty), opened from its hub. */
export async function openContentDetails(
  device: ContentJourneyDevice
): Promise<void> {
  await openContentPlace(device, 'details');
  await device.ui.get('content-title').expect.visible(device);
}
