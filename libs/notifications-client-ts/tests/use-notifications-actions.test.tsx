import { afterEach, describe, expect, test } from 'bun:test';
import {
  InboxChoiceRefused,
  inboxChoiceFailure,
} from '@libs/notifications-client-ts/inbox-choice-failure';
import {
  type NotificationsActions,
  useNotificationsActions,
} from '@libs/notifications-client-ts/use-notifications-actions';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import type { MutationClient } from '@pkgs/sync-engine-client-ts/create-mutation-client';
import { MutationClientContext } from '@pkgs/sync-engine-client-ts/mutation-client-context';
import { SyncEngineProvider } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import type { SyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-port';
import { INITIAL_SYNC_STATUS } from '@pkgs/sync-engine-client-ts/sync-status';
import type { OperationOutcome } from '@pkgs/sync-engine-results-shared-ts/operation-outcome';
import type { MutateResult } from '@pkgs/sync-engine-shared-ts/mutations-types';
import { cleanup, render } from '@solidjs/testing-library';

afterEach(cleanup);

type Submission = { readonly name: string; readonly args: unknown };

function mountActions(options: {
  readonly mutate: (name: string) => MutateResult;
  readonly outcome?: () => OperationOutcome<unknown> | null;
}) {
  const time = createHarnessClock();
  const submitted: Submission[] = [];
  const opened: unknown[] = [];
  const client = {
    mutate: async (mutation: { name: string }, args: unknown) => {
      submitted.push({ name: mutation.name, args });
      return options.mutate(mutation.name);
    },
  } as unknown as MutationClient;
  const engine = {
    status: {
      getSnapshot: () => INITIAL_SYNC_STATUS,
      subscribe: () => () => undefined,
    },
    watch: () => undefined,
    openOperation: (_def: unknown, selection: unknown) => {
      opened.push(selection);
      return {
        getSnapshot: () => options.outcome?.() ?? null,
        subscribe: () => () => undefined,
      };
    },
  } as unknown as SyncEngine;
  let actions: NotificationsActions | undefined;
  function Probe() {
    actions = useNotificationsActions();
    return null;
  }
  render(() => (
    <ClockProvider clock={time.clock} timers={time.timers}>
      <SyncEngineProvider value={engine}>
        <MutationClientContext value={client}>
          <Probe />
        </MutationClientContext>
      </SyncEngineProvider>
    </ClockProvider>
  ));
  return { actions: actions!, submitted, opened, time };
}

const ACCEPTED: MutateResult = { ok: true, mutationId: 'm1' };
const OFFLINE: MutateResult = {
  ok: false,
  failures: [
    {
      rule: 'markNotificationRead',
      code: 'OFFLINE',
      message: 'This action needs a connection.',
    },
  ],
};

async function failureOf(run: Promise<void>): Promise<unknown> {
  try {
    await run;
  } catch (error) {
    return error;
  }
  return null;
}

describe('the inbox choices are engine mutations', () => {
  test('each choice submits its mutation with the notification id', async () => {
    const { actions, submitted } = mountActions({ mutate: () => ACCEPTED });
    await actions.markRead('n1');
    await actions.archive('n2');
    await actions.dismiss('n3');
    await actions.markAllRead();
    expect(submitted).toEqual([
      { name: 'markNotificationRead', args: { notificationId: 'n1' } },
      { name: 'archiveNotification', args: { notificationId: 'n2' } },
      { name: 'dismissNotification', args: { notificationId: 'n3' } },
      { name: 'markAllNotificationsRead', args: {} },
    ]);
  });

  test('a choice made without a connection is told it needs one', async () => {
    const { actions } = mountActions({ mutate: () => OFFLINE });
    const error = await failureOf(actions.markRead('n1'));
    expect(error).toBeInstanceOf(InboxChoiceRefused);
    expect(inboxChoiceFailure(error, false)).toBe('connection-missing');
  });

  test('a refusal by the inbox is a refusal, not a missing connection', async () => {
    const { actions } = mountActions({
      mutate: () => ({
        ok: false,
        failures: [
          {
            rule: 'archiveNotification',
            code: 'NOTIFICATIONS_NOT_FOUND',
            message: 'Notification not found',
          },
        ],
      }),
    });
    const error = await failureOf(actions.archive('gone'));
    expect(inboxChoiceFailure(error, true)).toBe('refused');
  });
});

describe('performing a notification action', () => {
  test('resolves once the server operation succeeded', async () => {
    const { actions, submitted, opened } = mountActions({
      mutate: () => ACCEPTED,
      outcome: () => ({ phase: 'succeeded', result: { notificationId: 'n1' } }),
    });
    await actions.performAction('n1', 'accept');
    expect(submitted).toEqual([
      {
        name: 'performNotificationAction',
        args: { notificationId: 'n1', actionId: 'accept' },
      },
    ]);
    expect(opened).toEqual([{ mutationId: 'm1' }]);
    expect(actions.lastActionId()).toBe('m1');
  });

  test('rejects with the server refusal and its message', async () => {
    const { actions } = mountActions({
      mutate: () => ACCEPTED,
      outcome: () => ({
        phase: 'rejected',
        code: 'FRIENDS_FORBIDDEN',
        message: 'Friend request is not pending.',
      }),
    });
    const error = await failureOf(actions.performAction('n1', 'accept'));
    expect(error).toBeInstanceOf(InboxChoiceRefused);
    expect((error as Error).message).toBe('Friend request is not pending.');
    expect(inboxChoiceFailure(error, true)).toBe('refused');
  });

  test('without a connection nothing is submitted to wait on', async () => {
    const { actions, opened } = mountActions({ mutate: () => OFFLINE });
    const error = await failureOf(actions.performAction('n1', 'accept'));
    expect(inboxChoiceFailure(error, false)).toBe('connection-missing');
    expect(opened).toEqual([]);
    expect(actions.lastActionId()).toBeNull();
  });

  test('an outcome that cannot be known rejects as a failure', async () => {
    const { actions } = mountActions({
      mutate: () => ACCEPTED,
      outcome: () => ({ phase: 'unresolved', reason: 'unknown_outcome' }),
    });
    const error = await failureOf(actions.performAction('n1', 'accept'));
    expect(inboxChoiceFailure(error, true)).toBe('failed');
  });

  test('an operation that never settles fails after its wait', async () => {
    const { actions, time } = mountActions({
      mutate: () => ACCEPTED,
      outcome: () => ({ phase: 'accepted', executing: true }),
    });
    const pending = failureOf(actions.performAction('n1', 'accept'));
    await Promise.resolve();
    await Promise.resolve();
    time.clock.advance(30_000);
    const error = await pending;
    expect(error).toBeInstanceOf(Error);
    expect(inboxChoiceFailure(error, true)).toBe('failed');
  });
});
