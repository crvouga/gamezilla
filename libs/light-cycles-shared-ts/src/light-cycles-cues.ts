import type {
  GameCueTransition,
  TableCue,
} from '@pkgs/turn-game-shared-ts/game-cue';
import { decodeLightCyclesPosition } from './light-cycles-position';
import type { LightCyclesState } from './light-cycles-state';

const total = (scores: readonly number[]): number =>
  scores.reduce((sum, score) => sum + score, 0);

const collisions = (state: LightCyclesState): number =>
  state.crashes.filter((crash) => crash.cause !== 'retired').length;

function turned(before: LightCyclesState, after: LightCyclesState): boolean {
  return after.riders.some((rider) => {
    const earlier = before.riders.find((item) => item.seat === rider.seat);
    return earlier !== undefined && earlier.heading !== rider.heading;
  });
}

function cuesWithinRound(
  before: LightCyclesState,
  after: LightCyclesState
): readonly TableCue[] {
  const cues: TableCue[] = [];
  if (turned(before, after)) cues.push('steer');
  if (collisions(after) > collisions(before)) cues.push('crash');
  if (total(after.scores) > total(before.scores)) cues.push('point');
  if (before.phase === 'countdown' && after.phase !== 'countdown')
    cues.push('serve');
  return cues;
}

export function lightCyclesCues(
  transition: GameCueTransition
): readonly TableCue[] {
  if (transition.before === null) return [];
  const before = decodeLightCyclesPosition(transition.before);
  const after = decodeLightCyclesPosition(transition.after);
  if (before === null || after === null || before.round !== after.round)
    return [];
  return cuesWithinRound(before, after);
}
