import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import { gameSessionCreatorCan } from './game-session-creator-permission';
import type { RoomState } from '@pkgs/room-root-shared-ts/types';
import type { GameSide, TurnGames } from '@pkgs/turn-game-shared-ts/game-rules';
import type { SimulationExecution } from '@pkgs/turn-game-shared-ts/simulation-execution';
import { GameSessionAvailableAttr } from './game-session-availability';
import { soloGameSession } from './game-session-local';
import { type GameSession, GameSessionsAttr } from './game-session-state';
import type { SimulationSessionView } from './simulation-session-view';

export function projectRoomSimulation(
  state: RoomState,
  position: string,
  execution: SimulationExecution
): RoomState {
  const games = GameSessionsAttr.from(state);
  if (games.current === null) return state;
  return {
    ...state,
    ...GameSessionsAttr({
      ...games,
      current: { ...games.current, fen: position, execution },
    }),
  };
}

function controllersOf(
  current: GameSession,
  local: boolean
): Map<GameSide, string> {
  const controllers = new Map<GameSide, string>();
  for (const side of current.sides) {
    if (current[side].kind === 'person')
      controllers.set(side, current[side].person);
    if (current[side].kind === 'local' && local)
      controllers.set(side, current.creator);
  }
  return controllers;
}

export function simulationBotsOf(
  current: GameSession
): SimulationSessionView['bots'][number][] {
  const bots: SimulationSessionView['bots'][number][] = [];
  for (const side of current.sides) {
    if (current[side].kind === 'bot')
      bots.push({ side, difficulty: current.difficulty[side] });
  }
  return bots;
}

export function selectRoomSimulation(
  state: RoomState,
  rules: TurnGames,
  owner: string | null
): SimulationSessionView | null {
  const current = GameSessionsAttr.from(state).current;
  if (current === null) return null;
  const simulation = rules.simulation(rules.forPosition(current.fen).id);
  const local = soloGameSession(current, rules);
  if (
    simulation === undefined ||
    local !== (owner !== null) ||
    (local &&
      !gameSessionCreatorCan(
        current,
        owner ?? '',
        PERMISSION.gameSessionRunLocal
      ))
  )
    return null;
  return {
    id: current.id,
    active: current.status === 'active',
    available: local || GameSessionAvailableAttr.from(state),
    position: current.fen,
    simulation,
    controllers: controllersOf(current, local),
    bots: simulationBotsOf(current),
    execution: current.execution,
  };
}
