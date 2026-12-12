import {
  createHistory,
  type DialogueHistory,
  increment,
  type ResponseRule,
  recordResponse,
  selectResponse,
  variation,
} from '@pkgs/dialogue-root-shared-ts/response-rules';
import type {
  CoachHabits,
  CoachRemark,
  CoachWords,
} from '@pkgs/turn-game-shared-ts/game-coach';

export type CoachMemory = {
  readonly told: Readonly<Record<string, number>>;
  readonly habits: CoachHabits;
  readonly game: string;
};

export type CoachConversation = DialogueHistory<CoachRemark> & {
  readonly critiques: number;
};
export const NEW_MEMORY: CoachMemory = { told: {}, habits: {}, game: '' };
export const NEW_CONVERSATION: CoachConversation = {
  ...createHistory<CoachRemark>(0),
  critiques: 0,
};

function remarkRule(
  remark: CoachRemark,
  history: CoachConversation
): ResponseRule<CoachRemark> {
  const { topic, subject, minimumTurns } = remark;
  const repeatedCritique =
    remark.tone === 'critique' && minimumTurns > 0 && history.critiques >= 2;
  const interval = Math.max(
    minimumTurns,
    repeatedCritique ? 3 : 0,
    history.last?.minimumTurns === 0 ? 1 : 0
  );
  return {
    criteria: { concept: 'commentary' },
    response: remark,
    group: topic,
    priority: -minimumTurns,
    interval,
    ...(remark.once ? { once: JSON.stringify([topic, subject]) } : {}),
  };
}

export function selectRemark(
  remarks: readonly CoachRemark[],
  history: CoachConversation,
  turn: number
) {
  const rules = remarks.map((remark) => remarkRule(remark, history));
  return (
    selectResponse({ concept: 'commentary' }, rules, history, turn).rule
      ?.response ?? null
  );
}

export function remarkText(
  remark: CoachRemark,
  memory: CoachMemory,
  history: CoachConversation = NEW_CONVERSATION
) {
  const repeated = (history.counts[remark.topic] ?? 0) > 0;
  const lines = (repeated ? remark.repeatLines : undefined) ?? remark.lines;
  return variation(lines, memory.told[remark.topic] ?? 0) ?? '';
}

export function recordRemark(
  history: CoachConversation,
  remark: CoachRemark,
  turn: number
): CoachConversation {
  return {
    ...recordResponse(history, remarkRule(remark, history), turn),
    critiques: remark.tone === 'critique' ? history.critiques + 1 : 0,
  };
}

const TURNS_PER_WORDING = 6;

export function standingWords(
  remark: CoachRemark,
  game: string,
  turn: number
): CoachWords {
  const seed = [...game].reduce(
    (sum, letter) => sum + letter.charCodeAt(0),
    Math.floor(turn / TURNS_PER_WORDING)
  );
  return {
    message: variation(remark.lines, seed) ?? '',
    mood: remark.mood,
  };
}

export function remembering(
  memory: CoachMemory,
  remark: CoachRemark
): CoachMemory {
  return {
    ...memory,
    told: increment(memory.told, remark.topic),
    habits:
      remark.tone === 'critique'
        ? increment(memory.habits, remark.topic)
        : memory.habits,
  };
}

export function startingGame(memory: CoachMemory, game: string): CoachMemory {
  if (memory.game === game) return memory;
  const habits = Object.entries(memory.habits)
    .map(([topic, count]): [string, number] => [topic, Math.floor(count / 2)])
    .filter(([, count]) => count > 0);
  return { ...memory, habits: Object.fromEntries(habits), game };
}

function isCounts(value: unknown): value is Readonly<Record<string, number>> {
  return (
    typeof value === 'object' &&
    value !== null &&
    Object.values(value).every((count) => typeof count === 'number')
  );
}

export function isCoachMemory(value: unknown): value is CoachMemory {
  return (
    typeof value === 'object' &&
    value !== null &&
    'told' in value &&
    isCounts(value.told) &&
    'habits' in value &&
    isCounts(value.habits) &&
    'game' in value &&
    typeof value.game === 'string'
  );
}
