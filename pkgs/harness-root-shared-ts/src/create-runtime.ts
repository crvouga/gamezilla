import type { Capability, Ports, Runtime, Session } from './runtime-types';

type Opener<Q extends Ports> = (
  seed: number | bigint | string
) => Promise<Session<Q>>;

export function createRuntime<P extends Ports>(def: {
  readonly caps: ReadonlySet<Capability> | readonly Capability[];
  readonly open: Opener<P>;
}): Runtime<P> {
  const caps = def.caps instanceof Set ? def.caps : new Set(def.caps);
  return makeRuntime(def.open, caps);
}

function withExtraPorts<Q extends Ports, R extends Record<string, unknown>>(
  session: Session<Q>,
  added: R
): Session<Q & R> {
  return {
    ...session,
    ports: { ...session.ports, ...added },
    fork(name) {
      return withExtraPorts(session.fork(name), added);
    },
  };
}

function makeRuntime<Q extends Ports>(
  open: Opener<Q>,
  hostCaps: ReadonlySet<Capability>
): Runtime<Q> {
  return {
    caps: hostCaps,
    open,
    with<R extends Record<string, unknown>>(
      extra: (s: Session<Q>) => R | Promise<R>
    ): Runtime<Q & R> {
      return makeRuntime<Q & R>(async (seed) => {
        const session = await open(seed);
        const added = await extra(session);
        return withExtraPorts(session, added);
      }, hostCaps);
    },
  };
}
