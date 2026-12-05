import type { ObjectStore } from '@pkgs/object-store-root-shared-ts/interface';

import { normalizeTextForTts } from '@pkgs/tts-root-shared-ts/normalize-text-for-tts';
import { ttsCacheKey } from '@pkgs/tts-root-shared-ts/tts-cache-key';
import type {
  TtsSynthesizeRequest,
  TtsSynthesizeResponse,
} from '@pkgs/tts-root-shared-ts/tts-types';
import { ttsContentTypeFor } from '@pkgs/tts-root-shared-ts/tts-types';
import { ttsProviderIdForVoice } from '@pkgs/tts-root-shared-ts/tts-voice';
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
};

export type TtsClientSynthesizeRequest = TtsSynthesizeRequest & {
  readonly signal?: AbortSignal;
};

function trimBaseUrl(url: string): string {
  return url.replace(/\/+$/, '');
}

export class TtsClient {
  private readonly base: string;
  private readonly fetchFn: FetchFn;
  private readonly objectStore: ObjectStore;

  constructor(options: TtsClientOptions) {
    this.base = trimBaseUrl(options.apiUrl);
    this.fetchFn = options.fetch;
    this.objectStore = options.objectStore;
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

    if (await this.objectStore.head(key)) {
      const cached = await this.objectStore.getUri(key);
      if (cached !== null) {
        return {
          url: cached,
          hash: key,
          contentType: ttsContentTypeFor(req.format),
          cached: true,
        };
      }
    }

    const remote = await this.synthesizeRemote(normalizedReq);
    const audio = await this.downloadAudio(remote.url, normalizedReq.signal);
    await this.objectStore.put(key, audio.bytes, audio.contentType);
    const localUri = await this.objectStore.getUri(key);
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
