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

export type RecordingRequest = TtsSynthesizeRequest & {
  readonly signal?: AbortSignal;
  readonly localOnly?: boolean;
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
  private disposed = false;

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
    this.disposed = true;
    for (const url of this.liveUrls.splice(0)) revokeObjectUrl(url);
  }

  private async issueUri(key: string): Promise<string | null> {
    const url = await this.cache.store.getUri(key);
    if (url === null) return null;
    if (this.disposed) {
      revokeObjectUrl(url);
      throw new TtsClientError('Audio client disposed', 0);
    }
    this.liveUrls.push(url);
    const expired = this.liveUrls.splice(
      0,
      Math.max(0, this.liveUrls.length - TTS_LIVE_OBJECT_URLS)
    );
    for (const old of expired) revokeObjectUrl(old);
    return url;
  }

  async loadRecording(req: RecordingRequest): Promise<TtsSynthesizeResponse> {
    const open = await this.preloadRecording(req);
    return open();
  }

  async preloadRecording(req: RecordingRequest) {
    const hash = await ttsCacheKey({
      providerId: ttsProviderIdForVoice(req.voice),
      voice: req.voice,
      text: normalizeTextForTts(req.text),
      format: req.format,
    });
    const contentType = ttsContentTypeFor(req.format);
    const cached = await this.cache.contains(hash);
    if (!cached && req.localOnly)
      throw new TtsClientError('Recording not downloaded', 0);
    if (!cached) await this.download(hash, req);
    return async (): Promise<TtsSynthesizeResponse> => {
      const url = await this.issueUri(hash);
      if (!url) {
        this.cache.forget(hash);
        throw new TtsClientError('Recording unavailable locally', 0);
      }
      return { url, hash, contentType, cached };
    };
  }

  private async download(key: string, req: RecordingRequest) {
    const url = `${this.base}/api/tts/audio/${key}.${req.format}`;
    const response = await this.fetchFn(
      url,
      req.signal ? { signal: req.signal } : {}
    );
    const contentType = ttsContentTypeFor(req.format);
    if (
      !response.ok ||
      response.headers.get('content-type')?.split(';')[0] !== contentType
    )
      throw new TtsClientError('Coach recording unavailable', response.status);
    const bytes = new Uint8Array(await response.arrayBuffer());
    const length = response.headers.get('content-length');
    if (
      length !== null &&
      !response.headers.has('content-encoding') &&
      Number(length) !== bytes.length
    )
      throw new TtsClientError('Incomplete recording', response.status);
    if (!bytes.length)
      throw new TtsClientError('Empty recording', response.status);
    await this.cache.write(key, bytes, contentType);
  }
}
