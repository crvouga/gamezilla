import { STACK_BILLING_TEST_KEY } from '@libs/sub-shared-ts/harness-constants';
import { defineProperty } from '@pkgs/harness-root-shared-ts/define-property';
import { defineRuntime } from '@pkgs/harness-root-shared-ts/define-runtime';
import { defineSystem } from '@pkgs/harness-root-shared-ts/define-system';
import type { Driver } from '@pkgs/ui-testing-root-shared-ts/driver';
import { errors } from '@pkgs/ui-testing-root-shared-ts/observations';
import {
  partition,
  resetActor,
  restartApp,
  restoreActorConnection,
  restoreNetwork,
  spawnActor,
  uiOp,
} from './actions';
import { describeWhereabouts } from './actor-whereabouts';
import { bunWebviewRuntime } from './bun-webview';
import type { HarnessComposition } from './composition';
import { type CreateHarnessOptions, createHarness } from './create-harness';
import { expectShellShown, shellShown } from './driver-gestures';
import type { HarnessActor, ProductHarness, ProductSession } from './harness';
import { createProductHarness, productSessionOf } from './harness';
import { inProcessRuntime } from './in-process';
import type { ProductExtra, ProductUi } from './ports';
import { captureSnapshot } from './probes';
import { atConfiguredGoogleHandoff } from './provider-handoff';
import { productServerActions } from './server-actions';
import { SHELL_SCENARIO_ACTIONS } from './shell-scenario-actions';
import { wireProductRuntime } from './wire-product-runtime';

const PRODUCT_EXTRA_KEYS = ['sql', 'ui', 'http', 'drainServerHttp'] as const;

function isProductExtra(value: unknown): value is ProductExtra {
  return (
    typeof value === 'object' &&
    value !== null &&
    PRODUCT_EXTRA_KEYS.every((key) => key in value)
  );
}

function extraOf(session: { readonly ports: unknown }): ProductExtra {
  const ports = session.ports;
  if (!isProductExtra(ports))
    throw new Error('product session is missing its product ports');
  return ports;
}

export const noErrorBoundaryAnyActor = defineProperty({
  name: 'noErrorBoundary',
  check: async (s: ProductHarness) => {
    const failures: string[] = [];
    for (const [id, handle] of s.actors) {
      const errs = await errors(s, () => handle.ui);
      const boundary = errs.filter((e) =>
        e.toLowerCase().includes('error boundary')
      );
      if (boundary.length > 0) {
        failures.push(`${id}: ${boundary.join('; ')}`);
      }
    }
    if (failures.length > 0) {
      throw new Error(failures.join(' | '));
    }
  },
});

const WALL_TIME_SETTLE_MS = 30_000;

async function chromeVisible(
  ui: Pick<Driver, 'get'>,
  host: ProductUi['kind']
): Promise<boolean> {
  if (host === 'solid-dom') return await shellShown(ui);
  return await expectShellShown(ui, WALL_TIME_SETTLE_MS).then(
    () => true,
    () => false
  );
}

type ChromeHarness = {
  readonly actors: ReadonlyMap<string, Pick<HarnessActor, 'browser' | 'ui'>>;
  readonly session: { readonly ports: Pick<ProductExtra, 'http' | 'ui'> };
};

async function isActorChromeVisible(
  handle: Pick<HarnessActor, 'browser' | 'ui'>,
  extra: Pick<ProductExtra, 'http' | 'ui'>
): Promise<boolean> {
  const handoff = () => atConfiguredGoogleHandoff(handle.browser, extra.http);
  if (await handoff()) return true;
  const controls =
    handle.browser?.documentControls(() => WALL_TIME_SETTLE_MS) ?? handle.ui;
  return (await chromeVisible(controls, extra.ui.kind)) || (await handoff());
}

async function describeActorPlace(
  handle: Pick<HarnessActor, 'browser' | 'ui'>,
  extra: Pick<ProductExtra, 'http'>
): Promise<string> {
  return describeWhereabouts({
    browser: handle.browser,
    appOrigin:
      extra.http.kind === 'in-process'
        ? null
        : new URL(extra.http.origin).origin,
    html: () => handle.ui.snapshotHtml(),
  });
}

export const globalActionMenuAlwaysVisible = defineProperty({
  name: 'globalActionMenuAlwaysVisible',
  check: async (s: ChromeHarness) => {
    const extra = s.session.ports;
    const activeId =
      extra.ui.kind === 'solid-dom'
        ? extra.ui.session?.activeActorId()
        : undefined;
    const missing: string[] = [];
    const places: string[] = [];
    for (const [id, handle] of s.actors) {
      if (activeId !== undefined && id !== activeId) continue;
      if (await isActorChromeVisible(handle, extra)) continue;
      missing.push(id);
      places.push(`${id} at ${await describeActorPlace(handle, extra)}`);
    }
    if (missing.length > 0) {
      throw new Error(
        `global action menu not visible for actor(s): ${missing.join(', ')} — ${places.join('; ')}`
      );
    }
  },
});

async function createProductSurface(
  session: ProductSession,
  composition: HarnessComposition,
  options: Pick<CreateHarnessOptions, 'secretValues' | 'sharedDataStore'>
): Promise<ProductHarness> {
  const extra = extraOf(session);
  const harness = await createHarness(session, {
    ...options,
    composition,
    serverSql: extra.sql,
    clientConfigOwner: extra.http.kind === 'stack' ? 'external' : 'this-server',
    ...(extra.serverRooms === undefined
      ? {}
      : { serverRooms: extra.serverRooms }),
    ...(extra.serverEvents === undefined
      ? {}
      : { serverEvents: extra.serverEvents }),
    ...(extra.http.kind === 'stack' && extra.stackStripe !== undefined
      ? {
          stackBilling: {
            origin: extra.http.billingOrigin,
            stripe: extra.stackStripe,
            secretKey: STACK_BILLING_TEST_KEY,
          },
        }
      : {}),
  });
  extra.drainServerHttp.current = () => harness.drainServerFetch();
  await harness.spawnServer();
  await composition.seedServer?.(harness.serverSql.sqlClient);
  const surface = createProductHarness(session, harness);
  await composition.beforeScenario?.(surface);
  wireProductRuntime(surface);
  surface.session.onDispose(() => surface.runtime.disposeResources());
  return surface;
}

export function defineProductSystem(
  composition: HarnessComposition,
  options: Pick<CreateHarnessOptions, 'secretValues' | 'sharedDataStore'> = {}
) {
  return defineSystem<ProductHarness>({
    name: `harness.${composition.name}`,
    runtimes: [
      defineRuntime({
        default: true,
        name: 'in-process',
        create: () => inProcessRuntime({ composition }),
      }),
      defineRuntime({
        name: 'bun-webview',
        create: () => bunWebviewRuntime({ composition }),
      }),
    ],
    properties: [
      noErrorBoundaryAnyActor,
      globalActionMenuAlwaysVisible,
      ...(composition.properties ?? []),
    ],
    actions: [
      spawnActor,
      resetActor,
      restartApp,
      partition,
      restoreNetwork,
      restoreActorConnection,
      uiOp,
      captureSnapshot,
      ...productServerActions,
      ...SHELL_SCENARIO_ACTIONS,
      ...(composition.actions ?? []),
    ],
    create: (session) =>
      createProductSurface(productSessionOf(session), composition, options),
  });
}

export type ProductSystem = ReturnType<typeof defineProductSystem>;
