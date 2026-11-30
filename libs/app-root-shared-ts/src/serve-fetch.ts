import type { ServerHttp } from '@libs/sub-shared-ts/sync';

type RnResponse = Response & { _bodyInit?: BodyInit | null };

async function bodyInitToText(
  init: BodyInit | null | undefined
): Promise<string | null> {
  if (init == null) return null;
  if (typeof init === 'string') return init;
  if (typeof ArrayBuffer !== 'undefined' && init instanceof ArrayBuffer) {
    return new TextDecoder().decode(init);
  }
  if (typeof Uint8Array !== 'undefined' && ArrayBuffer.isView(init)) {
    return new TextDecoder().decode(init as ArrayBufferView);
  }
  if (typeof Blob !== 'undefined' && init instanceof Blob) {
    return init.text();
  }
  return null;
}

async function materializeResponse(res: Response): Promise<Response> {
  const rn = res as RnResponse;
  let text = await bodyInitToText(rn._bodyInit);
  if (text === null) {
    try {
      text = await res.clone().text();
    } catch {
      text = null;
    }
  }
  if (text === null || text.length === 0) {
    try {
      const bytes = await res.arrayBuffer();
      text = new TextDecoder().decode(bytes);
    } catch {
      text = text ?? '';
    }
  }
  const headers = new Headers(res.headers);
  headers.delete('content-length');
  return new Response(text, {
    status: res.status,
    statusText: res.statusText,
    headers,
  });
}

export function serveFetch(
  handler: (request: Request) => Response | Promise<Response>
): ServerHttp {
  return async (input, init) => {
    try {
      const request =
        input instanceof Request && init === undefined
          ? input
          : new Request(input, init);
      const response = await handler(request);
      return await materializeResponse(response);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return new Response(message, { status: 500 });
    }
  };
}
