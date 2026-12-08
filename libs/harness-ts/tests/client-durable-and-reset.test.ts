import { describe, expect, test } from 'bun:test';
import {
  clearProductHarnessClientDurable,
  dumpProductHarnessClientStorage,
  restoreProductHarnessClientStorage,
} from '@libs/harness-ts/client-durable';
import { createHarnessClientNamespaces } from '@libs/harness-ts/client-namespace';

describe('harness per-actor namespace and durable storage isolation', () => {
  test('bumping one actor namespace leaves sibling actors unchanged', () => {
    const ns = createHarnessClientNamespaces();
    const aliceBefore = ns.namespace('alice');
    const bobBefore = ns.namespace('bob');
    ns.bump('alice');
    expect(ns.namespace('alice')).not.toBe(aliceBefore);
    expect(ns.namespace('bob')).toBe(bobBefore);
  });

  test('client storage snapshot separates localStorage and sessionStorage without cross-contamination', () => {
    const namespace = 'test_durable_sep_ns';
    clearProductHarnessClientDurable(namespace);
    try {
      globalThis.localStorage.setItem(`${namespace}.kv:theme`, 'dark');
      globalThis.sessionStorage.setItem(`${namespace}.draft`, 'hello');
      const snapshot = dumpProductHarnessClientStorage(namespace);
      expect(snapshot.local['kv:theme']).toBe('dark');
      expect(snapshot.local['draft']).toBeUndefined();
      expect(snapshot.session['draft']).toBe('hello');
      expect(snapshot.session['kv:theme']).toBeUndefined();

      clearProductHarnessClientDurable(namespace);
      expect(dumpProductHarnessClientStorage(namespace)).toEqual({
        local: {},
        session: {},
      });

      restoreProductHarnessClientStorage(namespace, snapshot);
      expect(globalThis.localStorage.getItem(`${namespace}.kv:theme`)).toBe(
        'dark'
      );
      expect(globalThis.sessionStorage.getItem(`${namespace}.draft`)).toBe(
        'hello'
      );
      expect(globalThis.localStorage.getItem(`${namespace}.draft`)).toBeNull();
    } finally {
      clearProductHarnessClientDurable(namespace);
    }
  });
});
