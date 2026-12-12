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

type FetchFn = (
  input: RequestInfo | URL,
  init?: RequestInit
) => Promise<Response>;

export type TtsClientOptions = {
  readonly apiUrl: string;
  readonly objectStore: ObjectStore;
  readonly fetch: FetchFn;
};

export type RecordingRequest = TtsSynthesizeRequest & {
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

  async loadRecording(req: RecordingRequest): Promise<TtsSynthesizeResponse> {
    const key = await ttsCacheKey({
      providerId: ttsProviderIdForVoice(req.voice),
      voice: req.voice,
      text: normalizeTextForTts(req.text),
      format: req.format,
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
    if (!bytes.length)
      throw new TtsClientError('Empty recording', response.status);
    await this.objectStore.put(key, bytes, contentType);
    const local = await this.objectStore.getUri(key);
    if (!local) throw new TtsClientError('Recording unavailable locally', 0);
    return {
      url: local,
      hash: key,
      contentType,
      cached: false,
    };
  }
}
