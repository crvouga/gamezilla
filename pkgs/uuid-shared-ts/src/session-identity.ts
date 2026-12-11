import type { CreateId } from './create-id';

export type IdentityStorage = {
  readonly read: (key: string) => Promise<string | null>;
  readonly write: (key: string, value: string | null) => Promise<void>;
};

type Claim = { readonly isOwner: boolean; readonly release: () => void };
export type SessionIdentity = {
  readonly id: string;
  readonly release: () => void;
  readonly forget: () => Promise<void>;
};
export type SessionIdentityPort = {
  readonly acquire: (
    key: string,
    createId: CreateId
  ) => Promise<SessionIdentity>;
};
type IdentityPorts = {
  readonly storage: IdentityStorage;
  readonly tabStorage?: IdentityStorage;
  readonly claim?: (key: string) => Promise<Claim>;
};
type Recovery = IdentityPorts & {
  readonly key: string;
  readonly createId: CreateId;
  readonly claim: (key: string) => Promise<Claim>;
};

function volatileIdentity(createId: CreateId): SessionIdentity {
  return {
    id: createId(),
    release: () => undefined,
    forget: () => Promise.resolve(),
  };
}

async function recoverIdentity(
  args: Recovery,
  id: string
): Promise<SessionIdentity | null> {
  const lease = await args.claim(`${args.key}:${id}`);
  if (!lease.isOwner) return null;
  try {
    await args.tabStorage?.write(args.key, id);
  } catch {
    lease.release();
    return null;
  }
  return {
    id,
    release: lease.release,
    forget: async () => {
      if ((await args.storage.read(args.key)) === id)
        await args.storage.write(args.key, null);
      if ((await args.tabStorage?.read(args.key)) === id)
        await args.tabStorage?.write(args.key, null);
    },
  };
}

async function independentIdentity(args: Recovery): Promise<SessionIdentity> {
  return (
    (await recoverIdentity(args, args.createId())) ??
    volatileIdentity(args.createId)
  );
}

async function recoverDurableIdentity(
  args: Recovery
): Promise<SessionIdentity> {
  const initializing = await args.claim(`${args.key}:initialize`);
  if (!initializing.isOwner) return independentIdentity(args);
  try {
    const saved = await args.storage.read(args.key);
    const id = saved ?? args.createId();
    const recovered = await recoverIdentity(args, id);
    if (recovered === null) return await independentIdentity(args);
    try {
      if (saved === null) await args.storage.write(args.key, id);
    } catch {
      recovered.release();
      return volatileIdentity(args.createId);
    }
    return recovered;
  } finally {
    initializing.release();
  }
}

export function createSessionIdentityPort(
  ports: IdentityPorts
): SessionIdentityPort {
  const claim =
    ports.claim ??
    (() => Promise.resolve({ isOwner: true, release: () => undefined }));
  return {
    acquire: async (key, createId) => {
      const args: Recovery = {
        ...ports,
        claim,
        key: `room-session.${Array.from(new TextEncoder().encode(key), (byte) => byte.toString(16).padStart(2, '0')).join('')}`,
        createId,
      };
      try {
        const tabId = await args.tabStorage?.read(args.key);
        if (tabId)
          return (
            (await recoverIdentity(args, tabId)) ??
            (await independentIdentity(args))
          );
        return await recoverDurableIdentity(args);
      } catch {
        return volatileIdentity(createId);
      }
    },
  };
}
