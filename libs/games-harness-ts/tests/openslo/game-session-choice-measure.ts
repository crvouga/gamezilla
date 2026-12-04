import {
  type HarnessGame,
  isTurnHarnessGame,
} from '@libs/game-session-harness-ts/harness-game';
import { present } from '../present-value';

export function measuredChoice(game: HarnessGame, index: number) {
  if (isTurnHarnessGame(game))
    return {
      operation: 'clock' as const,
      minutes: 1,
      increment: index % 2 === 0 ? 2 : 0,
    };
  const choices = game.configurationChoices;
  if (choices === undefined)
    throw new Error(`${game.label} declares no game options to choose`);
  return {
    operation: 'rules' as const,
    choice: present(choices[index % 2], 'choices[index % 2]'),
  };
}
