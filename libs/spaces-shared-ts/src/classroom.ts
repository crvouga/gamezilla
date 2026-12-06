import { createAttrNamespace } from '@pkgs/attribute-shared-ts/attribute';
import {
  createMessageNamespace,
  isPlainRecord,
} from '@pkgs/message-shared-ts/message';
import { createMessageRouter } from '@pkgs/message-shared-ts/router';
import {
  type HandleResult,
  ROOM_ERROR_TYPE,
  type RoomState,
} from '@pkgs/room-root-shared-ts/types';
import type { GameCommandContext } from './game';

export const CLASSROOM_SCREEN = 'classroom';

const key = (value: unknown): value is string =>
  typeof value === 'string' && /^[a-z][a-z0-9-]{0,63}$/.test(value);

const boundedText = (value: unknown, limit: number): value is string =>
  typeof value === 'string' && value.length > 0 && value.length <= limit;

export type LessonAttempt = {
  readonly lesson: string;
  readonly run: string;
  readonly moves: readonly string[];
  readonly retries: number;
  readonly refused: boolean;
  readonly wrongAction: string | null;
  readonly hint: boolean;
  readonly focus: string | null;
};

export type LessonChange =
  | { readonly kind: 'move'; readonly action: string }
  | { readonly kind: 'focus'; readonly focus: string | null }
  | { readonly kind: 'refused'; readonly action?: string | undefined }
  | { readonly kind: 'hint' };

export function startLesson(lesson: string, run: string): LessonAttempt {
  return {
    lesson,
    run,
    moves: [],
    retries: 0,
    refused: false,
    wrongAction: null,
    hint: false,
    focus: null,
  };
}

export function applyLessonChange(
  attempt: LessonAttempt,
  change: LessonChange
): LessonAttempt {
  switch (change.kind) {
    case 'move':
      return {
        ...attempt,
        moves: [...attempt.moves, change.action],
        refused: false,
        wrongAction: null,
        focus: null,
      };
    case 'refused':
      return {
        ...attempt,
        retries: attempt.retries + 1,
        refused: true,
        wrongAction: change.action ?? null,
        focus: null,
      };
    case 'hint':
      return { ...attempt, hint: true };
    case 'focus':
      return { ...attempt, focus: change.focus };
  }
}

function isChange(v: unknown): v is LessonChange {
  if (!isPlainRecord(v)) return false;
  switch (v['kind']) {
    case 'move':
      return boundedText(v['action'], 8192);
    case 'focus':
      return v['focus'] === null || boundedText(v['focus'], 64);
    case 'refused':
      return v['action'] === undefined || boundedText(v['action'], 8192);
    case 'hint':
      return true;
    default:
      return false;
  }
}

function boundedList(
  value: unknown,
  limit: number,
  itemLimit: number
): boolean {
  return (
    Array.isArray(value) &&
    value.length <= limit &&
    value.every((item) => boundedText(item, itemLimit))
  );
}

function safeCount(value: unknown): boolean {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function optionalBounded(value: unknown, limit: number): boolean {
  return value === undefined || value === null || boundedText(value, limit);
}

function isAttempt(v: unknown): v is LessonAttempt {
  return (
    isPlainRecord(v) &&
    key(v['lesson']) &&
    boundedText(v['run'], 128) &&
    boundedList(v['moves'], 256, 8192) &&
    safeCount(v['retries']) &&
    typeof v['refused'] === 'boolean' &&
    optionalBounded(v['wrongAction'], 8192) &&
    typeof v['hint'] === 'boolean' &&
    (v['focus'] === null || boundedText(v['focus'], 64))
  );
}

const ns = createAttrNamespace('classroom');
export const ClassroomHost = ns.textOrNull('host', (v) =>
  typeof v === 'string' ? v : null
);
export const ClassroomBoard = ns.jsonOrNull('board', (v) =>
  isAttempt(v) ? { ...v, wrongAction: v.wrongAction ?? null } : null
);

type Choose = { game: string; lesson: string | null; run: string | null };
type Change = {
  game: string;
  run: string;
  after: number;
  change: LessonChange;
};
const commands = createMessageNamespace('classroom-cmd');
const events = createMessageNamespace('classroom-evt');

export const ChooseLesson = commands(
  'choose',
  (v): v is Choose =>
    isPlainRecord(v) &&
    key(v['game']) &&
    (v['lesson'] === null || key(v['lesson'])) &&
    (v['run'] === null || boundedText(v['run'], 128))
);

export const ChangeLesson = commands(
  'change',
  (v): v is Change =>
    isPlainRecord(v) &&
    key(v['game']) &&
    boundedText(v['run'], 128) &&
    Number.isSafeInteger(v['after']) &&
    isChange(v['change'])
);

export const ClassroomOpened = events(
  'opened',
  (v): v is { host: string } => isPlainRecord(v) && boundedText(v['host'], 256)
);

const Presented = events(
  'presented',
  (v): v is { board: LessonAttempt | null } =>
    isPlainRecord(v) && (v['board'] === null || isAttempt(v['board']))
);

export function classroomCommands(
  selected: (state: RoomState) => string | null
) {
  const stale: HandleResult = {
    ok: false,
    error: {
      type: ROOM_ERROR_TYPE.conflict,
      reason: 'the classroom has moved on',
    },
  };
  const router = createMessageRouter<
    RoomState,
    GameCommandContext,
    HandleResult
  >(commands)
    .on(ChooseLesson, (state, ctx, { payload }) => {
      const active = ClassroomBoard.from(state);
      if (
        selected(state) !== payload.game ||
        ctx.identity !== ClassroomHost.from(state) ||
        (active?.run ?? null) !== payload.run
      )
        return stale;
      const board =
        payload.lesson === null
          ? null
          : startLesson(payload.lesson, ctx.commandId);
      return { ok: true, events: [Presented({ board })] };
    })
    .on(ChangeLesson, (state, ctx, { payload }) => {
      const active = ClassroomBoard.from(state);
      if (
        !active ||
        ctx.identity !== ClassroomHost.from(state) ||
        selected(state) !== payload.game ||
        active.run !== payload.run ||
        active.moves.length !== payload.after
      )
        return stale;
      if (payload.change.kind === 'move' && active.moves.length >= 256)
        return stale;
      return {
        ok: true,
        events: [
          Presented({ board: applyLessonChange(active, payload.change) }),
        ],
      };
    });
  return { namespace: commands, router };
}

export const classroomEvents = {
  namespace: events,
  router: createMessageRouter<RoomState, void, RoomState>(events)
    .on(ClassroomOpened, (state, _ctx, { payload }) => ({
      ...state,
      ...ClassroomHost(payload.host),
      ...ClassroomBoard(null),
    }))
    .on(Presented, (state, _ctx, { payload }) => ({
      ...state,
      ...ClassroomBoard(payload.board),
    })),
};
