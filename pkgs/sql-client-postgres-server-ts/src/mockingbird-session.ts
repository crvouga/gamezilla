import { AsyncLocalStorage } from 'node:async_hooks';
import type { Database } from '@crvouga/mockingbird-service-postgres';

type Session = {
  readonly acquire: () => Promise<() => void>;
  readonly run: <T>(operation: () => Promise<T> | T) => Promise<T>;
  readonly statement: <T>(execute: () => T) => T | Promise<T>;
};

type Hold = object;

const sessions = new WeakMap<Database, Session>();
const holding = new AsyncLocalStorage<Hold>();

export function mockingbirdSession(db: Database): Session {
  const existing = sessions.get(db);
  if (existing !== undefined) return existing;
  let available = Promise.resolve();
  let held: Hold | null = null;
  const lock = async (): Promise<{ hold: Hold; release: () => void }> => {
    const previous = available;
    let resolve: () => void = () => undefined;
    available = new Promise<void>((done) => {
      resolve = done;
    });
    await previous;
    const hold: Hold = {};
    held = hold;
    return {
      hold,
      release: () => {
        if (held === hold) held = null;
        resolve();
      },
    };
  };
  const run = async <T>(operation: () => Promise<T> | T): Promise<T> => {
    const { hold, release } = await lock();
    try {
      return await holding.run(hold, operation);
    } finally {
      release();
    }
  };
  const session: Session = {
    acquire: async () => (await lock()).release,
    run,
    statement: (execute) =>
      held === null || holding.getStore() === held ? execute() : run(execute),
  };
  sessions.set(db, session);
  return session;
}
