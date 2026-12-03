import type {
  GameCueTransition,
  TableCue,
} from '@pkgs/turn-game-shared-ts/game-cue';
import { pongPositionCodec } from './pong-game';
import type { PongState } from './pong-state';

type Feedback = PongState['feedback'];

const FEEDBACK_CUES: readonly (readonly [keyof Feedback, TableCue])[] = [
  ['paddles', 'bounce-paddle'],
  ['walls', 'bounce-wall'],
  ['points', 'point'],
  ['serves', 'serve'],
];

function grew(before: Feedback, after: Feedback, key: keyof Feedback): boolean {
  return after[key] > before[key];
}

export function pongCues(transition: GameCueTransition): readonly TableCue[] {
  if (transition.before === null) return [];
  const before = pongPositionCodec.decode(transition.before);
  const after = pongPositionCodec.decode(transition.after);
  if (before === null || after === null) return [];
  return FEEDBACK_CUES.filter(([key]) =>
    grew(before.feedback, after.feedback, key)
  ).map(([, cue]) => cue);
}
