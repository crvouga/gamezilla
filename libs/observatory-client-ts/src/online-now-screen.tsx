import {
  ONLINE_NOW_FILTERS,
  type OnlineNowFilter,
} from '@libs/observatory-shared-ts/live-session';
import { liveWatchPath } from '@libs/observatory-shared-ts/observatory-routes';
import { DecisionGate } from '@libs/permissions-client-ts/decision-gate';
import { useCan, useDecision } from '@libs/permissions-client-ts/use-can';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import { asKeyword } from '@pkgs/keyword-shared-ts/keyword';
import { createKvState } from '@pkgs/kv-root-client-ts/solid';
import { enumKvCodec } from '@pkgs/kv-root-shared-ts/kv-state-codec';
import { useRouter } from '@pkgs/ui-root-client-ts/app-router';
import type { JSX } from '@solidjs/web';
import { createSignal, Show } from 'solid-js';
import { OnlineNowScreenView } from './online-now-screen-view';
import { useOnlineNow } from './use-online-now';

const FILTER_KEY = asKeyword('observatory.online-now/filter');
const FILTER_CODEC = enumKvCodec<OnlineNowFilter>(
  asKeyword('observatory.online-now/value'),
  ONLINE_NOW_FILTERS
);

type OnlineNowRowsProps = {
  readonly filter: OnlineNowFilter;
  readonly search: string;
  readonly canWatch: boolean;
  readonly onFilterChange: (filter: OnlineNowFilter) => void;
  readonly onSearchChange: (search: string) => void;
  readonly onWatch: (sessionId: string) => void;
};

function OnlineNowRows(props: OnlineNowRowsProps): JSX.Element {
  const list = useOnlineNow(() => props.filter);
  return (
    <OnlineNowScreenView
      filter={props.filter}
      search={props.search}
      entries={list.entries()}
      loading={list.loading()}
      failed={list.failed()}
      canWatch={props.canWatch}
      onFilterChange={props.onFilterChange}
      onSearchChange={props.onSearchChange}
      onWatch={props.onWatch}
      onRetry={list.retry}
    />
  );
}

function OnlineNowContent(): JSX.Element {
  const router = useRouter();
  const watch = useCan(PERMISSION.observatoryWatch);
  const [filterKnown, setFilterKnown] = createSignal(false);
  const [filter, setFilter] = createKvState<OnlineNowFilter>({
    key: FILTER_KEY,
    default: 'everyone',
    codec: FILTER_CODEC,
    onHydrated: () => setFilterKnown(true),
  });
  const [search, setSearch] = createSignal('');
  const onWatch = (id: string) => router.push(liveWatchPath(id));
  return (
    <Show
      when={filterKnown()}
      fallback={
        <OnlineNowScreenView
          filter={filter()}
          search={search()}
          entries={undefined}
          loading={true}
          failed={false}
          canWatch={watch()}
          onFilterChange={(next) => setFilter(next)}
          onSearchChange={setSearch}
          onWatch={onWatch}
          onRetry={() => undefined}
        />
      }
    >
      <OnlineNowRows
        filter={filter()}
        search={search()}
        canWatch={watch()}
        onFilterChange={(next) => setFilter(next)}
        onSearchChange={setSearch}
        onWatch={onWatch}
      />
    </Show>
  );
}

/** `/admin/observatory/online`: wires `OnlineNowScreenView`. */
export function OnlineNowScreen(): JSX.Element {
  const decision = useDecision(PERMISSION.observatoryView);
  return (
    <DecisionGate
      decision={decision()}
      testId="observatory-denied"
      denied={(denial) => (
        <OnlineNowScreenView
          denial={denial}
          filter="everyone"
          search=""
          entries={undefined}
          loading={false}
          failed={false}
          canWatch={false}
          onFilterChange={() => undefined}
          onSearchChange={() => undefined}
          onWatch={() => undefined}
          onRetry={() => undefined}
        />
      )}
    >
      <OnlineNowContent />
    </DecisionGate>
  );
}
