import {
  type ContentJourneySection,
  openContentSection,
} from '@libs/game-puzzle-harness-ts/content-journey-device';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import type { Driver } from '@pkgs/ui-testing-root-shared-ts/driver';
import { JOURNEY_WAIT_MS, tap } from './journey-gestures';
import type { JourneyHost } from './journey-types';

const RESTORED = [
  'content-library',
  'content-author',
  'content-attempt',
  'content-edition',
] as const;

const GAME_OPEN = [Handles.gameChoices, ...RESTORED] as const;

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
  const choice = Handles.gameChoice(SECTION_SCREEN[section]);
  const mark = SECTION_MARK[section];
  await ui
    .get(mark)
    .wait('visible', { timeoutMs: JOURNEY_WAIT_MS, visibleOr: [choice] })
    .catch(() => undefined);
  if (!(await ui.get(mark).isVisible()) && (await ui.get(choice).isVisible()))
    await tapOrObserve(ui, choice, [mark, ...RESTORED]);
  await openContentSection({ ui, timeoutMs: JOURNEY_WAIT_MS }, section);
}

const SECTION_SCREEN: Record<ContentJourneySection, string> = {
  play: 'puzzle-library',
  build: 'puzzle-build',
  history: 'puzzle-history',
};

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

async function tapOrObserve(
  ui: Driver,
  target: string,
  destinations: readonly [string, ...string[]]
): Promise<void> {
  try {
    await tap(ui, target);
  } catch (error) {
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
