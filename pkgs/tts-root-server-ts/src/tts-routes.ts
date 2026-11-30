import type { ObjectStore } from '@pkgs/object-store-root-shared-ts/interface';
import { normalizeTextForTts } from '@pkgs/tts-root-shared-ts/normalize-text-for-tts';
import type { TtsProvider } from '@pkgs/tts-root-shared-ts/tts-provider';
import { isTtsProviderError } from '@pkgs/tts-root-shared-ts/tts-provider';
import type {
  TtsAudioFormat,
  TtsSynthesizeResponse,
} from '@pkgs/tts-root-shared-ts/tts-types';
import {
  TTS_AUDIO_FORMATS,
  ttsContentTypeFor,
} from '@pkgs/tts-root-shared-ts/tts-types';
import type {
  Voice,
  VoiceName,
  VoiceProvider,
} from '@pkgs/tts-root-shared-ts/tts-voice';
import {
  VOICE_NAMES,
  VOICE_PROVIDERS,
} from '@pkgs/tts-root-shared-ts/tts-voice';
import { Hono } from 'hono';
import { synthesizeWithCache, ttsObjectKey } from './tts-synthesize';

const TEXT_MAX_LEN = 5000;
const HASH_PATTERN = /^[0-9a-f]{32}$/;

export type TtsRequireAuth = (req: Request) => Promise<unknown>;

export type CreateTtsAppOptions = {
  readonly provider: TtsProvider;
  readonly objectStore: ObjectStore;
  readonly requireAuth: TtsRequireAuth;
  readonly publicPathPrefix?: string;
};

type ParsedSynthesizeBody =
  | {
      readonly ok: true;
      readonly text: string;
      readonly voice: Voice;
      readonly format: TtsAudioFormat;
    }
  | { readonly ok: false; readonly error: string };

function parseFormat(
  raw: unknown
): TtsAudioFormat | { readonly error: string } {
  if (typeof raw !== 'string') {
    return { error: 'format must be a string' };
  }
  if (!(TTS_AUDIO_FORMATS as readonly string[]).includes(raw)) {
    return {
      error: `format must be one of: ${TTS_AUDIO_FORMATS.join(', ')}`,
    };
  }
  return raw as TtsAudioFormat;
}

function parseText(raw: unknown): string | { readonly error: string } {
  if (typeof raw !== 'string') {
    return { error: 'text must be a string' };
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return { error: 'text must be non-empty' };
  }
  if (trimmed.length > TEXT_MAX_LEN) {
    return { error: `text must be <= ${TEXT_MAX_LEN} chars` };
  }
  return normalizeTextForTts(trimmed);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}

function parseVoice(raw: unknown): Voice | { readonly error: string } {
  if (raw === null || typeof raw !== 'object') {
    return { error: 'voice must be a JSON object' };
  }
  const obj = raw as Record<string, unknown>;

  const provider = obj['provider'];
  if (
    typeof provider !== 'string' ||
    !(VOICE_PROVIDERS as readonly string[]).includes(provider)
  ) {
    return {
      error: `voice.provider must be one of: ${VOICE_PROVIDERS.join(', ')}`,
    };
  }
  const name = obj['name'];
  if (
    typeof name !== 'string' ||
    !(VOICE_NAMES as readonly string[]).includes(name)
  ) {
    return {
      error: `voice.name must be one of: ${VOICE_NAMES.join(', ')}`,
    };
  }
  if (!isNonEmptyString(obj['voiceId'])) {
    return { error: 'voice.voiceId must be a non-empty string' };
  }
  if (!isNonEmptyString(obj['model'])) {
    return { error: 'voice.model must be a non-empty string' };
  }
  return {
    name: name as VoiceName,
    provider: provider as VoiceProvider,
    voiceId: obj['voiceId'],
    model: obj['model'],
  } as Voice;
}

function parseSynthesizeBody(raw: unknown): ParsedSynthesizeBody {
  if (raw === null || typeof raw !== 'object') {
    return { ok: false, error: 'request body must be a JSON object' };
  }
  const obj = raw as Record<string, unknown>;

  const text = parseText(obj['text']);
  if (typeof text !== 'string') return { ok: false, error: text.error };

  const voice = parseVoice(obj['voice']);
  if ('error' in voice) return { ok: false, error: voice.error };

  const format = parseFormat(obj['format']);
  if (typeof format !== 'string') return { ok: false, error: format.error };

  return { ok: true, text, voice, format };
}

function buildAudioPath(
  hash: string,
  format: TtsAudioFormat,
  publicPathPrefix = ''
): string {
  const prefix = publicPathPrefix.replace(/\/+$/, '');
  return `${prefix}/tts/audio/${hash}.${format}`;
}

function audioCacheHeaders(contentType: string): Record<string, string> {
  return {
    'Content-Type': contentType,
    'Cache-Control': 'public, max-age=31536000, immutable',
    'Cross-Origin-Resource-Policy': 'cross-origin',
  };
}

export function createTtsApp(options: CreateTtsAppOptions) {
  const { provider, objectStore, requireAuth, publicPathPrefix = '' } = options;

  return new Hono()
    .post('/tts/synthesize', async (c) => {
      await requireAuth(c.req.raw);

      const raw: unknown = await c.req.json().catch(() => null);
      const parsed = parseSynthesizeBody(raw);
      if (!parsed.ok) {
        return c.json({ error: parsed.error }, 400);
      }

      try {
        const result = await synthesizeWithCache(
          { provider, objectStore },
          {
            text: parsed.text,
            voice: parsed.voice,
            format: parsed.format,
          }
        );
        const body: TtsSynthesizeResponse = {
          url: buildAudioPath(result.hash, parsed.format, publicPathPrefix),
          hash: result.hash,
          contentType: result.contentType,
          cached: result.cached,
        };
        return c.json(body, 200);
      } catch (err: unknown) {
        if (isTtsProviderError(err)) {
          return c.json(
            { error: err.message, providerId: err.providerId },
            502
          );
        }
        throw err;
      }
    })
    .get('/tts/audio/:hashWithExt', async (c) => {
      const param = c.req.param('hashWithExt');
      const dotIdx = param.lastIndexOf('.');
      const hash = dotIdx > 0 ? param.slice(0, dotIdx) : param;
      const ext = dotIdx > 0 ? param.slice(dotIdx + 1) : 'mp3';
      if (!HASH_PATTERN.test(hash)) {
        return c.json({ error: 'invalid hash' }, 400);
      }
      if (!(TTS_AUDIO_FORMATS as readonly string[]).includes(ext)) {
        return c.json({ error: 'invalid extension' }, 400);
      }
      const format = ext as TtsAudioFormat;
      const key = ttsObjectKey(provider.id, hash, format);
      const stored = await objectStore.get(key);
      if (stored === null) {
        return c.json({ error: 'not found' }, 404);
      }
      const contentType = stored.contentType || ttsContentTypeFor(format);
      return new Response(stored.body, {
        status: 200,
        headers: audioCacheHeaders(contentType),
      });
    });
}
