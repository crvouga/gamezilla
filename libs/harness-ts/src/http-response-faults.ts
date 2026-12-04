import type { ServerHttp } from '@libs/sub-shared-ts/sync';
import { HttpAbortError } from '@pkgs/http-client-shared-ts/http-abort-error';
import { requestMethod, requestPath } from './http-request';
import { HttpResponseBarrier } from './http-response-barrier';

export type HttpFaultStage = 'direct' | 'ingress' | 'server';

type HttpArgs = Parameters<ServerHttp>;

function signalOf(input: HttpArgs[0], init: HttpArgs[1]): AbortSignal | null {
  return init?.signal ?? (input instanceof Request ? input.signal : null);
}

async function crossAdmitted(
  barrier: HttpResponseBarrier,
  inner: ServerHttp,
  input: HttpArgs[0],
  init: HttpArgs[1]
): Promise<Response> {
  const incoming = new Request(input, { ...init, signal: null });
  const body = await incoming.arrayBuffer();
  if (signalOf(input, init)?.aborted) throw new HttpAbortError();
  const admitted = new Request(incoming, { body, signal: null });
  return barrier.cross(() => inner(admitted), signalOf(input, init));
}

export class HttpResponseFaults {
  private readonly held = new Map<string, HttpResponseBarrier>();
  private readonly barriers = new Set<HttpResponseBarrier>();
  hold = (
    fromId: string,
    path: string,
    options: { readonly admitted?: boolean } = {}
  ): HttpResponseBarrier => {
    const key = `${fromId}:${path}`;
    const existing = this.held.get(key);
    if (existing !== undefined) return existing;
    const barrier = new HttpResponseBarrier(options.admitted ?? false);
    this.held.set(key, barrier);
    this.barriers.add(barrier);
    return barrier;
  };
  dispose = (): void => {
    for (const barrier of this.barriers) barrier.dispose();
    this.barriers.clear();
    this.held.clear();
  };
  release = (fromId: string, path: string): void => {
    const key = `${fromId}:${path}`;
    this.held.get(key)?.release();
    this.held.delete(key);
  };
  wrap(
    fromId: string,
    assertReachable: () => void,
    inner: ServerHttp,
    stage: HttpFaultStage = 'direct'
  ): ServerHttp {
    return async (input, init) => {
      assertReachable();
      const barrier = this.barrierToCross(fromId, input, init, stage);
      if (barrier === undefined) return inner(input, init);
      if (barrier.admitted)
        return await crossAdmitted(barrier, inner, input, init);
      return barrier.cross(
        () => {
          assertReachable();
          return inner(input, init);
        },
        signalOf(input, init)
      );
    };
  }

  private barrierToCross(
    fromId: string,
    input: HttpArgs[0],
    init: HttpArgs[1],
    stage: HttpFaultStage
  ): HttpResponseBarrier | undefined {
    if (requestMethod(input, init) !== 'POST') return undefined;
    const barrier = this.held.get(`${fromId}:${requestPath(input)}`);
    if (barrier === undefined) return undefined;
    if (stage === 'ingress' && barrier.admitted) return undefined;
    if (stage === 'server' && !barrier.admitted) return undefined;
    return barrier;
  }
}
