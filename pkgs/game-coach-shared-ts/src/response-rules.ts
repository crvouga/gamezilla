import type {
  DialogueQuery,
  ResponseRule,
} from '@pkgs/dialogue-root-shared-ts/response-rules';
import type { ResponseGroup } from '@pkgs/tts-root-shared-ts/coach-script';
export const cooldownMs = {
  ending: 15000,
  tactic: 20000,
  praise: 35000,
  solve: 25000,
  review: 20000,
  retry: 60000,
  start: 45000,
};

function rule(
  response: ResponseGroup,
  group: keyof typeof cooldownMs,
  criteria: DialogueQuery,
  priority = 0
): ResponseRule<ResponseGroup> {
  const urgent = group === 'ending' || response === 'mateThreat';
  return {
    response,
    group: response,
    criteria,
    priority,
    interval: urgent ? 4000 : 10000,
    cooldown: { group, duration: cooldownMs[group] },
    rateLimit: { count: urgent ? 4 : 3, window: 60000 },
  };
}

export const responseRules = [
  rule('start', 'start', { concept: 'gameStarted' }),
  rule('finish', 'ending', { concept: 'gameEnded' }),
  rule('win', 'ending', { concept: 'gameEnded', outcome: 'win' }),
  rule('lose', 'ending', { concept: 'gameEnded', outcome: 'lose' }),
  rule('lose', 'ending', { concept: 'gameEnded', outcome: 'resign' }),
  rule('draw', 'ending', { concept: 'gameEnded', outcome: 'draw' }),
  rule('timeout', 'ending', { concept: 'gameEnded', outcome: 'time-expired' }),
  rule('pack', 'ending', { concept: 'puzzleSolved', packComplete: true }, 2),
  rule('puzzle', 'solve', { concept: 'puzzleSolved' }),
  rule('sequence', 'solve', { concept: 'puzzleSolved', multipleMoves: true }),
  rule(
    'solvedAfterRetry',
    'solve',
    { concept: 'puzzleSolved', retried: true },
    1
  ),
  rule('retry', 'retry', { concept: 'lessonAttempt', firstMiss: true }),
  rule('lesson', 'solve', { concept: 'lessonCompleted' }),
  rule('solvedAfterRetry', 'solve', {
    concept: 'lessonCompleted',
    retried: true,
  }),
  rule('guided', 'solve', { concept: 'lessonCompleted', usedHint: true }, 1),
  rule(
    'course',
    'ending',
    { concept: 'lessonCompleted', courseComplete: true },
    2
  ),
  rule('strong', 'praise', {
    concept: 'movePlayed',
    ownMove: true,
    strong: true,
  }),
  rule(
    'fork',
    'praise',
    { concept: 'movePlayed', ownMove: true, topic: 'forks' },
    1
  ),
  rule(
    'pin',
    'praise',
    { concept: 'movePlayed', ownMove: true, topic: 'pins' },
    1
  ),
  rule(
    'promotion',
    'praise',
    { concept: 'movePlayed', ownMove: true, topic: 'promotes' },
    1
  ),
  rule(
    'doubleCheck',
    'praise',
    { concept: 'movePlayed', ownMove: true, topic: 'double check' },
    1
  ),
  rule('recovery', 'praise', { concept: 'movePlayed', topic: 'recovered' }),
  rule('foundHint', 'praise', { concept: 'movePlayed', topic: 'found hint' }),
  rule(
    'mateThreat',
    'tactic',
    { concept: 'movePlayed', viewerToMove: true, topic: 'threat mate' },
    2
  ),
  rule(
    'threat',
    'tactic',
    { concept: 'movePlayed', viewerToMove: true, topic: 'threat' },
    2
  ),
  rule(
    'mateChance',
    'tactic',
    { concept: 'movePlayed', viewerToMove: true, topic: 'gift mate' },
    2
  ),
  rule(
    'winningCapture',
    'tactic',
    { concept: 'movePlayed', viewerToMove: true, topic: 'gift piece' },
    2
  ),
  rule('review', 'review', { concept: 'moveReviewed' }),
  rule('reviewOpponent', 'review', {
    concept: 'moveReviewed',
    perspective: 'opponent',
  }),
  rule('reviewStrong', 'review', {
    concept: 'moveReviewed',
    perspective: 'player',
    mistake: false,
  }),
  rule('reviewAlternative', 'review', {
    concept: 'moveReviewed',
    perspective: 'player',
    mistake: true,
  }),
  rule('reviewCapture', 'review', {
    concept: 'moveReviewed',
    perspective: 'player',
    mistake: true,
    missedCapture: true,
  }),
  rule(
    'reviewMate',
    'review',
    {
      concept: 'moveReviewed',
      perspective: 'player',
      mistake: true,
      missedMate: true,
    },
    1
  ),
];
