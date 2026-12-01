export type DiscoveryPage<Key> = {
  readonly keys: readonly Key[];
  readonly next: string | null;
};

export type AuthoritativeSource<Key, Fact> = {
  readonly authority: string;
  readonly readAuthoritative: (key: Key) => Promise<Fact | null>;
  readonly discover?: (cursor: string | null) => Promise<DiscoveryPage<Key>>;
};

export type PushOnlySource = {
  readonly kind: 'push-only';
  readonly authority: string;
  readonly gap: string;
};

export type ReadableSource = {
  readonly kind: 'authoritative';
  readonly authority: string;
  readonly readAuthoritative: (key: never) => Promise<unknown>;
  readonly discover?: (
    cursor: string | null
  ) => Promise<DiscoveryPage<unknown>>;
};

export type NotificationSource = ReadableSource | PushOnlySource;

export function readableSource<Key, Fact>(
  source: AuthoritativeSource<Key, Fact>
): ReadableSource {
  return { kind: 'authoritative', ...source };
}
