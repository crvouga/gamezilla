import { normalizeTextForTts } from './normalize-text-for-tts';

export const coachScript = {
  start: [
    "Let's play.",
    'Here we go.',
    'Ready when you are.',
    "Let's get started.",
  ],
  pack: [
    "That's the last puzzle in the pack. Nicely done.",
    'You solved the whole pack.',
    "That's every puzzle in this set.",
  ],
  puzzle: [
    'You found it.',
    "That's the move.",
    'Puzzle solved.',
    'That was the key move.',
    'That works.',
    'You saw it.',
    'That solves it.',
  ],
  sequence: [
    'You saw the whole sequence.',
    "That's how the moves fit together.",
    'You saw how it would end.',
    'Each move set up the next.',
    'You saw past the first move.',
  ],
  solvedAfterRetry: [
    'That change did it.',
    'You found another way.',
    'There it is. Glad you stuck with it.',
    'You spotted what needed to change.',
  ],
  retry: [
    'Take another look.',
    'What else could work?',
    "Let's try a different move.",
    'Which part could you change?',
  ],
  lesson: [
    'Nicely done.',
    "That's the idea.",
    "You've got it.",
    'That wraps up this lesson.',
  ],
  guided: [
    'You found the idea in the hint.',
    'That was the missing step.',
    'You took it from there.',
  ],
  course: [
    'You finished the course.',
    "That's the last lesson. Well done.",
    'You made it through every lesson.',
    'Every lesson complete. Nice work.',
  ],
  finish: ['Good game.', "That's the game.", "And that's the finish."],
  win: [
    "Well played. That one's yours.",
    'You won. Nice work.',
    "That's a win.",
    'Good game. Enjoy that one.',
  ],
  draw: [
    'A draw. Good game.',
    'That one ends in a draw.',
    "It's a draw. Want to look back?",
    'A draw this time.',
  ],
  lose: [
    'Which moment would you try again?',
    'We can take another look together.',
    'One game at a time.',
    "Let's see where the game turned.",
  ],
  timeout: ['Time ran out.', 'The clock decided that one.', "That's time."],
  strong: [
    'Nice find.',
    'That move stands out.',
    'I like that choice.',
    "That's a strong move.",
    'Well spotted.',
  ],
  fork: [
    'Two targets with one move.',
    'Nice fork.',
    'You spotted the fork.',
    'One move, two threats.',
  ],
  pin: [
    'Nice pin.',
    'That pin ties them down.',
    'You found the pin.',
    'That piece is tied up now.',
  ],
  promotion: [
    'That pawn made it all the way.',
    "There's the promotion.",
    'All the way to the last rank.',
  ],
  doubleCheck: [
    'Double check. Only the king can move.',
    'Two checks at once.',
    "That's a double check.",
  ],
  recovery: [
    'Back on track.',
    'Good response.',
    "That's a steady reply.",
    'That got you out of trouble.',
  ],
  foundHint: [
    'You worked it out.',
    'There it is. You found the move.',
    'You spotted the idea.',
  ],
  mateThreat: [
    'How can you stop mate?',
    'Does your king have a way out?',
    'Watch for checkmate here.',
    'Can you cover the square they need?',
  ],
  threat: [
    "What's under attack?",
    'What did that move threaten?',
    'Which of your pieces needs help?',
    'Check what they can take.',
  ],
  mateChance: [
    'Can you find checkmate?',
    'Look for a way to finish with check.',
    "There's a mate here.",
    'Where can their king escape?',
  ],
  winningCapture: [
    'What can you take here?',
    'Look for a loose piece.',
    'Which capture works?',
    'Which of their pieces can you win?',
  ],
  review: [
    "Let's look at this move.",
    'What changed here?',
    'What did you expect to happen next?',
    "Let's go back one move and compare.",
    'What would you play here?',
  ],
  reviewStrong: [
    'What makes your move work?',
    "Let's look at why that worked.",
    'What was the idea behind your move?',
    'What did you see here?',
  ],
  reviewAlternative: [
    'What else could you have played?',
    "Let's try a different move here.",
    'What would you try on a second look?',
    "Let's compare your options.",
  ],
  reviewCapture: [
    'What could you have taken here?',
    'Which capture was worth a look?',
    'Which piece could you take safely?',
    'Go back one move. What could you take?',
  ],
  reviewMate: [
    'Can you spot the mate you had?',
    'Go back one move and look for mate.',
    'How could you have finished the game?',
  ],
  reviewOpponent: [
    'What changed after their move?',
    'How would you answer that move?',
    "Let's look at their choice here.",
  ],
} as const;

export type ResponseGroup = keyof typeof coachScript;

export function coachRecordings() {
  const banks = Object.values(coachScript);
  const first = banks.map(([line]) => line);
  return new Set([...first, ...banks.flat()].map(normalizeTextForTts));
}
