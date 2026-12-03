import {
  HARNESS_APP_VIEW,
  type HarnessPanelRef,
  harnessPanels,
  resolveHarnessView,
} from '@pkgs/harness-console-shared-ts/harness-windows';
import type { ProductHarnessSession } from '@pkgs/harness-console-shared-ts/ports';
import { type Accessor, createMemo, untrack } from 'solid-js';
import type { HarnessConsoleNav } from './debugger-chrome';
import { createLiveReading } from './live-reading';

export type HarnessView = {
  readonly revision: Accessor<number>;
  readonly panels: Accessor<readonly HarnessPanelRef[]>;
  readonly shownId: Accessor<string | null>;
  readonly shown: Accessor<HarnessPanelRef | null>;
  readonly show: (panel: string) => void;
};

export type HarnessViewSession = Pick<
  ProductHarnessSession,
  'revision' | 'subscribe' | 'snapshotRestoring'
> & {
  readonly clients: ReadonlyMap<string, unknown>;
  readonly servers: ReadonlyMap<string, unknown>;
  readonly rooms: ReadonlyMap<string, unknown>;
};

function samePanels(
  a: readonly HarnessPanelRef[],
  b: readonly HarnessPanelRef[]
): boolean {
  return a.length === b.length && a.every((ref, at) => ref.id === b[at]?.id);
}

function useSessionRevision(
  session: Accessor<HarnessViewSession>
): Accessor<number> {
  return createLiveReading(() => {
    const current = session();
    return {
      read: () => current.revision,
      subscribe: (listener) => current.subscribe(listener),
    };
  });
}

function useHarnessPanels(
  session: Accessor<HarnessViewSession>,
  revision: Accessor<number>
): Accessor<readonly HarnessPanelRef[]> {
  const clients = createMemo<readonly string[]>((before) => {
    revision();
    return session().snapshotRestoring
      ? (before ?? [])
      : [...session().clients.keys()];
  });
  return createMemo(
    () => {
      revision();
      return harnessPanels({
        clients: clients(),
        servers: [...session().servers.keys()],
        rooms: [...session().rooms.keys()],
      });
    },
    { equals: samePanels }
  );
}

export function useHarnessView(
  session: Accessor<HarnessViewSession>,
  nav: Accessor<HarnessConsoleNav>,
  extra: Accessor<readonly string[]> = () => []
): HarnessView {
  const revision = useSessionRevision(session);
  const panels = useHarnessPanels(session, revision);
  const ids = createMemo(() => [
    ...panels().map((panel) => panel.id),
    ...extra(),
    HARNESS_APP_VIEW,
  ]);
  const shownId = createMemo(() => resolveHarnessView(nav().show, ids()));
  const show = (panel: string): void => {
    if (panel !== untrack(shownId)) untrack(nav).onShow(panel, 'push');
  };
  return {
    revision,
    panels,
    shownId,
    shown: createMemo(
      () => panels().find((panel) => panel.id === shownId()) ?? null
    ),
    show,
  };
}
