import type { ServerHttp } from '@libs/sub-shared-ts/sync';
import { requestMethod, requestPath } from './http-request';

type Outcome = 'hold' | 'fail';
type Transform = (request: Request) => Promise<Request>;
type Pending = { readonly finish: (failed: boolean) => void };
type HttpInput = Parameters<ServerHttp>[0];
type HttpInit = Parameters<ServerHttp>[1];

const failure = () => new Response('Temporarily unavailable', { status: 503 });

const requestKey = (actor: string, method: string, path: string) =>
  `${actor}:${method}:${path}`;

function requestSignal(
  input: HttpInput,
  init: HttpInit
): AbortSignal | null | undefined {
  return init?.signal ?? (input instanceof Request ? input.signal : null);
}

function sendThrough(
  route: {
    readonly rewrites: ReadonlyMap<string, Transform>;
    readonly id: string;
    readonly inner: ServerHttp;
  },
  input: HttpInput,
  init: HttpInit
): Promise<Response> {
  const rewrite = route.rewrites.get(route.id);
  if (rewrite === undefined) return route.inner(input, init);
  return rewrite(new Request(input, init)).then((request) =>
    route.inner(request)
  );
}

function holdRequest(
  pending: Map<string, Set<Pending>>,
  id: string,
  signal: AbortSignal | null | undefined,
  send: () => Promise<Response>
): Promise<Response> {
  return new Promise<Response>((resolve, reject) => {
    const held = pending.get(id) ?? new Set<Pending>();
    const item: Pending = {
      finish: (failed) => {
        held.delete(item);
        signal?.removeEventListener('abort', abort);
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
    pending.set(id, held);
  });
}

function releaseHeld(
  pending: Map<string, Set<Pending>>,
  id: string,
  failed: boolean
): void {
  const held = pending.get(id);
  pending.delete(id);
  for (const item of held ?? []) item.finish(failed);
}

export function createHttpRequestControls() {
  const rules = new Map<string, Outcome>();
  const rewrites = new Map<string, Transform>();
  const pending = new Map<string, Set<Pending>>();
  return {
    rewrite(
      actor: string,
      method: string,
      path: string,
      transform: Transform | null
    ) {
      const id = requestKey(actor, method, path);
      if (transform === null) rewrites.delete(id);
      else rewrites.set(id, transform);
    },
    set(actor: string, method: string, path: string, outcome: Outcome | null) {
      const id = requestKey(actor, method, path);
      if (outcome === null) rules.delete(id);
      else rules.set(id, outcome);
      if (outcome === 'hold') return;
      releaseHeld(pending, id, outcome === 'fail');
    },
    wrap(actor: string, inner: ServerHttp): ServerHttp {
      return (input, init) => {
        const id = requestKey(
          actor,
          requestMethod(input, init),
          requestPath(input)
        );
        const send = () => sendThrough({ rewrites, id, inner }, input, init);
        const outcome = rules.get(id);
        if (outcome === 'fail') return Promise.resolve(failure());
        if (outcome !== 'hold') return send();
        return holdRequest(pending, id, requestSignal(input, init), send);
      };
    },
  };
}

export type HttpRequestControls = ReturnType<typeof createHttpRequestControls>;
