import { Assert } from '@pkgs/assert-root-shared-ts/assert';
import type {
  TtsProvider,
  TtsSynthesizeInput,
  TtsSynthesizeOutput,
} from '@pkgs/tts-root-shared-ts/tts-provider';
import { TtsProviderError } from '@pkgs/tts-root-shared-ts/tts-provider';

const ELEVEN_LABS_BASE_URL = 'https://api.elevenlabs.io/v1';

const assert: Assert = Assert.validation();

type FetchFn = (
  input: RequestInfo | URL,
  init?: RequestInit
) => Promise<Response>;

export type ElevenLabsTtsProviderOptions = {
  readonly apiKey: string;
  readonly fetch: FetchFn;
  readonly baseUrl?: string;
};

function outputFormatFor(format: TtsSynthesizeInput['format']): string {
  if (format === 'mp3') return 'mp3_44100_128';
  return 'pcm_44100';
}

function contentTypeFor(format: TtsSynthesizeInput['format']): string {
  if (format === 'mp3') return 'audio/mpeg';
  return 'audio/wav';
}

export class ElevenLabsTtsProvider implements TtsProvider {
  readonly id = 'elevenlabs';
  private readonly apiKey: string;
  private readonly fetchFn: FetchFn;
  private readonly baseUrl: string;

  constructor(options: ElevenLabsTtsProviderOptions) {
    assert.nonEmptyString(
      options.apiKey.trim(),
      'ElevenLabsTtsProvider: apiKey must be non-empty'
    );
    this.apiKey = options.apiKey;
    this.fetchFn = options.fetch;
    this.baseUrl = options.baseUrl ?? ELEVEN_LABS_BASE_URL;
  }

  async synthesize(input: TtsSynthesizeInput): Promise<TtsSynthesizeOutput> {
    assert.equals(
      input.voice.provider,
      'eleven-labs',
      'ElevenLabsTtsProvider only handles eleven-labs voices',
      { received: input.voice.provider, voiceName: input.voice.name }
    );

    const url = new URL(
      `${this.baseUrl}/text-to-speech/${encodeURIComponent(input.voice.voiceId)}`
    );
    url.searchParams.set('output_format', outputFormatFor(input.format));

    const response = await this.fetchFn(url.toString(), {
      method: 'POST',
      headers: {
        'xi-api-key': this.apiKey,
        'Content-Type': 'application/json',
        Accept: contentTypeFor(input.format),
      },
      body: JSON.stringify({
        text: input.text,
        model_id: input.voice.model,
        voice_settings: {
          stability: input.voice.settings.stability,
          similarity_boost: input.voice.settings.similarityBoost,
          style: input.voice.settings.style,
          speed: input.voice.settings.speed,
          use_speaker_boost: input.voice.settings.speakerBoost,
        },
      }),
    });

    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      throw new TtsProviderError(
        `ElevenLabs returned ${response.status}: ${detail.slice(0, 256)}`,
        this.id,
        response.status
      );
    }

    const buffer = await response.arrayBuffer();
    if (
      buffer.byteLength === 0 ||
      !response.headers.get('content-type')?.startsWith('audio/')
    )
      throw new TtsProviderError('Invalid audio response', this.id);
    return {
      bytes: new Uint8Array(buffer),
      contentType: contentTypeFor(input.format),
    };
  }
}
