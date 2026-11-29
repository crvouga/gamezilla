import type { HarnessSystemSnapshot } from '@pkgs/harness-console-shared-ts/system-snapshot';
import type { Session } from '@pkgs/harness-root-shared-ts/runtime-types';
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
  readonly soundsOn: () => Promise<boolean>;
  readonly playedAudioSources: () => Promise<readonly unknown[]>;
  readonly audioState: () => Promise<
    readonly { source: unknown; status: AudioPlayerStatus }[]
  >;
  readonly audioFailures: () => Promise<number>;
  readonly failAudio: () => Promise<void>;
  readonly setReducedMotion: (reduced: boolean) => Promise<void>;
};

export type HarnessActor = {
  /** Native document URL capability; absent in the in-process DOM host. */
  readonly browser?: BrowserNavigation & {
    /** The native tab's loaded document, or null while it navigates. */
    readonly readyDocument: (
      timeoutMs: number
    ) => Promise<BrowserDocument | null>;
    readonly documentControls: (remainingMs: () => number) => DocumentControls;
  };
  readonly checkpoint?: ActorCheckpointPort;
  readonly device: HarnessDevice;
  readonly id: string;
  readonly ui: Driver;
  /**
   * A live browser's own mutation client, a write sent from the page as its
   * screen sends it; absent in the in-process host, whose client the
   * harness holds itself.
   */
  readonly mutations?: DeviceMutations;
  /**
   * The actor's local database, wherever the actor runs (in-process SQLite,
   * or inside a live browser), or `null` before the app has opened one.
   */
  readonly localSql: () => SqlTx | null;
  readonly executeStatements: ExecuteSqlStatements;
  /** Private session probe for server-verdict reads; never recorded in reports. */
  readonly sessionToken: () => Promise<string | null>;
  readonly deviceId: () => Promise<string | null>;
  /** The identity the device keeps for local work, a guest's included. */
  readonly memberId: () => Promise<string | null>;
  /** Open an app link (`/space/<id>`) the way a person pastes one. */
  readonly openLink: (path: string) => Promise<void>;
  /** The app route the actor is on — what "Copy link" would hand out. */
  readonly currentPath: () => Promise<string>;
  /** Change the injected viewport without restarting the app. */
  readonly setViewport: (size: {
    width: number;
    height: number;
  }) => Promise<void>;
};

export type ProductRuntime = {
  launchActor: (id: string, initialPath?: string) => Promise<HarnessActor>;
  resetActor: (id: string) => Promise<void>;
  /** App killed and reopened on the same device: storage and session survive. */
  restartActor: (id: string) => Promise<void>;
  /**
   * What the app kept on the device becomes unusable from its next opening.
   * A browser device has its real stored files damaged while the app is closed.
   */
  damageDeviceData: (id: string) => Promise<void>;
  disposeResources: () => Promise<void>;
};

/**
 * Results of actions whose outcome is only readable as data.
 * Written by an action, read back by the matching read function.
 */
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
  readonly session: Session;
  readonly harness: Harness;
  readonly actors: Map<string, HarnessActor>;
  readonly probes: ProductProbes;
  runtime: ProductRuntime;
};

function unwiredError(method: string): Error {
  return new Error(`product runtime: ${method} not wired`);
}

/** Runtime extras (`sql` / `ui` / `http`) merged onto the session ports. */
export function productExtra(s: ProductHarness): ProductExtra {
  return s.session.ports as unknown as ProductExtra;
}

export function createProductHarness(
  session: Session,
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
