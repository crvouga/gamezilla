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
  readonly root: string;
  readonly home: string;
  readonly row: string;
  readonly mark: string;
  readonly saved?: readonly [id: string, text: string];
};

export type ContentJourneySection = 'play' | 'build' | 'history';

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
  readonly saved?: readonly [id: string, text: string];
};

async function waitUntilSaved(
  device: ContentJourneyDevice,
  stage: Stage
): Promise<void> {
  if (stage.saved === undefined) return;
  const [id, text] = stage.saved;
  await device.ui.get(id).expect.text(text, { ...device, exact: false });
}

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

async function showHub(
  device: ContentJourneyDevice,
  stage: Stage
): Promise<void> {
  const ui = device.ui;
  for (let steps = 0; steps < 3; steps += 1) {
    if (await ui.get(stage.home).isVisible()) return;
    await waitUntilSaved(device, stage);
    await ui.get(Handles.navBack).tap(device);
    await ui.get(stage.root).expect.visible(device);
  }
  await ui.get(stage.home).expect.visible(device);
}

const SETTLED = [
  'content-library',
  'content-author',
  'content-attempt',
  'content-edition',
];

const SECTION_STEPS = 8;

async function tapSectionChoice(
  device: ContentJourneyDevice,
  choice: string,
  mark: string
): Promise<void> {
  const { ui } = device;
  try {
    await ui.get(choice).tap(device);
  } catch (error) {
    await ui
      .get(mark)
      .wait('visible', { ...device, visibleOr: SETTLED })
      .catch(() => {
        throw error;
      });
  }
}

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
      await tapSectionChoice(device, choice, mark);
      continue;
    }
    for (const stage of [BUILDER, ATTEMPT])
      if (await ui.get(stage.root).isVisible())
        await waitUntilSaved(device, stage);
    await ui.get(Handles.navBack).wait('enabled', device);
    await ui.get(Handles.navBack).tap(device);
  }
  await ui.get(mark).expect.visible(device);
}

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

export async function showContentHome(
  device: ContentJourneyDevice
): Promise<void> {
  for (const stage of [BUILDER, ATTEMPT]) {
    if (!(await device.ui.get(stage.root).isVisible())) continue;
    await showHub(device, stage);
    return;
  }
}

export async function leaveContentStage(
  device: ContentJourneyDevice
): Promise<void> {
  await showContentHome(device);
  await device.ui.get(Handles.navBack).wait('enabled', device);
  await device.ui.get(Handles.navBack).tap(device);
}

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

export async function contentExpectText(
  device: ContentJourneyDevice,
  id: string,
  text: string,
  exact = false
): Promise<void> {
  await showContentControl(device, id);
  await device.ui.get(id).expect.text(text, { ...device, exact });
}

export async function openContentDetails(
  device: ContentJourneyDevice
): Promise<void> {
  await openContentPlace(device, 'details');
  await device.ui.get('content-title').expect.visible(device);
}
