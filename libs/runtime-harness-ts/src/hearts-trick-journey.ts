import { type Card, DECK } from '@libs/hearts-shared-ts/hearts-cards';
import { selectAndPassHeartsCards } from '@libs/hearts-shared-ts/hearts-pass-controls';
import type { Driver } from '@pkgs/ui-testing-root-shared-ts/driver';
import { observeBotGameJourney, startBotGameJourney } from './bot-game-journey';
import { check, JOURNEY_WAIT_MS } from './journey-gestures';
import type { JourneyHost } from './journey-types';

const BOARD = 'game-session-board';
const TURN_LINE = `${BOARD}-center`;
const LOOK_MS = 1_000;
const LOOK_ROUNDS = Math.ceil(JOURNEY_WAIT_MS / (2 * LOOK_MS));

async function handShown(ui: Driver): Promise<Card[]> {
  const shown: Card[] = [];
  for (const card of DECK)
    if (await ui.get(`${BOARD}-card-${card}`).isVisible()) shown.push(card);
  return shown;
}

async function cardsPlayed(ui: Driver): Promise<number> {
  const position = (await ui.get(BOARD).attribute('data-position')) ?? '';
  const plays = position.split(':')[5] ?? '-';
  return plays === '-' ? 0 : plays.length / 2;
}

async function shows(ui: Driver, text: string): Promise<boolean> {
  try {
    await ui
      .get(TURN_LINE)
      .wait({ text, exact: false }, { timeoutMs: LOOK_MS });
    return true;
  } catch {
    return false;
  }
}

async function awaitPersonToPlay(ui: Driver): Promise<void> {
  for (let round = 0; round < LOOK_ROUNDS; round += 1) {
    if (await shows(ui, 'Your turn.')) return;
    if (await shows(ui, 'You took the trick')) return;
  }
  throw new Error('Hearts never asked Alice to play a card');
}

export async function passThreeHeartsCards(ui: Driver): Promise<void> {
  const hand = await handShown(ui);
  check(hand.length === 13, `Hearts dealt ${hand.length} cards, not 13`);
  await selectAndPassHeartsCards(ui, BOARD, hand.slice(0, 3), {
    timeoutMs: JOURNEY_WAIT_MS,
  });
  await ui.get(`${BOARD}-pass`).expect.hidden({ timeoutMs: JOURNEY_WAIT_MS });
}

async function playFirstAllowed(ui: Driver): Promise<void> {
  await awaitPersonToPlay(ui);
  const hand = await handShown(ui);
  check(hand.length === 13, `Alice holds ${hand.length} cards before playing`);
  for (const card of hand) {
    const control = ui.get(`${BOARD}-card-${card}`);
    if ((await control.attribute('aria-disabled')) !== 'false') continue;
    await control.tap({ timeoutMs: JOURNEY_WAIT_MS });
    await control.expect.hidden({ timeoutMs: JOURNEY_WAIT_MS });
    return;
  }
  throw new Error('Hearts allowed Alice no card on her turn');
}

export async function playHeartsFirstTrick(host: JourneyHost): Promise<void> {
  await startBotGameJourney(host, 'Hearts');
  await observeBotGameJourney(host, 'Hearts');
  await host.act('passThreeHeartsCards', passThreeHeartsCards);
  await host.act('playHeartsFirstTrick', playFirstAllowed);
}

async function awaitFirstTrickTaken(ui: Driver): Promise<void> {
  for (let round = 0; round < LOOK_ROUNDS; round += 1) {
    await awaitPersonToPlay(ui);
    if ((await cardsPlayed(ui)) >= 4) return;
    await shows(ui, ' to play.');
  }
  await awaitPersonToPlay(ui);
  check((await cardsPlayed(ui)) >= 4, 'The first trick was never taken');
}

export async function observeHeartsFirstTrick(
  host: Pick<JourneyHost, 'act'>
): Promise<void> {
  await host.act('observeHeartsFirstTrick', async (ui) => {
    await awaitFirstTrickTaken(ui);
    const hand = await handShown(ui);
    check(hand.length === 12, `Alice holds ${hand.length} cards, not 12`);
  });
}
