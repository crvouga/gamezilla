import type { ProductHarnessSession } from '@pkgs/harness-console-shared-ts/ports';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { EmptyState } from '@pkgs/ui-root-client-ts/empty-state';
import { IconButton } from '@pkgs/ui-root-client-ts/icon-button';
import { MonitorIcon, ServerIcon, XIcon } from '@pkgs/ui-root-client-ts/icons';
import { ResponsiveSurface } from '@pkgs/ui-root-client-ts/responsive-surface';
import { StackHorizontal, StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { useToast } from '@pkgs/ui-root-client-ts/toaster';
import { createSignal, For, Show } from 'solid-js';
import { InspectorRow } from './inspector-row';
import { createLiveReading } from './live-reading';

const ICON_SIZE = 'sm';
const GLYPH_SIZE = 'sm';

type NodeRow = {
  readonly id: string;
  readonly kind: 'client' | 'server';
};

function NodeRowView(props: {
  readonly row: NodeRow;
  readonly busy: boolean;
  readonly onRemove: (row: NodeRow) => void;
}) {
  return (
    <InspectorRow
      label={props.row.id}
      leading={
        <Show
          when={props.row.kind === 'client'}
          fallback={<ServerIcon size={GLYPH_SIZE} />}
        >
          <MonitorIcon size={GLYPH_SIZE} />
        </Show>
      }
      trailing={
        <IconButton
          label={`Remove ${props.row.id}`}
          size={ICON_SIZE}
          disabled={props.busy}
          onClick={() => props.onRemove(props.row)}
        >
          <XIcon size={GLYPH_SIZE} />
        </IconButton>
      }
    />
  );
}

function useTopologyRows(session: () => ProductHarnessSession) {
  return createLiveReading(() => {
    const live = session();
    return {
      read: (): readonly NodeRow[] => [
        ...[...live.clients.keys()].map((id) => ({
          id,
          kind: 'client' as const,
        })),
        ...[...live.servers.keys()].map((id) => ({
          id,
          kind: 'server' as const,
        })),
      ],
      subscribe: (listener) => live.subscribe(listener),
    };
  });
}

function TopologyAddButtons(props: {
  readonly busy: boolean;
  readonly onAddClient: () => void;
  readonly onAddServer: () => void;
}) {
  return (
    <StackHorizontal align="center" gap="sm">
      <Button
        size="sm"
        title="Add client"
        disabled={props.busy}
        onClick={props.onAddClient}
      />
      <Button
        size="sm"
        title="Add server"
        disabled={props.busy}
        onClick={props.onAddServer}
      />
    </StackHorizontal>
  );
}

function TopologyNodeList(props: {
  readonly rows: readonly NodeRow[];
  readonly busy: boolean;
  readonly onRemove: (row: NodeRow) => void;
}) {
  return (
    <Show
      when={props.rows.length > 0}
      fallback={
        <EmptyState
          variant="compact"
          title="No clients and no servers"
          body="Add a client to use the app, and a server to answer it."
        />
      }
    >
      <StackVertical>
        <For each={props.rows}>
          {(row) => (
            <NodeRowView
              row={row}
              busy={props.busy}
              onRemove={props.onRemove}
            />
          )}
        </For>
      </StackVertical>
    </Show>
  );
}

export function ProductHarnessTopologySurface(props: {
  readonly session: ProductHarnessSession;
  readonly open: boolean;
  readonly onClose: () => void;
}) {
  const toast = useToast();
  const [busy, setBusy] = createSignal(false);
  const rows = useTopologyRows(() => props.session);

  const run = (work: () => Promise<unknown>, failed: string): void => {
    setBusy(true);
    void work()
      .catch((err: unknown) => {
        const reason = err instanceof Error ? err.message : String(err);
        toast.error(`${failed}: ${reason}`);
      })
      .finally(() => setBusy(false));
  };

  const remove = (row: NodeRow): void => {
    run(
      () =>
        row.kind === 'client'
          ? props.session.removeClient(row.id)
          : props.session.removeServer(row.id),
      `Couldn't remove ${row.id}`
    );
  };

  return (
    <>
      <ResponsiveSurface
        visible={props.open}
        onClose={props.onClose}
        title="Instances"
        label="Harness instances"
        size="small"
        stackId="product-harness-topology"
      >
        <StackVertical gap="lg">
          <TopologyAddButtons
            busy={busy()}
            onAddClient={() =>
              run(() => props.session.addClient(), "Couldn't add a client")
            }
            onAddServer={() =>
              run(() => props.session.addServer(), "Couldn't add a server")
            }
          />
          <TopologyNodeList rows={rows()} busy={busy()} onRemove={remove} />
        </StackVertical>
      </ResponsiveSurface>
    </>
  );
}
