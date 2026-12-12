import { afterEach, describe, expect, test } from 'bun:test';
import { ModerationProvider } from '@libs/moderation-client-ts/moderation-context';
import { shippedModerationRules } from '@libs/moderation-shared-ts/moderation-rules';
import { storedText } from '@libs/moderation-shared-ts/user-written';
import { FriendLiveSpaceJoin } from '@libs/spaces-client-ts/friend-live-space';
import { useFriendLiveSpace } from '@libs/spaces-client-ts/use-friend-live-space';
import { useIsFriendOfHostLocal } from '@libs/spaces-client-ts/use-is-friend-of-host-local';
import { useLiveSpaceTitles } from '@libs/spaces-client-ts/use-live-space-titles';
import { useLiveSpacesByPerson } from '@libs/spaces-client-ts/use-live-spaces-by-person';
import { useSpaceTitle } from '@libs/spaces-client-ts/use-space-column';
import { useSpaceHostUsername } from '@libs/spaces-client-ts/use-space-host-username';
import { useHasSpaceUserLocal } from '@libs/spaces-client-ts/use-space-join-access-flags';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { SyncEngineProvider } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import { INITIAL_SYNC_STATUS } from '@pkgs/sync-engine-client-ts/sync-status';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { cleanup, screen } from '@solidjs/testing-library';
import type { JSX } from '@solidjs/web';
import { flush } from 'solid-js';
import { syncEngineDouble, watchRows } from './sync-engine-double';

afterEach(cleanup);

const SPACE = 'space-1';
const HOST = 'host-1';
const FRIEND = 'friend-1';

type Row = Record<string, unknown>;

function localDatabase(rows: readonly Row[]) {
  let hydrated = false;
  const listeners = new Set<() => void>();
  const engine = syncEngineDouble({
    watch: watchRows(() => ({
      rows: () => (hydrated ? rows : []),
      hydrated: () => hydrated,
      subscribe: (listener) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    })),
    status: {
      getSnapshot: () => ({
        ...INITIAL_SYNC_STATUS,
        hasEverSynced: true,
        online: true,
      }),
      subscribe: () => () => undefined,
    },
  });
  return {
    engine,
    answer: (): void => {
      hydrated = true;
      for (const listener of listeners) listener();
      flush();
    },
  };
}

function mount(rows: readonly Row[], probe: () => JSX.Element) {
  const db = localDatabase(rows);
  renderWithI18n(() => (
    <SyncEngineProvider value={db.engine}>
      <ModerationProvider rules={shippedModerationRules()}>
        {probe()}
      </ModerationProvider>
    </SyncEngineProvider>
  ));
  return db;
}

function Reading(props: {
  readonly loading: boolean;
  readonly value: unknown;
}): JSX.Element {
  return (
    <>
      <span data-testid="loading">{String(props.loading)}</span>
      <span data-testid="value">{JSON.stringify(props.value)}</span>
    </>
  );
}

function text(id: string): string {
  return screen.getByTestId(id).textContent ?? '';
}

type Case = {
  readonly name: string;
  readonly rows: readonly Row[];
  readonly settled: unknown;
  readonly probe: () => JSX.Element;
};

function ColumnProbe(): JSX.Element {
  const column = useSpaceTitle(SPACE);
  return (
    <Reading loading={column.isLoading()} value={storedText(column.value())} />
  );
}

function HostUsernameProbe(): JSX.Element {
  const host = useSpaceHostUsername(SPACE);
  return (
    <Reading loading={host.isLoading()} value={storedText(host.username())} />
  );
}

function FriendLiveSpaceProbe(): JSX.Element {
  const friend = useFriendLiveSpace(FRIEND);
  return <Reading loading={friend.isLoading()} value={friend.live()} />;
}

function LiveTitlesProbe(): JSX.Element {
  const live = useLiveSpaceTitles();
  return <Reading loading={live.isLoading()} value={[...live.titles()]} />;
}

function LiveSpacesProbe(): JSX.Element {
  const live = useLiveSpacesByPerson();
  return <Reading loading={live.isLoading()} value={[...live.byPerson()]} />;
}

function HasSpaceUserProbe(): JSX.Element {
  const read = useHasSpaceUserLocal(SPACE, FRIEND);
  return <Reading loading={read.isLoading()} value={read.has()} />;
}

function FriendOfHostProbe(): JSX.Element {
  const read = useIsFriendOfHostLocal(HOST, null, FRIEND);
  return <Reading loading={read.isLoading()} value={read.isFriend()} />;
}

const CASES: readonly Case[] = [
  {
    name: 'a space column',
    rows: [{ id: SPACE, title: 'Friday' }],
    settled: 'Friday',
    probe: ColumnProbe,
  },
  {
    name: 'a space host username',
    rows: [{ username: 'ada' }],
    settled: 'ada',
    probe: HostUsernameProbe,
  },
  {
    name: 'a friend live space',
    rows: [{ id: SPACE, host_account_id: FRIEND, host_member_id: null }],
    settled: { spaceId: SPACE, hosting: true },
    probe: FriendLiveSpaceProbe,
  },
  {
    name: 'the live space titles',
    rows: [{ id: SPACE, title: 'Friday' }],
    settled: [[SPACE, 'Friday']],
    probe: LiveTitlesProbe,
  },
  {
    name: 'the live spaces by person',
    rows: [
      {
        id: SPACE,
        host_account_id: HOST,
        host_member_id: null,
        space_id: SPACE,
        user_id: FRIEND,
      },
    ],
    settled: [
      [HOST, { spaceId: SPACE, hosting: true }],
      [FRIEND, { spaceId: SPACE, hosting: false }],
    ],
    probe: LiveSpacesProbe,
  },
  {
    name: 'a space membership',
    rows: [{ id: `${SPACE}:${FRIEND}` }],
    settled: true,
    probe: HasSpaceUserProbe,
  },
  {
    name: 'a friendship with the host',
    rows: [{ id: 'friendship' }],
    settled: true,
    probe: FriendOfHostProbe,
  },
];

describe('space reads before the local database answers', () => {
  for (const spec of CASES) {
    test(`${spec.name} reports loading, then its answer`, () => {
      const db = mount(spec.rows, spec.probe);
      expect(text('loading')).toBe('true');
      db.answer();
      expect(text('loading')).toBe('false');
      expect(text('value')).toBe(JSON.stringify(spec.settled));
    });
  }

  test('an unanswered column is unknown, and an answered empty one is a settled none', () => {
    const db = mount([], ColumnProbe);
    expect(text('loading')).toBe('true');
    expect(text('value')).toBe('null');
    db.answer();
    expect(text('loading')).toBe('false');
    expect(text('value')).toBe('null');
  });
});

describe('a friend row trailing control', () => {
  test('shows no default until the local database has answered', () => {
    const time = createHarnessClock();
    const db = mount([], () => (
      <ClockProvider clock={time.clock} timers={time.timers}>
        <ThemeProvider fixedLayout={{ width: 390, height: 844 }}>
          <FriendLiveSpaceJoin
            hostAccountId={FRIEND}
            fallback={<span data-testid="chevron" />}
          />
        </ThemeProvider>
      </ClockProvider>
    ));
    expect(screen.queryByTestId('chevron')).toBeNull();
    db.answer();
    expect(screen.queryByTestId('chevron')).not.toBeNull();
  });
});
