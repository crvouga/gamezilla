import type { CoachHabits, CoachRemark, CoachWords } from './game-coach';

export type CoachMemory = {
  readonly told: Readonly<Record<string, number>>;
  readonly habits: CoachHabits;
  readonly game: string;
};

export type CoachConversation = {
  readonly topics: Readonly<Record<string, number>>;
  readonly turn: number;
  readonly last: CoachRemark | null;
  readonly critiques: number;
};

export type CoachSaying = {
  readonly remark: CoachRemark;
  readonly message: string;
};

export const NEW_MEMORY: CoachMemory = { told: {}, habits: {}, game: '' };

export const NEW_CONVERSATION: CoachConversation = {
  topics: {},
  turn: 0,
  last: null,
  critiques: 0,
};

const CRITIQUES_IN_A_ROW = 2;
const PATIENCE_AFTER_CRITIQUES = 3;

function subjectOf(remark: CoachRemark): string {
  return `${remark.topic} ${remark.subject ?? ''}`.trim();
}

function saidBefore(
  conversation: CoachConversation,
  remark: CoachRemark
): number {
  return conversation.topics[subjectOf(remark)] ?? 0;
}

function tiresome(
  conversation: CoachConversation,
  remark: CoachRemark,
  quietFor: number
): boolean {
  return (
    remark.tone === 'critique' &&
    remark.patience > 0 &&
    conversation.critiques >= CRITIQUES_IN_A_ROW &&
    quietFor < PATIENCE_AFTER_CRITIQUES
  );
}

function welcome(
  conversation: CoachConversation,
  remark: CoachRemark,
  turn: number
): boolean {
  if (remark.once === true && saidBefore(conversation, remark) > 0)
    return false;
  const quietFor = turn - conversation.turn;
  if (quietFor === 0 && conversation.last?.patience === 0) return false;
  return (
    quietFor >= remark.patience && !tiresome(conversation, remark, quietFor)
  );
}

export function worthSaying(
  remarks: readonly CoachRemark[],
  conversation: CoachConversation,
  turn: number
): CoachRemark | null {
  return remarks
    .filter((remark) => welcome(conversation, remark, turn))
    .reduce<CoachRemark | null>(
      (first, remark) =>
        first === null || remark.patience < first.patience ? remark : first,
      null
    );
}

export function inWords(
  remark: CoachRemark,
  memory: CoachMemory,
  conversation: CoachConversation = NEW_CONVERSATION
): CoachSaying {
  const heard = saidBefore(conversation, { ...remark, subject: '' }) > 0;
  const lines = (heard ? remark.again : undefined) ?? remark.lines;
  const told = memory.told[remark.topic] ?? 0;
  return { remark, message: lines[told % lines.length] ?? '' };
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
    message: remark.lines[seed % remark.lines.length] ?? '',
    mood: remark.mood,
  };
}

function counted(
  counts: Readonly<Record<string, number>>,
  key: string
): Readonly<Record<string, number>> {
  return { ...counts, [key]: (counts[key] ?? 0) + 1 };
}

export function afterSaying(
  conversation: CoachConversation,
  remark: CoachRemark,
  turn: number
): CoachConversation {
  const { topic } = remark;
  const named = subjectOf(remark);
  const topics = counted(conversation.topics, topic);
  return {
    topics: named === topic ? topics : counted(topics, named),
    turn,
    last: remark,
    critiques: remark.tone === 'critique' ? conversation.critiques + 1 : 0,
  };
}

export function remembering(
  memory: CoachMemory,
  remark: CoachRemark
): CoachMemory {
  return {
    ...memory,
    told: counted(memory.told, remark.topic),
    habits:
      remark.tone === 'critique'
        ? counted(memory.habits, remark.topic)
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
