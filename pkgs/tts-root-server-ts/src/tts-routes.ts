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
import type { Voice, VoiceName } from '@pkgs/tts-root-shared-ts/tts-voice';
import {
  VOICE_NAMES,
  VOICE_PROVIDERS,
  voiceNamed,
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

type VoiceFields = {
  readonly name: unknown;
  readonly provider: unknown;
  readonly voiceId: unknown;
  readonly model: unknown;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object';
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}

function isOneOf<const T extends string>(
  options: readonly T[],
  value: unknown
): value is T {
  return (
    typeof value === 'string' && options.some((option) => option === value)
  );
}

function isVoiceFields(
  fields: VoiceFields
): fields is VoiceFields & { readonly name: VoiceName } {
  return (
    isOneOf(VOICE_PROVIDERS, fields.provider) &&
    isOneOf(VOICE_NAMES, fields.name) &&
    isNonEmptyString(fields.voiceId) &&
    isNonEmptyString(fields.model)
  );
}

function voiceFieldError(raw: Record<string, unknown>): string {
  if (!isOneOf(VOICE_PROVIDERS, raw['provider'])) {
    return `voice.provider must be one of: ${VOICE_PROVIDERS.join(', ')}`;
  }
  if (!isOneOf(VOICE_NAMES, raw['name'])) {
    return `voice.name must be one of: ${VOICE_NAMES.join(', ')}`;
  }
  if (!isNonEmptyString(raw['voiceId'])) {
    return 'voice.voiceId must be a non-empty string';
  }
  return 'voice.model must be a non-empty string';
}

function parseFormat(
  raw: unknown
): TtsAudioFormat | { readonly error: string } {
  if (typeof raw !== 'string') {
    return { error: 'format must be a string' };
  }
  if (!isOneOf(TTS_AUDIO_FORMATS, raw)) {
    return {
      error: `format must be one of: ${TTS_AUDIO_FORMATS.join(', ')}`,
    };
  }
  return raw;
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

function parseVoice(raw: unknown): Voice | { readonly error: string } {
  if (!isRecord(raw)) {
    return { error: 'voice must be a JSON object' };
  }
  const fields: VoiceFields = {
    name: raw['name'],
    provider: raw['provider'],
    voiceId: raw['voiceId'],
    model: raw['model'],
  };
  if (!isVoiceFields(fields)) {
    return { error: voiceFieldError(raw) };
  }
  return voiceNamed(fields.name);
}

function parseSynthesizeBody(raw: unknown): ParsedSynthesizeBody {
  if (!isRecord(raw)) {
    return { ok: false, error: 'request body must be a JSON object' };
  }

  const text = parseText(raw['text']);
  if (typeof text !== 'string') return { ok: false, error: text.error };

  const voice = parseVoice(raw['voice']);
  if ('error' in voice) return { ok: false, error: voice.error };

  const format = parseFormat(raw['format']);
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
      if (!isOneOf(TTS_AUDIO_FORMATS, ext)) {
        return c.json({ error: 'invalid extension' }, 400);
      }
      const key = ttsObjectKey(provider.id, hash, ext);
      const stored = await objectStore.get(key);
      if (stored === null) {
        return c.json({ error: 'not found' }, 404);
      }
      const contentType = stored.contentType || ttsContentTypeFor(ext);
      return new Response(stored.body, {
        status: 200,
        headers: audioCacheHeaders(contentType),
      });
    });
}
