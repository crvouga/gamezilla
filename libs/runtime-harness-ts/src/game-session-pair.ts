import {
  acceptBlack,
  becomeReady,
  expectBlackNamed,
  inviteToBlack,
  readOwnBlackName,
} from './game-session-journey';
import type { JourneyHost } from './journey-types';

export async function prepareGameSessionPair(
  host: Pick<JourneyHost, 'act' | 'actAsGuest'>
): Promise<void> {
  await host.act('inviteToBlack', inviteToBlack);
  await host.actAsGuest('acceptBlack', acceptBlack);
  let name = '';
  await host.actAsGuest('readOwnBlackName', async (ui) => {
    name = await readOwnBlackName(ui);
  });
  await host.act('expectBlackNamed', expectBlackNamed(name));
  await host.act('becomeReady', becomeReady);
  await host.actAsGuest('becomeReady', becomeReady);
}
