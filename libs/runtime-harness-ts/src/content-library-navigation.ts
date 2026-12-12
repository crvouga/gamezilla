import {
  type ContentJourneySection,
  openContentSection,
} from '@libs/game-puzzle-harness-ts/content-journey-device';
import {
  dismissGameResult,
  tapSpaceBarControl,
} from '@libs/spaces-harness-ts/space-bar-gestures';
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
  const takeover = ui.get('space-use-this-device');
  if (await takeover.isVisible()) {
    await takeover.wait('enabled', { timeoutMs: JOURNEY_WAIT_MS });
    await tapSpaceBarControl(ui, 'space-use-this-device', JOURNEY_WAIT_MS);
    await takeover.wait('hidden', { timeoutMs: JOURNEY_WAIT_MS });
  }
  if (!(await anyVisible(ui, GAME_OPEN)))
    await tapOrObserve(ui, Handles.gameMenu(gameId), GAME_OPEN);
  await dismissGameResult(ui, JOURNEY_WAIT_MS);
  await openContentSection({ ui, timeoutMs: JOURNEY_WAIT_MS }, section);
}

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
    await ui.get(target).wait('enabled', { timeoutMs: JOURNEY_WAIT_MS });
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
