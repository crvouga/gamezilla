import { describe, expect, test } from 'bun:test';
import { resolveConnectivityStatus } from '@libs/app-root-client-ts/resolve-connectivity-status';

const base = {
  browserOnline: true,
  syncOnline: true,
  syncError: false,
  connection: 'connected',
  hasSynced: true,
} as const;

describe('resolveConnectivityStatus', () => {
  test('device offline wins over anything but a live connection', () => {
    expect(
      resolveConnectivityStatus({
        ...base,
        browserOnline: false,
        syncError: true,
      })
    ).toBe('offline');
    expect(
      resolveConnectivityStatus({
        ...base,
        browserOnline: false,
        hasSynced: false,
      })
    ).toBe('offline');
  });

  test('a live synced connection is online even if the browser says offline', () => {
    expect(resolveConnectivityStatus({ ...base, browserOnline: false })).toBe(
      'online'
    );
  });

  test('working offline → offline even when device is online', () => {
    expect(resolveConnectivityStatus({ ...base, workingOffline: true })).toBe(
      'offline'
    );
  });

  test('sync error or server unreachable while device is online → warning, not offline', () => {
    expect(resolveConnectivityStatus({ ...base, syncError: true })).toBe(
      'warning'
    );
    expect(resolveConnectivityStatus({ ...base, syncOnline: false })).toBe(
      'warning'
    );
  });

  test('disconnected sync while device is online → pending, not offline', () => {
    expect(
      resolveConnectivityStatus({ ...base, connection: 'disconnected' })
    ).toBe('pending');
  });

  test('connected + synced → online, otherwise pending', () => {
    expect(resolveConnectivityStatus(base)).toBe('online');
    expect(resolveConnectivityStatus({ ...base, hasSynced: false })).toBe(
      'pending'
    );
    expect(resolveConnectivityStatus({ ...base, connection: 'syncing' })).toBe(
      'pending'
    );
  });
});
