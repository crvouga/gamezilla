import type { ExternalReads } from '@pkgs/sync-engine-results-shared-ts/result-runner';
import type { ExternalEventHost } from './external-event-host';
import type { OperationHost } from './operation-host';

export type HostSlot<T> = {
  readonly current: () => T | null;
  readonly install: (host: T) => void;
};

export type ExternalReadsAccess = () => ExternalReads | null;

export type ServerHosts = {
  readonly operations: HostSlot<OperationHost>;
  readonly externalEvents: HostSlot<ExternalEventHost>;
  readonly externalReads: HostSlot<ExternalReads>;
};

function createHostSlot<T>(): HostSlot<T> {
  let installed: T | null = null;
  return {
    current: () => installed,
    install: (host) => {
      installed = host;
    },
  };
}

export function createServerHosts(): ServerHosts {
  return {
    operations: createHostSlot(),
    externalEvents: createHostSlot(),
    externalReads: createHostSlot(),
  };
}
