import { advanceAttemptHistory } from '@libs/game-puzzle-shared-ts/attempt-history';
import {
  type AttemptCommand,
  type AttemptHistory,
  type ContentAttempt,
  decodeAttemptHistory,
} from '@libs/game-puzzle-shared-ts/attempt-types';
import { changePuzzleAttemptMutation } from '@libs/game-puzzle-shared-ts/change-attempt-mutation';
import { useContentGame } from '@libs/puzzle-draft-client-ts/game-context';
import { useContentLibraryState } from '@libs/puzzle-draft-client-ts/library-context';
import { boundedAttemptsAsync } from '@pkgs/async-root-shared-ts/bounded-iteration';
import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { useMutationClient } from '@pkgs/sync-engine-client-ts/mutation-client-context';
import { usePendingOperation } from '@pkgs/ui-root-client-ts/pending-navigation';
import { useCreateId } from '@pkgs/uuid-client-ts/solid';
import { type Accessor, createEffect, createSignal } from 'solid-js';

type QueuedChange = {
  readonly command: AttemptCommand;
  readonly parentId: string;
  readonly positionId: string;
};

type Expected = {
  readonly history: AttemptHistory;
  readonly positionId: string;
};

type Latest<T> = {
  readonly shown: () => T;
  readonly set: (next: T) => void;
};

const MAX_CHANGES_PER_DRAIN = 10_000;

function createLatest<T>(initial: T): Latest<T> & { readonly latest: () => T } {
  const [shown, show] = createSignal<{ readonly value: T }>({ value: initial });
  let latest = initial;
  return {
    shown: (): T => shown().value,
    latest: () => latest,
    set: (next: T): void => {
      latest = next;
      show({ value: next });
    },
  };
}

function createChangeSender(ports: {
  readonly attempt: Accessor<ContentAttempt>;
  readonly onRefused: (message: string, command: AttemptCommand) => void;
}) {
  const { t } = useLingui();
  const game = useContentGame();
  const mutations = useMutationClient();
  const queue: QueuedChange[] = [];
  const sending = createLatest(false);
  let generation = 0;
  const unsaved = () =>
    t`The change was not saved. Your previous position is still kept. Try again.`;
  const drop = (): void => {
    generation += 1;
    queue.length = 0;
  };
  const sendHead = async (run: number): Promise<boolean> => {
    const next = queue[0];
    if (next === undefined) return false;
    const result = await mutations
      .mutate(changePuzzleAttemptMutation(game.catalog), {
        attemptId: ports.attempt().id,
        parentId: next.parentId,
        positionId: next.positionId,
        command: next.command,
      })
      .catch(() => null);
    if (run !== generation) return false;
    if (result?.ok !== true) {
      drop();
      ports.onRefused(result?.failures[0]?.message ?? unsaved(), next.command);
      return false;
    }
    queue.shift();
    return true;
  };
  const sendQueued = async (run: number): Promise<void> => {
    await boundedAttemptsAsync(MAX_CHANGES_PER_DRAIN, async () =>
      (await sendHead(run)) ? undefined : true
    );
  };
  const start = (): void => {
    if (sending.latest() || queue.length === 0) return;
    sending.set(true);
    void sendQueued(generation).finally(() => {
      sending.set(false);
    });
  };
  return {
    sending: sending.shown,
    idle: () => queue.length === 0 && !sending.latest(),
    drop,
    push(change: QueuedChange): void {
      queue.push(change);
      start();
    },
  };
}

type ChangeSender = ReturnType<typeof createChangeSender>;

function watchAdoption(
  expected: Latest<Expected | null>,
  sender: ChangeSender,
  attempt: Accessor<ContentAttempt>,
  positions: Accessor<readonly { readonly id: string }[]>
): void {
  createEffect(
    () => {
      const head = expected.shown();
      return (
        head !== null &&
        !sender.sending() &&
        attempt().current_position_id === head.positionId &&
        positions().some((entry) => entry.id === head.positionId)
      );
    },
    (adopted) => {
      if (adopted && sender.idle()) expected.set(null);
    }
  );
}

function advanceOrNull(
  game: ReturnType<typeof useContentGame>,
  definition: Accessor<string>,
  base: AttemptHistory,
  command: AttemptCommand
): AttemptHistory | null {
  try {
    return advanceAttemptHistory({
      game: game.content,
      definition: definition(),
      history: base,
      command,
    });
  } catch {
    return null;
  }
}

export function useContentAttemptChange(
  attempt: Accessor<ContentAttempt>,
  definition: Accessor<string>
) {
  const game = useContentGame();
  const data = useContentLibraryState();
  const createId = useCreateId();
  const expected = createLatest<Expected | null>(null);
  const [error, setError] = createSignal<string | null>(null);
  const [last, setLast] = createSignal<AttemptCommand | null>(null);
  const sender = createChangeSender({
    attempt,
    onRefused: (message, command) => {
      setLast(command);
      setError(message);
      expected.set(null);
    },
  });
  const savedHistory = (): AttemptHistory | null => {
    const id = attempt().current_position_id;
    const saved = data.play().positions.find((entry) => entry.id === id);
    return saved === undefined ? null : decodeAttemptHistory(saved.history);
  };
  watchAdoption(expected, sender, attempt, () => data.play().positions);
  const execute = (command: AttemptCommand): void => {
    const head = expected.latest();
    const base = head?.history ?? savedHistory();
    if (base === null) return;
    const history = advanceOrNull(game, definition, base, command);
    if (history === null) return;
    const positionId = createId();
    setError(null);
    expected.set({ history, positionId });
    sender.push({
      command,
      parentId: head?.positionId ?? attempt().current_position_id,
      positionId,
    });
  };
  const pending = () => expected.shown() !== null;
  usePendingOperation(pending, () => {
    sender.drop();
    expected.set(null);
  });
  return {
    expected: () => expected.shown()?.history ?? null,
    pending,
    error,
    execute,
    retry: (): void => {
      const command = last();
      if (command !== null) execute(command);
    },
  };
}
