import type { CoachMood } from '@pkgs/turn-game-shared-ts/game-coach';
import type { ObservationKind } from './observation-policy';

export type PuzzleObservation =
  | ObservationKind
  | 'checkmate'
  | 'progress'
  | 'hint'
  | 'review';

const READY = [
  'What’s the strongest move here? Take your time.',
  'Start with the checks and captures.',
  'Something good is hiding here.',
  'Which of their pieces is in trouble?',
  'Look for the move they’d least like to see.',
] as const;

const WRONG = [
  'Not that one. What is their best answer to it?',
  'Good thought, but there’s something stronger.',
  'Not quite. Try a check or a capture.',
  'Close. Have another look at the whole board.',
] as const;

const CHECKMATE = [
  'Checkmate! That’s the finish.',
  'Checkmate. Nicely found.',
  'Checkmate. Nowhere left to run.',
] as const;

const SOLVED = [
  'Solved. Well played.',
  'That’s it. You saw the whole line.',
  'Got it. Nicely done.',
  'Solved. On to the next one?',
] as const;

const PROGRESS = [
  'Right so far. What’s next?',
  'That’s the idea. Keep going.',
  'Good. Now finish it.',
] as const;

const CHECK = [
  'You’re in check. Deal with that first.',
  'Your king is in check. How do you get out?',
] as const;

const MISSED_MATE = [
  'There’s a checkmate here. Can you find it?',
  'You can end this now. Where does their king run out of room?',
] as const;

const WATCH = [
  'That’s right. Now watch their reply.',
  'Yes. Here comes their answer.',
] as const;

const LINES = {
  ready: READY,
  wrong: WRONG,
  checkmate: CHECKMATE,
  solved: SOLVED,
  progress: PROGRESS,
  check: CHECK,
  'missed mate': MISSED_MATE,
  watch: WATCH,
} as const;

const MOODS: Readonly<Record<PuzzleObservation, CoachMood>> = {
  ready: 'thinking',
  progress: 'pleased',
  hint: 'curious',
  review: 'calm',
  check: 'concerned',
  'missed mate': 'curious',
  'hanging piece': 'concerned',
  'knight fork': 'concerned',
  wrong: 'kind',
  solved: 'pleased',
  checkmate: 'delighted',
  revealed: 'kind',
  skipped: 'calm',
  unavailable: 'concerned',
};

export function puzzleWords(
  topic: keyof typeof LINES,
  chooser: string
): string {
  const lines = LINES[topic];
  const seed = [...chooser].reduce(
    (sum, letter) => (sum * 31 + letter.charCodeAt(0)) % 9973,
    0
  );
  return lines[seed % lines.length] ?? lines[0];
}

export function puzzleMood(kind: PuzzleObservation): CoachMood {
  return MOODS[kind];
}
