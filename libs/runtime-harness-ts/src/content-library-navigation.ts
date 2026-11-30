import {
  type ContentJourneySection,
  openContentSection,
} from '@libs/game-puzzle-harness-ts/content-journey-device';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import type { Driver } from '@pkgs/ui-testing-root-shared-ts/driver';
import { JOURNEY_WAIT_MS, tap } from './journey-gestures';
import type { JourneyHost } from './journey-types';

/** The puzzle screens hydration can restore: any section, not only the one asked for. */
const RESTORED = [
  'content-library',
  'content-author',
  'content-attempt',
  'content-edition',
] as const;

/** What shows once the game is chosen: its choices, or a puzzle section it restored. */
const GAME_OPEN = [Handles.gameChoices, ...RESTORED] as const;

/**
 * One of a puzzle game's sections (play, build, history), from wherever
 * space navigation left the app: the game first when it is not chosen yet,
 * then the section's choice.
 */
export async function openContentLibrary(
  ui: Driver,
  gameId: string,
  section: ContentJourneySection
): Promise<void> {
  await ui.get(Handles.gameMenu(gameId)).wait('visible', {
    timeoutMs: JOURNEY_WAIT_MS,
    description: `${gameId} menu or its choices after space navigation`,
    visibleOr: [...GAME_OPEN],
  });
  if (!(await anyVisible(ui, GAME_OPEN)))
    await tapOrObserve(ui, Handles.gameMenu(gameId), GAME_OPEN);
  // Selecting the section can coincide with hydration restoring it: observe
  // that destination before sending a gesture to the replaced choices.
  const choice = Handles.gameChoice(SECTION_SCREEN[section]);
  const mark = SECTION_MARK[section];
  await ui
    .get(mark)
    .wait('visible', { timeoutMs: JOURNEY_WAIT_MS, visibleOr: [choice] })
    .catch(() => undefined);
  // regression: content-library-restored-another-section
  // The account's last section (History from another device) can replace
  // the choices instead of the one asked for; navigation continues from it.
  if (!(await ui.get(mark).isVisible()) && (await ui.get(choice).isVisible()))
    await tapOrObserve(ui, choice, [mark, ...RESTORED]);
  await openContentSection({ ui, timeoutMs: JOURNEY_WAIT_MS }, section);
}

/** Each section's game choice, by the screen it opens. */
const SECTION_SCREEN: Record<ContentJourneySection, string> = {
  play: 'puzzle-library',
  build: 'puzzle-build',
  history: 'puzzle-history',
};

/** Each section's own list, by a handle only it has. */
const SECTION_MARK: Record<ContentJourneySection, string> = {
  play: 'content-play-packs',
  build: 'content-library-mine',
  history: 'content-library-history',
};

async function anyVisible(
  ui: Driver,
  ids: readonly string[]
): Promise<boolean> {
  for (const id of ids) if (await ui.get(id).isVisible()) return true;
  return false;
}

/** Hydration may replace a menu before its requested tap reaches it. */
async function tapOrObserve(
  ui: Driver,
  target: string,
  destinations: readonly [string, ...string[]]
): Promise<void> {
  try {
    await tap(ui, target);
  } catch (error) {
    // Observe whichever screen restoration drew without sending another
    // click. If none arrives, preserve the original gesture failure.
    const [first, ...others] = destinations;
    try {
      await ui
        .get(first)
        .wait('visible', { timeoutMs: JOURNEY_WAIT_MS, visibleOr: others });
    } catch {
      throw error;
    }
  }
}

/** Open saved work after the space's restored game choice has settled. */
export async function openContentSpace(
  host: Pick<JourneyHost, 'openLink' | 'act'>,
  link: string,
  gameId: string,
  section: ContentJourneySection
): Promise<void> {
  await host.openLink(link);
  await host.act(`open-${gameId}-${section}-after-space-navigation`, (ui) =>
    openContentLibrary(ui, gameId, section)
  );
}
