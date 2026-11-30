import type { CreateId } from '@pkgs/uuid-shared-ts/create-id';

function sessionKey(spaceId: string, installId: string): string {
  return `${installId}:${spaceId}`;
}

export class SpaceOpenSessionStore {
  readonly #clientIdByKey = new Map<string, string>();

  constructor(private readonly createId: CreateId) {}

  getOrCreate(spaceId: string, installId: string): string {
    const key = sessionKey(spaceId, installId);
    const existing = this.#clientIdByKey.get(key);
    if (existing !== undefined) return existing;
    const next = this.createId();
    this.#clientIdByKey.set(key, next);
    return next;
  }
  read(spaceId: string, installId: string): string | null {
    return this.#clientIdByKey.get(sessionKey(spaceId, installId)) ?? null;
  }

  clear(spaceId: string, installId: string): void {
    this.#clientIdByKey.delete(sessionKey(spaceId, installId));
  }
}
