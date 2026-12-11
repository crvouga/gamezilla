import type { DevMenuPort } from '@libs/app-root-shared-ts/ports';
import type { SyncLeasePort } from '@libs/app-root-shared-ts/sync-lease-port';
import type { ModerationRules } from '@libs/moderation-shared-ts/moderation-rules';
import type {
  ChannelsCtx,
  OpenSqlClient,
  ServerHttp,
} from '@libs/sub-shared-ts/sync';
import type { AuthClientPort } from '@pkgs/auth-root-shared-ts/auth-client-port';
import type { StoreBillingPort } from '@pkgs/billing-root-shared-ts/store-billing-port';
import type { Clock, Timers } from '@pkgs/clock-shared-ts/types';
import type { ClipboardPort } from '@pkgs/device-shared-ts/clipboard';
import type { HapticsPort } from '@pkgs/device-shared-ts/haptics';
import type { MotionPreferencePort } from '@pkgs/device-shared-ts/motion-preference';
import type { NetworkStatePort } from '@pkgs/device-shared-ts/network-state';
import type { Kv } from '@pkgs/kv-root-shared-ts/interface';
import type { ObjectStore } from '@pkgs/object-store-root-shared-ts/interface';
import type { PubSub } from '@pkgs/pubsub-root-shared-ts/interface';
import type { Topic } from '@pkgs/pubsub-root-shared-ts/topic';
import type { ClientTransport } from '@pkgs/room-root-shared-ts/transport';
import type { SecureStorageStore } from '@pkgs/secure-storage-root-shared-ts/secure-storage-store';
import type { AudioPlaybackPort } from '@pkgs/sounds-shared-ts/ports';
import type { AppLifecycle } from '@pkgs/sync-engine-shared-ts/app-lifecycle';
import type { OpenExternalUrl } from '@pkgs/ui-root-client-ts/external-url';
import type { CreateId, Random } from '@pkgs/uuid-shared-ts/create-id';
import type { SessionIdentityPort } from '@pkgs/uuid-shared-ts/session-identity';
import type { ClientPubSubArgs } from './create-client-pubsub';

export type CreateRoomTransportArgs = {
  readonly topic: string;
  readonly module: string;
  readonly apiUrl: string;
  readonly identity: string;
  readonly installId: string;
  readonly clientId: string;
  readonly getSessionToken: () => string | null | Promise<string | null>;
  readonly clock: Clock;
  readonly timers: Timers;
  readonly random: Random;
};

export type CreateRoomTransport = (
  args: CreateRoomTransportArgs
) => ClientTransport;

export type AnimationFramePort = {
  readonly request: (callback: (timestampMs: number) => void) => number;
  readonly cancel: (handle: number) => void;
};

export type GeolocationCoords = {
  readonly latitude: number;
  readonly longitude: number;
};

export type GeolocationPort = {
  readonly getCurrentPosition: () => Promise<GeolocationCoords>;
};

export function createNoopDevMenuPort(): DevMenuPort {
  return { registerItems: () => Promise.resolve() };
}

export type ClientEnv = {
  readonly motion: MotionPreferencePort;
  readonly clock: Clock;
  readonly timers: Timers;
  readonly frame: AnimationFramePort;
  readonly createId: CreateId;
  readonly random: Random;
  readonly seed: bigint;
  readonly server: ServerHttp;
  readonly events: PubSub;
  readonly createPubSub: (args: ClientPubSubArgs) => PubSub | null;
  readonly canSubscribe?: (topic: Topic, ctx: ChannelsCtx) => boolean;
  readonly openSqlClient: OpenSqlClient;
  readonly syncLease: SyncLeasePort;
  readonly sessionIdentity?: SessionIdentityPort;
  readonly reconcileIntervalMs?: number;
  readonly kv: Kv;
  readonly secureStorage: SecureStorageStore;
  readonly room: CreateRoomTransport;
  readonly network: NetworkStatePort;
  readonly lifecycle: AppLifecycle;
  readonly clipboard: ClipboardPort;
  readonly haptics: HapticsPort;
  readonly audio: AudioPlaybackPort;
  readonly devMenu: DevMenuPort;
  readonly objectStore: ObjectStore;
  readonly serverUrl: string;
  readonly origin: () => string;
  readonly hardReload: (path: string) => void;
  readonly resetLocalStorage?: (returnTo?: string) => Promise<void>;
  readonly geolocation?: GeolocationPort;
  readonly createAuthClient: (http: ServerHttp) => AuthClientPort;
  readonly emailSignIn?: boolean;
  readonly openExternalUrl: OpenExternalUrl;
  readonly shareLink?: (path: string) => Promise<void>;
  readonly hostedBillingAvailable?: boolean;
  readonly storeBilling?: StoreBillingPort;
  readonly resolveDatabaseName: (args: { readonly userId: string }) => string;
  readonly moderation: ModerationRules;
};
