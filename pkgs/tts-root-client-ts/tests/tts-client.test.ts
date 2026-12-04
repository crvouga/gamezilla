import { describe, expect, test } from 'bun:test';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { ObjectStoreImplInMemory } from '@pkgs/object-store-root-shared-ts/impl-in-memory';
import { TtsClient } from '@pkgs/tts-root-client-ts/tts-client';
import { TtsClientError } from '@pkgs/tts-root-client-ts/tts-client-error';
import type { TtsSynthesizeResponse } from '@pkgs/tts-root-shared-ts/tts-types';
import { Voices } from '@pkgs/tts-root-shared-ts/tts-voice';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function audioResponse(bytes: Uint8Array): Response {
  const ab = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(ab).set(bytes);
  return new Response(ab, {
    status: 200,
    headers: { 'Content-Type': 'audio/mpeg' },
  });
}

const SAMPLE_RESPONSE: TtsSynthesizeResponse = {
  url: '/tts/audio/abc.mp3',
  hash: 'abc',
  contentType: 'audio/mpeg',
  cached: false,
};

const SAMPLE_REQUEST = {
  text: 'hi',
  voice: Voices.David,
  format: 'mp3' as const,
};

const SAMPLE_AUDIO = new Uint8Array([0xff, 0xfb, 0x90, 0x00, 0x01, 0x02, 0x03]);

type FetchFn = (
  input: RequestInfo | URL,
  init?: RequestInit
) => Promise<Response>;

type FetchCall = {
  readonly url: string;
  readonly init: RequestInit | undefined;
};

type RecordingFetch = {
  readonly fetch: FetchFn;
  readonly calls: FetchCall[];
};

function recordingFetch(
  respond: (url: string, init: RequestInit | undefined) => Response
): RecordingFetch {
  const calls: FetchCall[] = [];
  const fetch: FetchFn = async (input, init) => {
    const url = typeof input === 'string' ? input : String(input);
    calls.push({ url, init });
    return respond(url, init);
  };
  return { fetch, calls };
}

function makeClient(
  fetch: FetchFn,
  apiUrl = 'http://127.0.0.1:8788'
): TtsClient {
  return new TtsClient({
    apiUrl,
    objectStore: new ObjectStoreImplInMemory(),
    fetch,
  });
}

function synthThenAudioFetch(
  synthResponse: TtsSynthesizeResponse,
  audioBytes = SAMPLE_AUDIO
): RecordingFetch {
  return recordingFetch((url, init) => {
    if (url.endsWith('/api/tts/synthesize') && init?.method === 'POST') {
      return jsonResponse(synthResponse);
    }
    return audioResponse(audioBytes);
  });
}

describe('TtsClient.synthesize URL resolution', () => {
  test('absolutizes a root-relative URL against apiUrl on first miss', async () => {
    const fake = synthThenAudioFetch(SAMPLE_RESPONSE);
    const client = makeClient(fake.fetch);
    const result = await client.synthesize(SAMPLE_REQUEST);
    expect(fake.calls.length).toBe(2);
    expect(present(fake.calls[1], 'audio call').url).toBe(
      'http://127.0.0.1:8788/api/tts/audio/abc.mp3'
    );
    expect(result.cached).toBe(false);
    expect(typeof result.url).toBe('string');
    expect(result.url.length).toBeGreaterThan(0);
  });

  test('strips trailing slashes from apiUrl', async () => {
    const fake = synthThenAudioFetch(SAMPLE_RESPONSE);
    const client = makeClient(fake.fetch, 'https://api.example.com///');
    await client.synthesize(SAMPLE_REQUEST);
    expect(present(fake.calls[1], 'audio call').url).toBe(
      'https://api.example.com/api/tts/audio/abc.mp3'
    );
  });

  test('passes absolute URLs through unchanged', async () => {
    const fake = synthThenAudioFetch({
      ...SAMPLE_RESPONSE,
      url: 'https://cdn.example/abc.mp3',
    });
    const client = makeClient(fake.fetch);
    await client.synthesize(SAMPLE_REQUEST);
    expect(present(fake.calls[1], 'audio call').url).toBe(
      'https://cdn.example/abc.mp3'
    );
  });
});

describe('TtsClient.synthesize errors and request body', () => {
  test('non-2xx synth POST → TtsClientError with status', async () => {
    const client = makeClient(
      async () => new Response('boom', { status: 502 })
    );
    let caught: unknown = null;
    try {
      await client.synthesize(SAMPLE_REQUEST);
    } catch (e) {
      caught = e;
    }
    expect(caught).toBeInstanceOf(TtsClientError);
    if (caught instanceof TtsClientError) {
      expect(caught.status).toBe(502);
    }
  });

  test('serialises text, voice, and format to the request body', async () => {
    const fake = synthThenAudioFetch(SAMPLE_RESPONSE);
    const client = makeClient(fake.fetch);
    await client.synthesize(SAMPLE_REQUEST);
    const synthCall = present(fake.calls[0], 'synth call');
    const body: unknown = JSON.parse(String(synthCall.init?.body));
    expect(body).toEqual({ text: 'hi', voice: Voices.David, format: 'mp3' });
  });
});

describe('TtsClient.synthesize cache', () => {
  test('cache hit: second call to synthesize does not re-fetch', async () => {
    const fake = synthThenAudioFetch(SAMPLE_RESPONSE);
    const client = makeClient(fake.fetch);

    const first = await client.synthesize(SAMPLE_REQUEST);
    expect(first.cached).toBe(false);
    expect(fake.calls.length).toBe(2);

    const second = await client.synthesize(SAMPLE_REQUEST);
    expect(second.cached).toBe(true);
    expect(fake.calls.length).toBe(2);
    expect(second.hash).toMatch(/^[0-9a-f]{32}$/);
    expect(typeof second.url).toBe('string');
    expect(second.url.length).toBeGreaterThan(0);
  });

  test('different text → different cache key → re-fetches', async () => {
    const fake = synthThenAudioFetch(SAMPLE_RESPONSE);
    const client = makeClient(fake.fetch);

    await client.synthesize(SAMPLE_REQUEST);
    await client.synthesize({
      ...SAMPLE_REQUEST,
      text: 'completely different',
    });
    expect(fake.calls.length).toBe(4);
  });

  test('different voice → different cache key → re-fetches', async () => {
    const fake = synthThenAudioFetch(SAMPLE_RESPONSE);
    const client = makeClient(fake.fetch);

    await client.synthesize(SAMPLE_REQUEST);
    await client.synthesize({ ...SAMPLE_REQUEST, voice: Voices.Sam });
    expect(fake.calls.length).toBe(4);
  });
});
