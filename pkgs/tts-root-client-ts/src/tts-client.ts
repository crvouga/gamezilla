import type { ObjectStore } from '@pkgs/object-store-root-shared-ts/interface';
import { ObjectStorePrefix } from '@pkgs/object-store-root-shared-ts/prefixes';

import { normalizeTextForTts } from '@pkgs/tts-root-shared-ts/normalize-text-for-tts';
import { ttsCacheKey } from '@pkgs/tts-root-shared-ts/tts-cache-key';
import type {
  TtsSynthesizeRequest,
  TtsSynthesizeResponse,
} from '@pkgs/tts-root-shared-ts/tts-types';
import { ttsContentTypeFor } from '@pkgs/tts-root-shared-ts/tts-types';
import { ttsProviderIdForVoice } from '@pkgs/tts-root-shared-ts/tts-voice';
import { TtsAudioCache, type TtsAudioCacheLimits } from './tts-audio-cache';
import { TtsClientError } from './tts-client-error';
import { isTtsSynthesizeResponse } from './tts-synthesize-response';

type FetchFn = (
  input: RequestInfo | URL,
  init?: RequestInit
) => Promise<Response>;

export type TtsClientOptions = {
  readonly apiUrl: string;
  readonly objectStore: ObjectStore;
  readonly fetch: FetchFn;
  readonly cacheLimits?: TtsAudioCacheLimits;
};

export type TtsClientSynthesizeRequest = TtsSynthesizeRequest & {
  readonly signal?: AbortSignal;
};

function trimBaseUrl(url: string): string {
  return url.replace(/\/+$/, '');
}

export const TTS_LIVE_OBJECT_URLS = 16;

function revokeObjectUrl(url: string): void {
  if (!url.startsWith('blob:')) return;
  if (typeof URL === 'undefined' || typeof URL.revokeObjectURL !== 'function')
    return;
  URL.revokeObjectURL(url);
}

export class TtsClient {
  private readonly base: string;
  private readonly fetchFn: FetchFn;
  private readonly cache: TtsAudioCache;
  private readonly liveUrls: string[] = [];

  constructor(options: TtsClientOptions) {
    this.base = trimBaseUrl(options.apiUrl);
    this.fetchFn = options.fetch;
    this.cache = new TtsAudioCache(
      options.objectStore.withPrefix(ObjectStorePrefix.ttsAudio),
      options.cacheLimits
    );
  }

  get audioCache(): TtsAudioCache {
    return this.cache;
  }

  dispose(): void {
    for (const url of this.liveUrls.splice(0)) revokeObjectUrl(url);
  }

  private async issueUri(key: string): Promise<string | null> {
    const url = await this.cache.store.getUri(key);
    if (url === null) return null;
    this.liveUrls.push(url);
    const expired = this.liveUrls.splice(
      0,
      Math.max(0, this.liveUrls.length - TTS_LIVE_OBJECT_URLS)
    );
    for (const old of expired) revokeObjectUrl(old);
    return url;
  }

  private async cachedUri(key: string): Promise<string | null> {
    if (!(await this.cache.contains(key))) return null;
    const url = await this.issueUri(key);
    if (url === null) this.cache.forget(key);
    return url;
  }

  async synthesize(
    req: TtsClientSynthesizeRequest
  ): Promise<TtsSynthesizeResponse> {
    const normalizedReq: TtsClientSynthesizeRequest = {
      ...req,
      text: normalizeTextForTts(req.text),
    };
    const key = await ttsCacheKey({
      providerId: ttsProviderIdForVoice(normalizedReq.voice),
      voice: normalizedReq.voice,
      text: normalizedReq.text,
      format: normalizedReq.format,
    });

    const cached = await this.cachedUri(key);
    if (cached !== null) {
      return {
        url: cached,
        hash: key,
        contentType: ttsContentTypeFor(req.format),
        cached: true,
      };
    }

    const remote = await this.synthesizeRemote(normalizedReq);
    const audio = await this.downloadAudio(remote.url, normalizedReq.signal);
    await this.cache.write(key, audio.bytes, audio.contentType);
    const localUri = await this.issueUri(key);
    return {
      ...remote,
      url: localUri ?? remote.url,
      cached: false,
    };
  }

  private async synthesizeRemote(
    req: TtsClientSynthesizeRequest
  ): Promise<TtsSynthesizeResponse> {
    const body: TtsSynthesizeRequest = {
      text: req.text,
      voice: req.voice,
      format: req.format,
    };

    const init: RequestInit = {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    };
    if (req.signal !== undefined) init.signal = req.signal;

    const response = await this.fetchFn(
      `${this.base}/api/tts/synthesize`,
      init
    );
    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      throw new TtsClientError(
        `tts synthesize failed: HTTP ${response.status} — ${detail.slice(0, 256)}`,
        response.status
      );
    }
    const raw: unknown = await response.json();
    if (!isTtsSynthesizeResponse(raw)) {
      throw new TtsClientError(
        'tts synthesize returned a malformed body',
        response.status
      );
    }
    return { ...raw, url: this.absolutize(raw.url) };
  }

  private async downloadAudio(
    url: string,
    signal: AbortSignal | undefined
  ): Promise<{ bytes: Uint8Array; contentType: string }> {
    const init: RequestInit = { method: 'GET' };
    if (signal !== undefined) init.signal = signal;
    const response = await this.fetchFn(url, init);
    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      throw new TtsClientError(
        `tts audio download failed: HTTP ${response.status} — ${detail.slice(0, 256)}`,
        response.status
      );
    }
    const buf = await response.arrayBuffer();
    const contentType =
      response.headers.get('Content-Type') ?? 'application/octet-stream';
    return { bytes: new Uint8Array(buf), contentType };
  }

  private absolutize(url: string): string {
    if (url.startsWith('http://') || url.startsWith('https://')) return url;
    const path = url.startsWith('/') ? url : `/${url}`;
    if (path.startsWith('/api/')) {
      return `${this.base}${path}`;
    }
    if (path.startsWith('/tts/')) {
      return `${this.base}/api${path}`;
    }
    return `${this.base}${path}`;
  }
}
