// @io-wall-ok dynamic
import type { ClipboardPort } from '@pkgs/device-shared-ts/clipboard';
import type { HapticsPort } from '@pkgs/device-shared-ts/haptics';
import {
  createVibrationHaptics,
  noopHaptics,
} from '@pkgs/device-shared-ts/haptics';
import type { NetworkStatePort } from '@pkgs/device-shared-ts/network-state';
import { createWebAppLifecycle } from '@pkgs/device-shared-ts/web-app-lifecycle';
import { createWebNetworkStatePort } from '@pkgs/device-shared-ts/web-network-state';
import type { AppLifecycle } from '@pkgs/sync-engine-shared-ts/app-lifecycle';

type BrowserGlobals = {
  navigator?: BrowserNavigator | undefined;
  window?: BrowserWindow | undefined;
  document?: BrowserDocument | undefined;
};

type BrowserNavigator = {
  onLine?: boolean;
  connection?: { type?: string };
  userAgent?: string;
  vibrate?: (pattern: number | readonly number[]) => boolean;
  clipboard?: { writeText(text: string): Promise<void> };
};

type BrowserWindow = {
  addEventListener(type: string, listener: () => void): void;
  removeEventListener(type: string, listener: () => void): void;
};

type BrowserDocument = {
  visibilityState: string;
  addEventListener(type: string, listener: () => void): void;
};

function isObjectValue(value: unknown): value is object {
  return typeof value === 'object' && value !== null;
}

function isBooleanValue(value: unknown): boolean {
  return typeof value === 'boolean';
}

function isStringValue(value: unknown): boolean {
  return typeof value === 'string';
}

function isFunctionValue(value: unknown): boolean {
  return typeof value === 'function';
}

function optionalMember(
  target: object,
  key: string,
  check: (value: unknown) => boolean
): boolean {
  const member: unknown = Reflect.get(target, key);
  return member === undefined || check(member);
}

function requiredMember(
  target: object,
  key: string,
  check: (value: unknown) => boolean
): boolean {
  return check(Reflect.get(target, key));
}

function isConnectionValue(value: unknown): boolean {
  return isObjectValue(value) && optionalMember(value, 'type', isStringValue);
}

function isClipboardValue(value: unknown): boolean {
  return (
    isObjectValue(value) && requiredMember(value, 'writeText', isFunctionValue)
  );
}

function isNavigatorValue(value: unknown): value is BrowserNavigator {
  return (
    isObjectValue(value) &&
    optionalMember(value, 'onLine', isBooleanValue) &&
    optionalMember(value, 'connection', isConnectionValue) &&
    optionalMember(value, 'userAgent', isStringValue) &&
    optionalMember(value, 'vibrate', isFunctionValue) &&
    optionalMember(value, 'clipboard', isClipboardValue)
  );
}

function isWindowValue(value: unknown): value is BrowserWindow {
  return (
    isObjectValue(value) &&
    requiredMember(value, 'addEventListener', isFunctionValue) &&
    requiredMember(value, 'removeEventListener', isFunctionValue)
  );
}

function isDocumentValue(value: unknown): value is BrowserDocument {
  return (
    isObjectValue(value) &&
    requiredMember(value, 'visibilityState', isStringValue) &&
    requiredMember(value, 'addEventListener', isFunctionValue)
  );
}

// Reads a live browser global by name, keeping the object reference so that
// later reads (navigator.onLine, document.visibilityState) stay current. The
// value is only exposed when it has the shape this module relies on.
function readGlobal<T>(
  key: string,
  isType: (value: unknown) => value is T
): T | undefined {
  const value: unknown = Reflect.get(globalThis, key);
  return isType(value) ? value : undefined;
}

function browser(): BrowserGlobals {
  return {
    navigator: readGlobal('navigator', isNavigatorValue),
    window: readGlobal('window', isWindowValue),
    document: readGlobal('document', isDocumentValue),
  };
}

export function wallWebHaptics(): HapticsPort {
  const nav = browser().navigator;
  const vibrate = nav?.vibrate;
  if (nav === undefined || typeof vibrate !== 'function') return noopHaptics();
  return createVibrationHaptics({
    vibrate: (pattern) => {
      try {
        return vibrate.call(nav, pattern);
      } catch {
        return false;
      }
    },
  });
}

export function wallWebNetworkStatePort(): NetworkStatePort {
  const nav = browser().navigator ?? {};
  const win = browser().window;
  if (win === undefined) {
    throw new Error('wallWebNetworkStatePort: window is not available');
  }
  return createWebNetworkStatePort({ navigator: nav, events: win });
}

export function wallWebAppLifecycle(): AppLifecycle {
  const doc = browser().document;
  const win = browser().window;
  if (doc === undefined || win === undefined) {
    throw new Error('wallWebAppLifecycle: document / window not available');
  }
  return createWebAppLifecycle({
    document: doc,
    window: {
      navigator: browser().navigator,
      addEventListener: win.addEventListener.bind(win),
    },
  });
}

export function wallWebClipboard(): ClipboardPort {
  return {
    writeText: (text) => {
      const clipboard = browser().navigator?.clipboard;
      if (clipboard === undefined) {
        return Promise.reject(new Error('clipboard unavailable'));
      }
      return clipboard.writeText(text);
    },
  };
}

export function wallWebUserAgent(): string | null {
  const agent = browser().navigator?.userAgent;
  return typeof agent === 'string' && agent.trim().length > 0
    ? agent.trim()
    : null;
}
