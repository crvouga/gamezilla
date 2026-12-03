import { syntheticUserPath } from '@libs/observatory-shared-ts/observatory-routes';
import { DecisionGate } from '@libs/permissions-client-ts/decision-gate';
import { useDenialView } from '@libs/permissions-client-ts/denial-surface';
import { useCan, useDecision } from '@libs/permissions-client-ts/use-can';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import { syntheticPopulationDirectory } from '@libs/synthetic-population-shared-ts/population-queries';
import type { SyntheticPopulationDirectoryPage } from '@libs/synthetic-population-shared-ts/population-views';
import { useRouter } from '@pkgs/ui-root-client-ts/app-router';
import type { JSX } from '@solidjs/web';
import { createMemo, createSignal } from 'solid-js';
import type { EveryCommand } from './every-synthetic-user-controls';
import { SyntheticUsersScreenView } from './synthetic-users-screen-view';
import { usePopulationOperations } from './use-population-operations';
import { usePopulationRead } from './use-population-read';
import { useSyntheticPopulationOverview } from './use-synthetic-population-overview';

function useDirectoryPages() {
  const [search, setSearch] = createSignal('');
  const [cursors, setCursors] = createSignal<readonly (string | null)[]>([
    null,
  ]);
  const read = usePopulationRead(syntheticPopulationDirectory, () => ({
    q: search(),
    cursor: cursors().at(-1) ?? null,
  }));
  const shown = createMemo<SyntheticPopulationDirectoryPage | undefined>(
    (previous) => read.shown() ?? previous,
    undefined
  );
  return {
    page: { ...read, shown },
    search,
    cursors,
    find(value: string) {
      setCursors([null]);
      setSearch(value);
    },
    previous: () => setCursors((list) => list.slice(0, -1)),
    next: (cursor: string) => setCursors((list) => [...list, cursor]),
  };
}

function SyntheticUsersContent(): JSX.Element {
  const operations = usePopulationOperations();
  const router = useRouter();
  const inspect = useCan(PERMISSION.syntheticPopulationInspect);
  const control = useDecision(PERMISSION.syntheticPopulationControl);
  const controlDenial = useDenialView({
    get decision() {
      return control();
    },
    testId: 'synthetic-population-control-denied',
  });
  const population = useSyntheticPopulationOverview();
  const pages = useDirectoryPages();
  return (
    <SyntheticUsersScreenView
      search={pages.search()}
      onSearch={pages.find}
      page={pages.page.shown()}
      loading={pages.page.loading()}
      failed={pages.page.failed()}
      onRetry={() => {
        void population.reread();
        void pages.page.reread();
      }}
      pageNumber={pages.cursors().length}
      onPrevious={pages.cursors().length > 1 ? pages.previous : undefined}
      onNext={(() => {
        const next = pages.page.shown()?.nextCursor;
        return next ? () => pages.next(next) : undefined;
      })()}
      overview={population.shown()}
      canInspect={inspect()}
      onOpenUser={(id) => router.push(syntheticUserPath(id))}
      canControl={control().allowed}
      controlDenial={control().allowed ? undefined : controlDenial()}
      onCommandAll={(command: EveryCommand) => operations.commandEvery(command)}
    />
  );
}

/** `/admin/observatory/synthetic-users/directory`: wires `SyntheticUsersScreenView`. */
export function SyntheticUsersScreen(): JSX.Element {
  const decision = useDecision(PERMISSION.syntheticPopulationView);
  return (
    <DecisionGate
      decision={decision()}
      testId="synthetic-population-denied"
      denied={(denial) => (
        <SyntheticUsersScreenView
          denial={denial}
          search=""
          onSearch={() => undefined}
          page={undefined}
          loading={false}
          failed={false}
          onRetry={() => undefined}
          pageNumber={1}
          overview={undefined}
          canInspect={false}
          onOpenUser={() => undefined}
          canControl={false}
          onCommandAll={async () => undefined}
        />
      )}
    >
      <SyntheticUsersContent />
    </DecisionGate>
  );
}
