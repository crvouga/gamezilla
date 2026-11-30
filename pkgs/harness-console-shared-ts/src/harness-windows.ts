import {
  coerceHarnessChromeKind,
  formatHarnessNodeLabel,
  type HarnessChromeKind,
  parseHarnessNodeAddress,
} from './node';

export type HarnessTopology = {
  readonly clients: readonly string[];
  readonly servers: readonly string[];
  readonly rooms: readonly string[];
};

export type HarnessPanelRef = {
  readonly id: string;
  readonly kind: HarnessChromeKind;
  readonly node: string | null;
  readonly title: string;
};

export const HARNESS_BALANCER_PANEL = 'lb';
export const HARNESS_PUBSUB_PANEL = 'events';

export function harnessPanelId(
  kind: 'client' | 'server' | 'room',
  node: string
): string {
  return `${kind}:${node}`;
}

export function harnessPanelKind(panel: string): HarnessChromeKind {
  return coerceHarnessChromeKind(parseHarnessNodeAddress(panel).kind);
}

function ref(kind: HarnessChromeKind, node: string | null): HarnessPanelRef {
  const id =
    node === null || kind === 'lb' || kind === 'events'
      ? kind
      : harnessPanelId(kind, node);
  return { id, kind, node, title: formatHarnessNodeLabel({ id, kind }) };
}

export function harnessPanels(
  topology: HarnessTopology
): readonly HarnessPanelRef[] {
  return [
    ...topology.clients.map((id) => ref('client', id)),
    ref('lb', null),
    ...topology.servers.map((id) => ref('server', id)),
    ref('events', null),
    ...topology.rooms.map((id) => ref('room', id)),
  ];
}

export function harnessEmulatorPanelId(emulator: string): string {
  return `emulator:${emulator}`;
}

function isClient(panel: string): boolean {
  return parseHarnessNodeAddress(panel).kind === 'client';
}

export const HARNESS_APP_VIEW = 'harness';

export function resolveHarnessView(
  wanted: string | null,
  panels: readonly string[]
): string | null {
  if (wanted !== null && panels.includes(wanted)) return wanted;
  return (
    panels.find(isClient) ??
    panels.find((panel) => panel === HARNESS_APP_VIEW) ??
    panels[0] ??
    null
  );
}

export function shownHarnessClient(view: string | null): string | null {
  if (view === null || !isClient(view)) return null;
  return parseHarnessNodeAddress(view).instanceId;
}
