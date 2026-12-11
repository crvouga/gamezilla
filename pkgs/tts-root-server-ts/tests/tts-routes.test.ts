import { describe, expect, test } from 'bun:test';
import { ObjectStoreImplInMemory } from '@pkgs/object-store-root-shared-ts/impl-in-memory';
import { InMemoryTtsProvider } from '@pkgs/tts-root-server-ts/in-memory-tts-provider';
import { createTtsApp } from '@pkgs/tts-root-server-ts/tts-routes';
import type { TtsProvider } from '@pkgs/tts-root-shared-ts/tts-provider';
import { TtsProviderError } from '@pkgs/tts-root-shared-ts/tts-provider';
import type { TtsSynthesizeResponse } from '@pkgs/tts-root-shared-ts/tts-types';
import { Voices } from '@pkgs/tts-root-shared-ts/tts-voice';

type RoutesFixture = {
  readonly provider: InMemoryTtsProvider;
  readonly store: ObjectStoreImplInMemory;
  readonly app: ReturnType<typeof createTtsApp>;
};

type ErrorBody = { readonly error: string };
type ProviderErrorBody = ErrorBody & { readonly providerId: string };

function jsonRequest(path: string, body: unknown): Request {
  return new Request(`https://example.test${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

function getRequest(path: string): Request {
  return new Request(`https://example.test${path}`, { method: 'GET' });
}

const VALID_BODY = {
  text: 'Hi',
  voice: Voices.David,
  format: 'mp3' as const,
};

const noopRequireAuth = (): Promise<undefined> => Promise.resolve(undefined);

function createFixture(): RoutesFixture {
  const provider = new InMemoryTtsProvider();
  const store = new ObjectStoreImplInMemory();
  const app = createTtsApp({
    provider,
    objectStore: store,
    requireAuth: noopRequireAuth,
  });
  return { provider, store, app };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object';
}

function isErrorBody(value: unknown): value is ErrorBody {
  return isRecord(value) && typeof value['error'] === 'string';
}

function isProviderErrorBody(value: unknown): value is ProviderErrorBody {
  return (
    isRecord(value) &&
    typeof value['error'] === 'string' &&
    typeof value['providerId'] === 'string'
  );
}

function isSynthesizeBody(value: unknown): value is TtsSynthesizeResponse {
  return (
    isRecord(value) &&
    typeof value['url'] === 'string' &&
    typeof value['hash'] === 'string' &&
    typeof value['contentType'] === 'string' &&
    typeof value['cached'] === 'boolean'
  );
}

function expectBody<T>(
  value: unknown,
  guard: (candidate: unknown) => candidate is T
): T {
  if (!guard(value)) {
    throw new Error(`unexpected response body: ${JSON.stringify(value)}`);
  }
  return value;
}

function registerSynthesizeSuccessTests(): void {
  test('POST /tts/synthesize: normalizes typographic punctuation before provider call', async () => {
    const { app, provider } = createFixture();
    const res = await app.fetch(
      jsonRequest('/tts/synthesize', {
        ...VALID_BODY,
        text: 'Checkmate is in the air — can you find it?',
      })
    );
    expect(res.status).toBe(200);
    expect(provider.lastInput?.text).toBe(
      'Checkmate is in the air, can you find it?'
    );
  });

  test('POST /tts/synthesize: happy path returns url, hash, cached=false', async () => {
    const { app, provider } = createFixture();
    const res = await app.fetch(jsonRequest('/tts/synthesize', VALID_BODY));
    expect(res.status).toBe(200);
    const body = expectBody(await res.json(), isSynthesizeBody);
    expect(body.cached).toBe(false);
    expect(body.contentType).toBe('audio/mpeg');
    expect(body.hash).toMatch(/^[0-9a-f]{32}$/);
    expect(body.url).toBe(`/tts/audio/${body.hash}.mp3`);
    expect(provider.callCount).toBe(1);
  });

  test('POST /tts/synthesize: speaks with the catalog voice, whatever id and model the client names', async () => {
    const { app, provider } = createFixture();
    const res = await app.fetch(
      jsonRequest('/tts/synthesize', {
        ...VALID_BODY,
        voice: { ...Voices.David, voiceId: 'someone-else', model: 'costly' },
      })
    );
    expect(res.status).toBe(200);
    expect(provider.lastInput?.voice).toEqual(Voices.David);
  });

  test('POST /tts/synthesize: second call hits the cache', async () => {
    const { app, provider } = createFixture();
    const first = await app.fetch(jsonRequest('/tts/synthesize', VALID_BODY));
    const firstBody = expectBody(await first.json(), isSynthesizeBody);
    expect(firstBody.cached).toBe(false);

    const second = await app.fetch(jsonRequest('/tts/synthesize', VALID_BODY));
    const secondBody = expectBody(await second.json(), isSynthesizeBody);
    expect(secondBody.cached).toBe(true);
    expect(secondBody.hash).toBe(firstBody.hash);
    expect(provider.callCount).toBe(1);
  });
}

function registerSynthesizeBodyValidationTests(): void {
  test('POST /tts/synthesize: rejects empty text with 400', async () => {
    const { app } = createFixture();
    const res = await app.fetch(
      jsonRequest('/tts/synthesize', { ...VALID_BODY, text: '   ' })
    );
    expect(res.status).toBe(400);
    const body = expectBody(await res.json(), isErrorBody);
    expect(body.error).toContain('non-empty');
  });

  test('POST /tts/synthesize: rejects malformed body with 400', async () => {
    const { app } = createFixture();
    const res = await app.fetch(jsonRequest('/tts/synthesize', null));
    expect(res.status).toBe(400);
  });

  test('POST /tts/synthesize: rejects bad format with 400', async () => {
    const { app } = createFixture();
    const res = await app.fetch(
      jsonRequest('/tts/synthesize', { ...VALID_BODY, format: 'flac' })
    );
    expect(res.status).toBe(400);
  });

  test('POST /tts/synthesize: rejects missing format with 400', async () => {
    const { app } = createFixture();
    const res = await app.fetch(
      jsonRequest('/tts/synthesize', {
        text: VALID_BODY.text,
        voice: VALID_BODY.voice,
      })
    );
    expect(res.status).toBe(400);
    const body = expectBody(await res.json(), isErrorBody);
    expect(body.error).toContain('format');
  });

  test('POST /tts/synthesize: rejects missing voice with 400', async () => {
    const { app } = createFixture();
    const res = await app.fetch(
      jsonRequest('/tts/synthesize', {
        text: VALID_BODY.text,
        format: VALID_BODY.format,
      })
    );
    expect(res.status).toBe(400);
    const body = expectBody(await res.json(), isErrorBody);
    expect(body.error).toContain('voice');
  });
}

function registerSynthesizeVoiceValidationTests(): void {
  test('POST /tts/synthesize: rejects voice with bad provider with 400', async () => {
    const { app } = createFixture();
    const res = await app.fetch(
      jsonRequest('/tts/synthesize', {
        ...VALID_BODY,
        voice: { ...Voices.David, provider: 'openai' },
      })
    );
    expect(res.status).toBe(400);
    const body = expectBody(await res.json(), isErrorBody);
    expect(body.error).toContain('voice.provider');
  });

  test('POST /tts/synthesize: rejects voice missing voiceId with 400', async () => {
    const { app } = createFixture();
    const { voiceId: _omit, ...partial } = Voices.David;
    void _omit;
    const res = await app.fetch(
      jsonRequest('/tts/synthesize', {
        ...VALID_BODY,
        voice: partial,
      })
    );
    expect(res.status).toBe(400);
    const body = expectBody(await res.json(), isErrorBody);
    expect(body.error).toContain('voice.voiceId');
  });
}

function registerSynthesizeProviderFailureTests(): void {
  test('POST /tts/synthesize: maps provider failure to 502', async () => {
    const { store } = createFixture();
    const failing: TtsProvider = {
      id: 'fail',
      synthesize: () =>
        Promise.reject(new TtsProviderError('upstream down', 'fail', 503)),
    };
    const failingApp = createTtsApp({
      provider: failing,
      objectStore: store,
      requireAuth: noopRequireAuth,
    });
    const res = await failingApp.fetch(
      jsonRequest('/tts/synthesize', VALID_BODY)
    );
    expect(res.status).toBe(502);
    const body = expectBody(await res.json(), isProviderErrorBody);
    expect(body.providerId).toBe('fail');
    expect(body.error).toContain('upstream down');
  });
}

function registerAudioTests(): void {
  test('GET /tts/audio/:hash streams stored bytes', async () => {
    const { app } = createFixture();
    const synth = await app.fetch(
      jsonRequest('/tts/synthesize', { ...VALID_BODY, format: 'wav' })
    );
    const synthBody = expectBody(await synth.json(), isSynthesizeBody);

    const audio = await app.fetch(
      getRequest(`/tts/audio/${synthBody.hash}.wav`)
    );
    expect(audio.status).toBe(200);
    expect(audio.headers.get('Content-Type')).toBe('audio/wav');
    expect(audio.headers.get('Cache-Control')).toContain('immutable');
    expect(audio.headers.get('Cross-Origin-Resource-Policy')).toBe(
      'cross-origin'
    );
    const bytes = new Uint8Array(await audio.arrayBuffer());
    expect(bytes.length).toBeGreaterThan(0);
    expect(bytes.subarray(0, 4)).toEqual(
      new Uint8Array([0x52, 0x49, 0x46, 0x46])
    );
  });

  test('GET /tts/audio/:hash 404s on unknown hash', async () => {
    const { app } = createFixture();
    const fakeHash = 'a'.repeat(32);
    const res = await app.fetch(getRequest(`/tts/audio/${fakeHash}.mp3`));
    expect(res.status).toBe(404);
  });

  test('GET /tts/audio/:hash 400s on invalid hash format', async () => {
    const { app } = createFixture();
    const res = await app.fetch(getRequest('/tts/audio/not-a-hash.mp3'));
    expect(res.status).toBe(400);
  });

  test('GET /tts/audio/:hash 400s on invalid extension', async () => {
    const { app } = createFixture();
    const fakeHash = 'a'.repeat(32);
    const res = await app.fetch(getRequest(`/tts/audio/${fakeHash}.flac`));
    expect(res.status).toBe(400);
  });
}

function registerAuthTests(): void {
  test('requireAuth is enforced on synthesize', async () => {
    const { provider, store } = createFixture();
    let calls = 0;
    const guarded = createTtsApp({
      provider,
      objectStore: store,
      requireAuth: (req) => {
        calls += 1;
        if (req.headers.get('Authorization') === null) {
          throw new Error('missing auth');
        }
        return Promise.resolve(null);
      },
    });
    guarded.onError((_err, c) => c.text('Internal Server Error', 500));

    const unauthed = await guarded.fetch(
      jsonRequest('/tts/synthesize', VALID_BODY)
    );
    expect(unauthed.status).toBe(500);
    expect(calls).toBe(1);

    const authedReq = new Request('https://example.test/tts/synthesize', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer x',
      },
      body: JSON.stringify(VALID_BODY),
    });
    const authed = await guarded.fetch(authedReq);
    expect(authed.status).toBe(200);
    expect(calls).toBe(2);
  });

  test('requireAuth does NOT gate audio GET (audio URLs are content-addressed)', async () => {
    const { provider, store } = createFixture();
    const guarded = createTtsApp({
      provider,
      objectStore: store,
      requireAuth: () => Promise.reject(new Error('blocked')),
    });
    const fakeHash = 'a'.repeat(32);
    const audio = await guarded.fetch(getRequest(`/tts/audio/${fakeHash}.mp3`));
    expect(audio.status).toBe(404);
  });
}

describe('createTtsApp', () => {
  registerSynthesizeSuccessTests();
  registerSynthesizeBodyValidationTests();
  registerSynthesizeVoiceValidationTests();
  registerSynthesizeProviderFailureTests();
  registerAudioTests();
  registerAuthTests();
});
