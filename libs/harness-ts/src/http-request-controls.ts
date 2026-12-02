import type { ServerHttp } from '@libs/sub-shared-ts/sync';
import { requestMethod, requestPath } from './http-request';

type Outcome = 'hold' | 'fail';
type Pending = { readonly finish: (failed: boolean) => void };
type Pendings = Map<string, Set<Pending>>;

const PATH_PREFIX_MARK = '*';

const failure = () => new Response('Temporarily unavailable', { status: 503 });

const key = (actor: string, method: string, path: string) =>
  `${actor}:${method}:${path}`;

function matchingRule(
  rules: ReadonlyMap<string, Outcome>,
  id: string
): string | undefined {
  if (rules.has(id)) return id;
  return [...rules.keys()].find(
    (rule) =>
      rule.endsWith(PATH_PREFIX_MARK) &&
      id.startsWith(rule.slice(0, -PATH_PREFIX_MARK.length))
  );
}

function holdUntilReleased(args: {
  readonly pending: Pendings;
  readonly rule: string;
  readonly signal: AbortSignal | null;
  readonly send: () => Promise<Response>;
}): Promise<Response> {
  const { pending, rule, signal, send } = args;
  return new Promise<Response>((resolve, reject) => {
    const held = pending.get(rule) ?? new Set<Pending>();
    const cleanup = () => {
      held.delete(item);
      signal?.removeEventListener('abort', abort);
    };
    const item: Pending = {
      finish: (failed) => {
        cleanup();
        if (failed) resolve(failure());
        else void send().then(resolve, reject);
      },
    };
    const abort = () => {
      held.delete(item);
      reject(new DOMException('Request aborted', 'AbortError'));
    };
    if (signal?.aborted) {
      abort();
      return;
    }
    signal?.addEventListener('abort', abort, { once: true });
    held.add(item);
    pending.set(rule, held);
  });
}

export function createHttpRequestControls() {
  const rules = new Map<string, Outcome>();
  const rewrites = new Map<string, (request: Request) => Promise<Request>>();
  const pending: Pendings = new Map();
  return {
    rewrite(
      actor: string,
      method: string,
      path: string,
      transform: ((request: Request) => Promise<Request>) | null
    ) {
      const id = key(actor, method, path);
      if (transform === null) rewrites.delete(id);
      else rewrites.set(id, transform);
    },
    set(actor: string, method: string, path: string, outcome: Outcome | null) {
      const id = key(actor, method, path);
      if (outcome === null) rules.delete(id);
      else rules.set(id, outcome);
      if (outcome === 'hold') return;
      const held = pending.get(id);
      pending.delete(id);
      for (const item of held ?? []) item.finish(outcome === 'fail');
    },
    dropHeld(actor: string) {
      for (const [id, held] of [...pending]) {
        if (!id.startsWith(`${actor}:`)) continue;
        pending.delete(id);
        for (const item of held) item.finish(true);
      }
    },
    wrap(actor: string, inner: ServerHttp): ServerHttp {
      return (input, init) => {
        const id = key(actor, requestMethod(input, init), requestPath(input));
        const send = () => {
          const rewrite = rewrites.get(id);
          return rewrite === undefined
            ? inner(input, init)
            : rewrite(new Request(input, init)).then((request) =>
                inner(request)
              );
        };
        const rule = matchingRule(rules, id);
        const outcome = rule === undefined ? undefined : rules.get(rule);
        if (rule === undefined || outcome === undefined) return send();
        if (outcome === 'fail') return Promise.resolve(failure());
        return holdUntilReleased({
          pending,
          rule,
          send,
          signal:
            init?.signal ?? (input instanceof Request ? input.signal : null),
        });
      };
    },
  };
}

export type HttpRequestControls = ReturnType<typeof createHttpRequestControls>;
