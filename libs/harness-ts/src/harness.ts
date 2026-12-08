import type { HarnessSystemSnapshot } from '@pkgs/harness-console-shared-ts/system-snapshot';
import type {
  Ports,
  Session,
} from '@pkgs/harness-root-shared-ts/runtime-types';
import type { AudioPlayerStatus } from '@pkgs/sounds-shared-ts/ports';
import type { SqlTx } from '@pkgs/sql-client-root-shared-ts/interface';
import type { ExecuteSqlStatements } from '@pkgs/sql-client-root-shared-ts/statements';
import type {
  BrowserDocument,
  DocumentControls,
} from '@pkgs/ui-testing-bun-webview-server-ts/remote-browser-driver';
import type { Driver } from '@pkgs/ui-testing-root-shared-ts/driver';
import type { BrowserNavigation } from './browser-navigation';
import type { ActorCheckpointPort } from './client-checkpoint';
import type { Harness } from './create-harness';
import type { ProductExtra } from './ports';
import type { DeviceMutations } from './webview-mutations';

export type HarnessDevice = {
  readonly clipboardWrites: () => Promise<readonly string[]>;
  readonly hapticCalls: () => Promise<readonly string[]>;
  readonly soundsOn: () => Promise<boolean>;
  readonly playedAudioSources: () => Promise<readonly unknown[]>;
  readonly audioState: () => Promise<
    readonly { source: unknown; status: AudioPlayerStatus }[]
  >;
  readonly audioFailures: () => Promise<number>;
  readonly failAudio: () => Promise<void>;
  readonly setReducedMotion: (reduced: boolean) => Promise<void>;
};

export type ActorNetworkPort = {
  readonly cut: () => Promise<void>;
  readonly restore: () => Promise<void>;
  readonly isOffline: () => boolean;
};

export type ActorExternalPagePort = {
  readonly isOpen: () => Promise<boolean>;
  readonly currentUrl: () => Promise<string | null>;
  readonly close: () => Promise<void>;
};

export type HarnessActor = {
  readonly browser?: BrowserNavigation & {
    readonly readyDocument: (
      timeoutMs: number
    ) => Promise<BrowserDocument | null>;
    readonly documentControls: (remainingMs: () => number) => DocumentControls;
  };
  readonly externalPage: ActorExternalPagePort;
  readonly checkpoint: ActorCheckpointPort;
  readonly device: HarnessDevice;
  readonly network: ActorNetworkPort;
  readonly id: string;
  readonly ui: Driver;
  readonly mutations: DeviceMutations;
  readonly localSql: () => SqlTx | null;
  readonly executeStatements: ExecuteSqlStatements;
  readonly sessionToken: () => Promise<string | null>;
  readonly deviceId: () => Promise<string | null>;
  readonly memberId: () => Promise<string | null>;
  readonly openLink: (path: string) => Promise<void>;
  readonly currentPath: () => Promise<string>;
  readonly setViewport: (size: {
    width: number;
    height: number;
  }) => Promise<void>;
};

export type ProductRuntime = {
  launchActor: (id: string, initialPath?: string) => Promise<HarnessActor>;
  resetActor: (id: string) => Promise<void>;
  restartActor: (id: string) => Promise<void>;
  damageDeviceData: (id: string) => Promise<void>;
  disposeResources: () => Promise<void>;
  configure?: (options: {
    readonly snapshot?: HarnessSystemSnapshot;
    readonly onDispose?: () => Promise<void>;
  }) => void;
};

export type ProductProbes = {
  snapshot: HarnessSystemSnapshot | null;
  investigationTrail?: unknown;
  recoveryAccountId?: string | null;
  environmentRelease?: {
    readonly releaseState: string;
    readonly checkState: string;
    readonly openState: string;
  };
  releaseFact?: 'passed' | 'failed' | 'unfinished' | 'release-check';
  tools?: unknown;
  deletedDeviceReply?: { status: number; body: unknown };
};

export type ProductHarness = {
  readonly session: ProductSession;
  readonly harness: Harness;
  readonly actors: Map<string, HarnessActor>;
  readonly probes: ProductProbes;
  runtime: ProductRuntime;
};

function unwiredError(method: string): Error {
  return new Error(`product runtime: ${method} not wired`);
}

const PRODUCT_EXTRA_KEYS = ['sql', 'ui', 'http', 'drainServerHttp'] as const;

function isProductExtra(value: unknown): value is ProductExtra {
  return (
    typeof value === 'object' &&
    value !== null &&
    PRODUCT_EXTRA_KEYS.every((key) => key in value)
  );
}

export type ProductSession = Session<Ports & ProductExtra>;

function hasProductPorts(session: Session): session is ProductSession {
  return isProductExtra(session.ports);
}

export function productSessionOf(session: Session): ProductSession {
  if (!hasProductPorts(session))
    throw new Error('product session is missing its product ports');
  return session;
}

export function productExtra(s: ProductHarness): ProductExtra {
  return s.session.ports;
}

export function createProductHarness(
  session: ProductSession,
  harness: Harness
): ProductHarness {
  const actors = new Map<string, HarnessActor>();
  const runtime: ProductRuntime = {
    launchActor: () => Promise.reject(unwiredError('launchActor')),
    resetActor: () => Promise.reject(unwiredError('resetActor')),
    restartActor: () => Promise.reject(unwiredError('restartActor')),
    damageDeviceData: () => Promise.reject(unwiredError('damageDeviceData')),
    disposeResources: () => Promise.reject(unwiredError('disposeResources')),
  };
  return {
    session,
    harness,
    actors,
    probes: { snapshot: null },
    runtime,
  };
}
