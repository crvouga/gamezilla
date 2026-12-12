import { normalizeTextForTts } from './normalize-text-for-tts';

export const coachScript = {
  start: [
    "Let's play.",
    'Here we go.',
    'Ready when you are.',
    "Let's get started.",
  ],
  puzzle: [
    'You found it.',
    "That's the move.",
    'Puzzle solved.',
    'Right there. Nice find.',
    'That works.',
    'You saw it.',
  ],
  sequence: [
    'You saw the whole sequence.',
    "That's how the moves fit together.",
    'Right through to the finish.',
    'Each move set up the next.',
  ],
  solvedAfterRetry: [
    'That change did it.',
    'You found another way.',
    'There it is. Glad you stuck with it.',
    "That's the idea. You worked it out.",
  ],
  retry: [
    'Take another look.',
    'What else could work?',
    "Let's try a different move.",
    'Take your time. Try another idea.',
  ],
  lesson: [
    'Nicely done.',
    "That's the idea.",
    "You've got it.",
    'That wraps up this lesson.',
  ],
  guided: [
    "That's how the hint fits in.",
    'You put the hint to work.',
    "That's the idea behind the hint.",
  ],
  course: [
    'You finished the course.',
    "That's the last lesson. Well done.",
    "That's the whole course. Take a moment to enjoy it.",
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
    "Let's look for one move to learn from.",
    'Tough one. We can go back through it.',
    "Take a breath. We'll get another chance.",
    "Let's see where the game turned.",
  ],
  timeout: [
    'Time ran out.',
    'That was the clock. We can still review the game.',
    'Out of time. Take a breath.',
  ],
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
    'You found your footing.',
  ],
  foundHint: [
    'You worked it out.',
    "That's the move we were looking for.",
    'You spotted the idea.',
  ],
  mateThreat: [
    'How can you stop mate?',
    "Check your king's escape squares.",
    'Watch for checkmate here.',
    'What would stop their mating threat?',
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
    "Let's go back one move and compare.",
    'What would you play here?',
  ],
  reviewStrong: [
    'What makes your move work?',
    "Let's look at why that worked.",
    'What was the idea behind your move?',
    "Here's a move worth remembering.",
  ],
  reviewAlternative: [
    'What else could you have played?',
    "Let's try a different move here.",
    'How would you play this again?',
    "Let's compare your options.",
  ],
  reviewCapture: [
    'What could you have taken here?',
    'Which capture was worth a look?',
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
