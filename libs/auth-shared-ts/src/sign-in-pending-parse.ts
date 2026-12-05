import type { SecureStorageStore } from '@pkgs/secure-storage-root-shared-ts/secure-storage-store';
import { writeSecureStorageItem } from '@pkgs/secure-storage-root-shared-ts/secure-storage-store';

import { SIGN_IN_PENDING_KEY } from './auth-storage-keys';
import { isJsonRecord } from './linked-account-providers';

export const SIGN_IN_PENDING_TTL_MS = 30 * 60 * 1000;

export const SIGN_IN_RETURN_FALLBACK_HREF = '/';

export type SignInPending = {
  readonly startedAt: Date;
  readonly returnHref?: string;
};

export type MarkSignInPendingOptions = {
  readonly returnHref?: string;
};

type SignInPendingWire = {
  readonly startedAt: string;
  readonly returnHref?: string;
};

function isFreshStartedAt(startedAt: Date, now: () => number): boolean {
  const ms = startedAt.getTime();
  if (Number.isNaN(ms)) return false;
  return now() - ms <= SIGN_IN_PENDING_TTL_MS;
}

export function sanitizeSignInReturnHref(
  href: string | null | undefined
): string | undefined {
  if (href === null || href === undefined) return undefined;
  const trimmed = href.trim();
  if (trimmed.length === 0) return undefined;
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) return undefined;
  if (trimmed.startsWith('//')) return undefined;
  const pathOnly = trimmed.split(/[?#]/)[0] ?? trimmed;
  if (pathOnly === '/sso-callback' || pathOnly.endsWith('/sso-callback')) {
    return undefined;
  }
  return trimmed;
}

export function resolveSignInReturnHref(pathname: string): string | undefined {
  if (typeof window !== 'undefined') {
    return sanitizeSignInReturnHref(
      `${window.location.pathname}${window.location.search}`
    );
  }
  return sanitizeSignInReturnHref(pathname);
}

export function signInReturnHrefFromPending(
  pending: SignInPending | null
): string {
  return (
    sanitizeSignInReturnHref(pending?.returnHref) ??
    SIGN_IN_RETURN_FALLBACK_HREF
  );
}

export function readSignInPendingSync(
  storage: Pick<Storage, 'getItem'> | undefined,
  now: () => number
): SignInPending | null {
  if (storage === undefined) return null;
  try {
    return parseSignInPending(storage.getItem(SIGN_IN_PENDING_KEY), now);
  } catch {
    return null;
  }
}

function parseLegacySignInPending(
  value: string,
  now: () => number
): SignInPending | null {
  const startedAt = new Date(value);
  if (!isFreshStartedAt(startedAt, now)) return null;
  return { startedAt };
}

function parseSignInPendingWire(
  wire: unknown,
  now: () => number
): SignInPending | null {
  if (!isJsonRecord(wire)) return null;
  const rawStartedAt = wire['startedAt'];
  if (typeof rawStartedAt !== 'string') return null;
  const startedAt = new Date(rawStartedAt);
  if (!isFreshStartedAt(startedAt, now)) return null;
  const rawReturnHref = wire['returnHref'];
  const returnHref = sanitizeSignInReturnHref(
    typeof rawReturnHref === 'string' ? rawReturnHref : undefined
  );
  return {
    startedAt,
    ...(returnHref !== undefined ? { returnHref } : {}),
  };
}

export function parseSignInPending(
  value: string | null,
  now: () => number
): SignInPending | null {
  if (value === null || value.length === 0) return null;
  if (!value.startsWith('{')) return parseLegacySignInPending(value, now);
  try {
    return parseSignInPendingWire(JSON.parse(value) as unknown, now);
  } catch {
    return null;
  }
}

export class SignInPendingStore {
  constructor(private readonly store: SecureStorageStore) {}

  async mark(
    now: () => number,
    options?: MarkSignInPendingOptions
  ): Promise<void> {
    const returnHref = sanitizeSignInReturnHref(options?.returnHref);
    const wire: SignInPendingWire = {
      startedAt: new Date(now()).toISOString(),
      ...(returnHref !== undefined ? { returnHref } : {}),
    };
    await writeSecureStorageItem(
      this.store,
      SIGN_IN_PENDING_KEY,
      JSON.stringify(wire)
    );
  }

  async clear(): Promise<void> {
    await writeSecureStorageItem(this.store, SIGN_IN_PENDING_KEY, null);
  }
}
