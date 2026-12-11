import type { CreateId } from '@pkgs/uuid-shared-ts/create-id';
import type {
  SessionIdentity,
  SessionIdentityPort,
} from '@pkgs/uuid-shared-ts/session-identity';

function sessionKey(spaceId: string, installId: string): string {
  return JSON.stringify([installId, spaceId]);
}

export class SpaceOpenSessionStore {
  readonly #clientIdByKey = new Map<string, string>();
  readonly #sessions = new Map<string, Promise<SessionIdentity>>();
  readonly #clearing = new Map<string, Promise<void>>();
  #disposed = false;

  constructor(
    private readonly createId: CreateId,
    private readonly persistence?: SessionIdentityPort
  ) {}

  async getOrCreate(spaceId: string, installId: string): Promise<string> {
    const key = sessionKey(spaceId, installId);
    let session = this.#sessions.get(key);
    if (session === undefined) {
      session = this.#open(key);
      this.#sessions.set(key, session);
    }
    const value = await session;
    if (!this.#disposed && this.#sessions.get(key) === session)
      this.#clientIdByKey.set(key, value.id);
    return value.id;
  }

  async #open(key: string): Promise<SessionIdentity> {
    await this.#clearing.get(key);
    const session = (await this.persistence?.acquire(key, this.createId)) ?? {
      id: this.createId(),
      release: () => undefined,
      forget: () => Promise.resolve(),
    };
    if (this.#disposed) session.release();
    return session;
  }
  read(spaceId: string, installId: string): string | null {
    return this.#clientIdByKey.get(sessionKey(spaceId, installId)) ?? null;
  }

  async clear(spaceId: string, installId: string): Promise<void> {
    const key = sessionKey(spaceId, installId);
    const session = this.#sessions.get(key);
    this.#sessions.delete(key);
    this.#clientIdByKey.delete(key);
    const clearing = (async () => {
      const value = await session;
      try {
        await value?.forget();
      } finally {
        value?.release();
      }
    })();
    this.#clearing.set(key, clearing);
    try {
      await clearing;
    } finally {
      if (this.#clearing.get(key) === clearing) this.#clearing.delete(key);
    }
  }

  dispose(): void {
    this.#disposed = true;
    for (const session of this.#sessions.values())
      void session.then((value) => value.release());
    this.#sessions.clear();
    this.#clientIdByKey.clear();
  }
}
