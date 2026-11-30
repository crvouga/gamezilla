import { configureGameSession } from '@libs/game-session-harness-ts/game-session-ui';
import { scenarioAction } from '@libs/harness-ts/actor-ui';
import { establishBattleship } from './battleship-actions';

export type BattleshipBotDifficulty = 'easy' | 'medium' | 'hard';

export const establishBattleshipBots = scenarioAction({
  name: 'establishBattleshipBots',
  act: async (s, person: string, difficulty: BattleshipBotDifficulty) => {
    await Promise.resolve(
      establishBattleship.act(s, {
        host: person,
        first: person,
        second: 'bot',
        ready: false,
        active: false,
      })
    );
    await configureGameSession(s, person, {
      operation: 'difficulty',
      side: 'black',
      difficulty,
    });
    await configureGameSession(s, person, { operation: 'ready' });
  },
});

export const BATTLESHIP_BOT_ACTIONS = [establishBattleshipBots];
