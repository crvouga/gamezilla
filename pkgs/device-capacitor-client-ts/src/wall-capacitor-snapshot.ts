import { Capacitor } from '@capacitor/core';

export function usesIosSnapshotSql(): boolean {
  return Capacitor.getPlatform() === 'ios';
}

export function iosSecureStorageReady(): boolean {
  return Capacitor.isPluginAvailable('SecureStoragePlugin');
}
