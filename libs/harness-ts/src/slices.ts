import { CLIENT_CONFIG_SUB } from '@libs/app-config-shared-ts/sub';
import { AUTH_SUB } from '@libs/auth-shared-ts/sub';
import { PERMISSIONS_SUB } from '@libs/permissions-shared-ts/sub';
import type { SubClient } from '@libs/sub-client-ts/client';
import { composeSubs } from '@libs/sub-shared-ts/compose';
import type { SubManifest } from '@libs/sub-shared-ts/manifest';
import type { SubServer } from '@libs/sub-shared-ts/server';
import type { EnvTime } from '@libs/sub-shared-ts/sync';
import { SYNTHETIC_POPULATION_ADMIN_SERVER } from '@libs/synthetic-population-server-ts/admin-server';
import { SYNTHETIC_POPULATION_SUB } from '@libs/synthetic-population-shared-ts/sub';
import type { PlusMembershipOffer } from '@pkgs/billing-root-shared-ts/offer';
import type { MembershipProviders } from '@pkgs/billing-root-shared-ts/providers';
import type {
  CatalogAction,
  CatalogProperty,
} from '@pkgs/harness-root-shared-ts/effect';
import type { RoomServicePort } from '@pkgs/room-root-shared-ts/room-service';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import type { ExternalReads } from '@pkgs/sync-engine-server-ts/external-reads';
import { withHome } from './bare-home-client';
import type {
  HarnessComposition,
  HarnessEmailLinks,
  HarnessRoomGateway,
  HarnessRoomNode,
} from './composition';
import type { ProductHarness } from './harness';

export type HarnessSlice = {
  readonly name: SliceName;
  readonly sub?: SubManifest;
  readonly client?: SubClient;
  readonly server?: (deps: {
    readonly billing: MembershipProviders | null;
    readonly rooms: RoomServicePort;
    readonly externalReads?: () => ExternalReads | null;
    readonly app: ReturnType<typeof composeSubs>;
  }) => SubServer;
  readonly roomNode?: (
    env: EnvTime,
    gateway: HarnessRoomGateway
  ) => HarnessRoomNode;
  readonly seedServer?: (sqlClient: SqlClient) => Promise<void>;
  readonly beforeScenario?: (s: ProductHarness) => Promise<void>;
  readonly billingOffer?: PlusMembershipOffer;
  readonly emailLinks?: HarnessEmailLinks;
  readonly properties?: readonly CatalogProperty<ProductHarness>[];
  readonly actions?: readonly CatalogAction<ProductHarness>[];
};

export const SLICE_ORDER = [
  'auth',
  'profile',
  'account-privacy',
  'client-config',
  'spaces',
  'friends',
  'notifications',
  'search',
  'game-puzzle',
  'puzzle-catalogue',
  'games',
  'game-session',
  'billing',
  'permissions',
  'synthetic-population',
  'observatory',
] as const;

export type GameSliceName = `game:${string}`;

export type SliceName =
  | Exclude<(typeof SLICE_ORDER)[number], 'games'>
  | GameSliceName;

const isGameSlice = (name: SliceName): name is GameSliceName =>
  name.startsWith('game:');

export const AUTH_HARNESS_SLICE: HarnessSlice = {
  name: 'auth',
  sub: AUTH_SUB,
};

export const CLIENT_CONFIG_HARNESS_SLICE: HarnessSlice = {
  name: 'client-config',
  sub: CLIENT_CONFIG_SUB,
};

export const PERMISSIONS_HARNESS_SLICE: HarnessSlice = {
  name: 'permissions',
  sub: PERMISSIONS_SUB,
};

export const SYNTHETIC_POPULATION_DIRECTORY_HARNESS_SLICE: HarnessSlice = {
  name: 'synthetic-population',
  sub: SYNTHETIC_POPULATION_SUB,
  server: () => SYNTHETIC_POPULATION_ADMIN_SERVER,
};

export const PLATFORM_HARNESS_SLICES: readonly HarnessSlice[] = [
  AUTH_HARNESS_SLICE,
  CLIENT_CONFIG_HARNESS_SLICE,
  PERMISSIONS_HARNESS_SLICE,
  SYNTHETIC_POPULATION_DIRECTORY_HARNESS_SLICE,
];

function only<T>(
  slices: readonly HarnessSlice[],
  pick: (slice: HarnessSlice) => T | undefined,
  what: string
): T | undefined {
  const found = slices
    .map(pick)
    .filter((value): value is T => value !== undefined);
  if (found.length > 1) {
    throw new Error(
      `composeHarnessSlices: more than one slice provides ${what}`
    );
  }
  return found[0];
}

export function composeHarnessSlices(
  name: string,
  slices: readonly HarnessSlice[]
): HarnessComposition {
  const byName = new Map<SliceName, HarnessSlice>(
    PLATFORM_HARNESS_SLICES.map((slice) => [slice.name, slice])
  );
  const listed = new Set<SliceName>();
  for (const slice of slices) {
    if (listed.has(slice.name)) {
      throw new Error(`composeHarnessSlices: duplicate slice '${slice.name}'`);
    }
    listed.add(slice.name);
    byName.set(slice.name, slice);
  }
  const ordered = SLICE_ORDER.flatMap((key) => {
    if (key === 'games')
      return [...byName.values()].filter((slice) => isGameSlice(slice.name));
    const slice = byName.get(key);
    return slice === undefined ? [] : [slice];
  });
  const roomNode = only(ordered, (s) => s.roomNode, 'a room node');
  const billingOffer = only(ordered, (s) => s.billingOffer, 'a billing offer');
  const emailLinks = only(
    ordered,
    (s) => s.emailLinks,
    'emailed sign-in links'
  );
  const seeds = ordered.flatMap((s) =>
    s.seedServer === undefined ? [] : [s.seedServer]
  );
  const baselines = ordered.flatMap((s) =>
    s.beforeScenario === undefined ? [] : [s.beforeScenario]
  );
  const app = composeSubs(
    ordered.flatMap((s) => (s.sub === undefined ? [] : [s.sub]))
  );
  return {
    name,
    app,
    clients: withHome(
      ordered.flatMap((s) => (s.client === undefined ? [] : [s.client]))
    ),
    servers: (deps) =>
      ordered.flatMap((s) =>
        s.server === undefined ? [] : [s.server({ ...deps, app })]
      ),
    ...(roomNode === undefined ? {} : { roomNode }),
    ...(billingOffer === undefined ? {} : { billingOffer }),
    ...(emailLinks === undefined ? {} : { emailLinks }),
    seedServer: async (sqlClient) => {
      for (const seed of seeds) await seed(sqlClient);
    },
    beforeScenario: async (surface) => {
      for (const baseline of baselines) await baseline(surface);
    },
    properties: ordered.flatMap((s) => s.properties ?? []),
    actions: ordered.flatMap((s) => s.actions ?? []),
  };
}
