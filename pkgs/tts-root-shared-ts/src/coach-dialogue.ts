import { type CoachCue, coachScript } from './coach-script';

const endings = new Set<CoachCue>([
  'finish',
  'win',
  'draw',
  'lose',
  'timeout',
  'course',
]);
const tactics = new Set<CoachCue>([
  'mateThreat',
  'mateChance',
  'threat',
  'loose',
]);
const praise = new Set<CoachCue>([
  'strong',
  'fork',
  'pin',
  'promotion',
  'doubleCheck',
  'recovery',
  'foundHint',
]);
const solves = new Set<CoachCue>([
  'puzzle',
  'sequence',
  'persistence',
  'guided',
  'lesson',
]);

function family(cue: CoachCue) {
  if (endings.has(cue)) return 'ending';
  if (tactics.has(cue)) return 'tactic';
  if (praise.has(cue)) return 'praise';
  if (solves.has(cue)) return 'solve';
  if (cue.startsWith('review')) return 'review';
  return cue === 'start' ? 'start' : 'retry';
}

const quietTime = {
  ending: 15000,
  tactic: 20000,
  praise: 35000,
  solve: 25000,
  review: 20000,
  retry: 60000,
  start: 45000,
};

export function createCoachDialogue() {
  const last = new Map<string, number>();
  const next = new Map<CoachCue, number>();
  let recent: number[] = [];
  return (cue: CoachCue, now: number) => {
    const group = family(cue);
    const important = group === 'ending' || cue === 'mateThreat';
    recent = recent.filter((time) => now - time < 60000);
    if (recent.length >= (important ? 4 : 3)) return null;
    if (now - (recent.at(-1) ?? -Infinity) < (important ? 4000 : 10000))
      return null;
    if (now - (last.get(group) ?? -Infinity) < quietTime[group]) return null;
    recent.push(now);
    last.set(group, now);
    const bank = coachScript[cue];
    const index = next.get(cue) ?? 0;
    next.set(cue, (index + 1) % bank.length);
    return bank[index];
  };
}
