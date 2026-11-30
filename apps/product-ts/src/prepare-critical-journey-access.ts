import type { JourneyAccess } from '@libs/runtime-harness-ts/journey-types';

export type CriticalJourneyAccessSetup = {
  readonly access: JourneyAccess;
  readonly launch: () => Promise<void>;
  readonly waitForTabShell: () => Promise<void>;
  readonly signIn: () => Promise<void>;
  readonly markSynthetic: () => Promise<void>;
};

export async function prepareCriticalJourneyAccess(
  setup: CriticalJourneyAccessSetup
): Promise<void> {
  await setup.launch();
  await setup.waitForTabShell();
  if (setup.access === 'signed-in') await setup.signIn();
  else await setup.markSynthetic();
}
