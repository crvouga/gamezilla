import { afterEach, beforeAll, expect, mock, test } from 'bun:test';
import {
  OtherRefusedChanges,
  RefusedChangeCard,
  RefusedChangeNotice,
} from '@libs/app-env-client-ts/refused-change-notice';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { MutationClientContext } from '@pkgs/sync-engine-client-ts/mutation-client-context';
import { SyncEngineProvider } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import type { SyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-port';
import type { WriteRefusal } from '@pkgs/sync-engine-client-ts/write-outcome-reads';
import { acknowledgeWriteRejectionMutation } from '@pkgs/sync-engine-shared-ts/acknowledge-write-rejection';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { cleanup, fireEvent } from '@solidjs/testing-library';
import { flush } from 'solid-js';
import { mutationClientDouble, syncEngineDouble } from './sync-engine-double';

beforeAll(() => RefusedChangeCard.preload());
afterEach(cleanup);

const RENAME_REFUSED: WriteRefusal = {
  mutationId: 'rename-1',
  mutationName: 'renameSpace',
  code: 'SPACE_TITLE_NOT_ALLOWED',
  message: 'That space name is not allowed.',
  meta: null,
};

const UNKNOWN_REFUSED: WriteRefusal = {
  mutationId: 'other-1',
  mutationName: 'somethingNew',
  code: 'FORBIDDEN',
  message: 'policy denied: rule spaces.rename at depth 3',
  meta: null,
};

function refusalsEngine(initial: readonly WriteRefusal[]) {
  let rows = initial;
  const listeners = new Set<() => void>();
  const engine = syncEngineDouble({
    unheardRefusals: () => ({
      getSnapshot: () => rows,
      getHydrated: () => true,
      subscribe: (listener: () => void) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    }),
  });
  const set = (next: readonly WriteRefusal[]): void => {
    rows = next;
    for (const listener of listeners) listener();
    flush();
  };
  return { engine, set };
}

const RENAME_AGAIN_REFUSED: WriteRefusal = {
  mutationId: 'rename-2',
  mutationName: 'renameSpace',
  code: 'FORBIDDEN',
  message: 'policy denied',
  meta: null,
};

const AVATAR_REFUSED: WriteRefusal = {
  mutationId: 'avatar-1',
  mutationName: 'patchAvatar',
  code: 'FORBIDDEN',
  message: 'policy denied',
  meta: null,
};

function renderNotices(
  engine: SyncEngine,
  toldElsewhere: readonly string[] = []
) {
  const mutate = mock(async () => ({ ok: true as const, mutationId: 'ack' }));
  const client = mutationClientDouble({ mutate });
  const time = createHarnessClock();
  renderWithI18n(() => (
    <ClockProvider clock={time.clock} timers={time.timers}>
      <ThemeProvider fixedLayout={{ width: 390, height: 844 }}>
        <SyncEngineProvider value={engine}>
          <MutationClientContext value={client}>
            <StackVertical testId="place-space">
              <RefusedChangeNotice
                mutations={[
                  'renameSpace',
                  'stopSpace',
                  'leaveSpace',
                  'startSpace',
                  'publishPuzzleContent',
                ]}
                toldElsewhere={toldElsewhere}
              />
            </StackVertical>
            <StackVertical testId="place-sync">
              <OtherRefusedChanges />
            </StackVertical>
          </MutationClientContext>
        </SyncEngineProvider>
      </ThemeProvider>
    </ClockProvider>
  ));
  return { mutate };
}

const PLACES = {
  space: Handles.refusedChangesHere,
  sync: Handles.refusedChangesElsewhere,
};

function noticesIn(place: keyof typeof PLACES): readonly HTMLElement[] {
  return [
    ...document.querySelectorAll<HTMLElement>(
      `[data-testid="${PLACES[place]}"]:not([inert]) [data-testid="${Handles.refusedChange}"]`
    ),
  ];
}

function dismiss(notice: HTMLElement | undefined): void {
  const control = notice?.querySelector<HTMLElement>(
    '[data-component="NoticeDismiss"]'
  );
  if (control === null || control === undefined) throw new Error('no dismiss');
  fireEvent.click(control);
}

test('a refused change is told over the page it lives on, moving none of it, says what and why, and stays until dismissed', () => {
  const { engine, set } = refusalsEngine([
    RENAME_REFUSED,
    RENAME_AGAIN_REFUSED,
  ]);
  const { mutate } = renderNotices(engine);
  const [rename, ...rest] = noticesIn('space');
  expect(rest).toHaveLength(0);
  expect(rename?.getAttribute('data-component')).toBe('Notice');
  expect(rename?.getAttribute('data-tone')).toBe('warning');
  expect(rename?.textContent).toContain("Your space wasn't renamed");
  expect(rename?.textContent).toContain('That space name is not allowed.');
  expect(rename?.textContent).toContain('The change was undone.');
  expect(rename?.getAttribute('data-mutation')).toBe('renameSpace');
  expect(rename?.getAttribute('data-code')).toBe('SPACE_TITLE_NOT_ALLOWED');
  expect(noticesIn('sync')).toHaveLength(0);
  expect(
    document.querySelector('[data-component="DismissibleBanner"]')
  ).toBeNull();
  expect(mutate).not.toHaveBeenCalled();

  dismiss(rename);
  expect(mutate).toHaveBeenCalledWith(acknowledgeWriteRejectionMutation, {
    mutationId: RENAME_REFUSED.mutationId,
  });
  expect(noticesIn('space').map((n) => n.textContent ?? '')).toEqual([
    expect.stringContaining('This request was not saved.'),
  ]);

  set([RENAME_AGAIN_REFUSED, AVATAR_REFUSED, UNKNOWN_REFUSED]);
  const sync = noticesIn('sync').map((node) => node.textContent ?? '');
  expect(sync).toEqual([expect.stringContaining("A change wasn't saved")]);
  expect(sync.join(' ')).toContain(
    'This request was not saved. Check the current details before trying again.'
  );
  expect(sync.join(' ')).not.toContain('policy denied');
  dismiss(noticesIn('sync')[0]);
  expect(mutate).toHaveBeenLastCalledWith(acknowledgeWriteRejectionMutation, {
    mutationId: UNKNOWN_REFUSED.mutationId,
  });
  expect(noticesIn('sync')).toHaveLength(0);
});

// regression: missing-space-refusal-claims-restoration
test.each(['stopSpace', 'leaveSpace', 'renameSpace'])(
  'a missing space refusal for %s never claims the space was restored',
  (mutationName) => {
    const { engine } = refusalsEngine([
      {
        mutationId: '01a15f12-f11a-777a-bce2-f15100106781',
        mutationName,
        code: 'SPACE_NOT_FOUND',
        message: 'Space not found.',
        meta: null,
      },
    ]);
    const { mutate } = renderNotices(engine);
    const [notice] = noticesIn('space');
    expect(notice?.textContent).toContain('That space could not be found');
    expect(notice?.textContent).toContain(
      'choose another space from the lobby'
    );
    expect(notice?.textContent).not.toContain('undone');
    expect(notice?.textContent).not.toContain("wasn't ended");
    expect(notice?.textContent).not.toContain("didn't leave");
    expect(noticesIn('sync')).toHaveLength(0);
    dismiss(notice);
    expect(noticesIn('space')).toHaveLength(0);
    expect(mutate).toHaveBeenCalledWith(acknowledgeWriteRejectionMutation, {
      mutationId: '01a15f12-f11a-777a-bce2-f15100106781',
    });
  }
);

test('publication refusal details select safe local guidance without rendering remote text', () => {
  // regression: puzzle-publication-refusal-details-lost
  const { engine } = refusalsEngine([
    {
      mutationId: 'pack-publication-after-River-withdrawal',
      mutationName: 'publishPuzzleContent',
      code: 'PUZZLE_PUBLICATION_INVALID',
      message: 'private SQL diagnostic from server',
      meta: JSON.stringify({
        issues: [
          { code: 'PACK_PUZZLE_UNAVAILABLE', message: 'untrusted issue text' },
        ],
      }),
    },
  ]);
  renderNotices(engine);
  const [notice] = noticesIn('space');
  expect(notice?.textContent).toContain('no longer available');
  expect(notice?.textContent).toContain('Your pack draft is kept.');
  expect(notice?.textContent).toContain('then choose Publish');
  expect(notice?.textContent).not.toContain('private SQL');
  expect(notice?.textContent).not.toContain('untrusted issue text');
  expect(noticesIn('sync')).toHaveLength(0);
});

test('a new space refused because its id belongs to another account says so and what to do next', () => {
  // regression: new-space-refusal-after-sign-in-says-nothing
  const { engine } = refusalsEngine([
    {
      mutationId: 'create-after-sign-in',
      mutationName: 'startSpace',
      code: 'SPACE_TAKEN',
      message: 'This space already belongs to another account.',
      meta: null,
    },
  ]);
  const { mutate } = renderNotices(engine);
  const [notice] = noticesIn('space');
  expect(notice?.textContent).toContain("Your new space wasn't created");
  expect(notice?.textContent).toContain('before signing in');
  expect(notice?.textContent).toContain('start a new space');
  expect(notice?.textContent).not.toContain('Check the current details');
  expect(noticesIn('sync')).toHaveLength(0);
  dismiss(notice);
  expect(mutate).toHaveBeenCalledWith(acknowledgeWriteRejectionMutation, {
    mutationId: 'create-after-sign-in',
  });
});

test('a new space refused for the hosting limit is told by the invitation, not again as an unexplained notice', () => {
  // regression: hosting-limit-refusal-reappears-every-visit
  const { engine } = refusalsEngine([
    {
      mutationId: 'create-over-limit',
      mutationName: 'startSpace',
      code: 'limit_reached',
      message: 'Limit reached: hostedSpaces',
      meta: null,
    },
  ]);
  renderNotices(engine, ['limit_reached']);
  expect(noticesIn('space')).toHaveLength(0);
  expect(noticesIn('sync')).toHaveLength(0);
});
