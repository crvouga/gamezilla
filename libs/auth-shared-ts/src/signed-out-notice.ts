import type { SecureStorageStore } from '@pkgs/secure-storage-root-shared-ts/secure-storage-store';
import { writeSecureStorageItem } from '@pkgs/secure-storage-root-shared-ts/secure-storage-store';
import { SIGNED_OUT_NOTICE_KEY } from './auth-storage-keys';
import { isJsonRecord } from './linked-account-providers';

export type SignedOutNotice = {
  readonly unshared: number;
};

export function parseSignedOutNotice(
  raw: string | null
): SignedOutNotice | null {
  if (raw === null || raw.length === 0) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isJsonRecord(parsed)) return null;
    const unshared = parsed['unshared'];
    if (typeof unshared !== 'number' || !Number.isInteger(unshared)) {
      return null;
    }
    return { unshared: Math.max(0, unshared) };
  } catch {
    return null;
  }
}

export function recordSignedOutNotice(
  store: SecureStorageStore,
  notice: SignedOutNotice
): Promise<void> {
  return writeSecureStorageItem(
    store,
    SIGNED_OUT_NOTICE_KEY,
    JSON.stringify({ unshared: notice.unshared })
  );
}

export function clearSignedOutNotice(store: SecureStorageStore): Promise<void> {
  return writeSecureStorageItem(store, SIGNED_OUT_NOTICE_KEY, null);
}
