// @io-wall-ok random network storage platform dynamic

import { wallClock, wallTimers } from '@pkgs/clock-shared-ts/wall';
import { createCacheApiObjectStore } from '@pkgs/object-store-opfs-shared-ts/impl-cache-api';
import { ObjectStoreImplInMemory } from '@pkgs/object-store-root-shared-ts/impl-in-memory';
import '@pkgs/tailwind-shared-ts/tailwind.css';
import '@pkgs/ui-root-client-ts/tokens.css';
import '@pkgs/ui-root-client-ts/hosts.css';
import type { HttpClient } from '@pkgs/http-client-shared-ts/types';
import { browserDetails } from './browser-details';
import { mountBugReports } from './mount-bug-reports';
import type { ConnectionPort, MotionPort } from './ports';
import type { ShakePreferenceStore } from './storage';
import { browserPort } from './wall-browser';
import { browserScreenshotPort } from './wall-screenshot';

const PREPARE_AFTER_MS = 8000;
const SHAKE_PREFERENCE_KEY = 'feedback:shake-preference';

function browserShakePreferenceStore(): ShakePreferenceStore {
  return {
    read() {
      const value = globalThis.localStorage.getItem(SHAKE_PREFERENCE_KEY);
      return value === 'on' || value === 'off' ? value : null;
    },
    write(value) {
      globalThis.localStorage.setItem(SHAKE_PREFERENCE_KEY, value);
    },
  };
}

type PermissionedMotion = {
  requestPermission?: () => Promise<'granted' | 'denied'>;
};

function isPermissionedMotion(value: unknown): value is PermissionedMotion {
  return (
    typeof value === 'function' &&
    (!('requestPermission' in value) ||
      typeof value.requestPermission === 'function')
  );
}

function motionConstructor(): PermissionedMotion | undefined {
  const found: unknown = Reflect.get(globalThis, 'DeviceMotionEvent');
  return isPermissionedMotion(found) ? found : undefined;
}

function browserMotion(): MotionPort {
  const motion = motionConstructor();
  const ask = motion?.requestPermission?.bind(motion);
  return {
    available: motion !== undefined && matchMedia('(pointer: coarse)').matches,
    needsPermission: ask !== undefined,
    requestPermission: async () =>
      ask === undefined || (await ask()) === 'granted',
    subscribe(listener) {
      const onMotion = (event: DeviceMotionEvent) => {
        const moved = event.accelerationIncludingGravity;
        if (moved?.x == null || moved.y == null || moved.z == null) return;
        listener({ x: moved.x, y: moved.y, z: moved.z });
      };
      addEventListener('devicemotion', onMotion);
      return () => removeEventListener('devicemotion', onMotion);
    },
  };
}

const browserConnection: ConnectionPort = {
  online: () => navigator.onLine,
  subscribe(listener) {
    addEventListener('online', listener);
    addEventListener('offline', listener);
    return () => {
      removeEventListener('online', listener);
      removeEventListener('offline', listener);
    };
  },
};

export function bootBrowserBugReports(options: {
  readonly endpoint: string;
  readonly build?: string;
  readonly startApplication: () => Promise<unknown>;
  readonly applicationErrorEvent?: string;
  readonly http?: HttpClient;
}) {
  const host = document.createElement('aside');
  host.setAttribute('data-component', 'BugReportHost');
  document.body.append(host);
  const screenshot = browserScreenshotPort(document);
  const bugReports = mountBugReports({
    window,
    document,
    host,
    endpoint: options.endpoint,
    http: options.http ?? { fetch: globalThis.fetch.bind(globalThis) },
    store:
      'caches' in globalThis
        ? createCacheApiObjectStore({
            baseDir: 'bug-reports',
            caches: globalThis.caches,
          })
        : new ObjectStoreImplInMemory(),
    clock: wallClock,
    timers: wallTimers,
    createId: () => crypto.randomUUID(),
    screenshot,
    connection: browserConnection,
    motion: browserMotion(),
    shakePreference: browserShakePreferenceStore(),
    providers: browserDetails(window, options.build ?? 'unknown'),
    browser: browserPort(window),
    ...(options.applicationErrorEvent
      ? { applicationErrorEvent: options.applicationErrorEvent }
      : {}),
  });
  wallTimers.setTimeout(screenshot.prepare, PREPARE_AFTER_MS);
  const failed = (error: unknown): void => {
    window.dispatchEvent(new ErrorEvent('error', { error }));
  };
  try {
    void options.startApplication().catch(failed);
  } catch (error) {
    failed(error);
  }
  return bugReports;
}
