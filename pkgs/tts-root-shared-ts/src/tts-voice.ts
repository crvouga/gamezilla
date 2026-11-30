const ELEVEN_LABS_MODEL = 'eleven_turbo_v2_5' as const;
const ELEVEN_LABS_PROVIDER = 'eleven-labs' as const;

function elevenLabsVoice<const N extends string, const V extends string>(
  name: N,
  voiceId: V
) {
  return {
    name,
    provider: ELEVEN_LABS_PROVIDER,
    voiceId,
    model: ELEVEN_LABS_MODEL,
  } as const;
}

export const Voices = {
  David: elevenLabsVoice('David', 'Zv7P8CISODgj9wDHyyI9'),
  Sam: elevenLabsVoice('Sam', '7WggD3IoWTIPT19PNyrW'),
  Olivia: elevenLabsVoice('Olivia', '1SM7GgM6IMuvQlz2BwM3'),
  Rachel: elevenLabsVoice('Rachel', '21m00Tcm4TlvDq8ikWAM'),
  JayWayne: elevenLabsVoice('Jay Wayne', '8Ln42OXYupYsag45MAUy'),
  LeoV2: elevenLabsVoice('Leo V2', 'bbGtsRRKUfYO634UxSjz'),
  Mark: elevenLabsVoice('Mark', '1SM7GgM6IMuvQlz2BwM3'),
} as const;

export type Voice = (typeof Voices)[keyof typeof Voices];

export type VoiceProvider = Voice['provider'];
export type VoiceName = Voice['name'];

export const DEFAULT_TTS_VOICE: Voice = Voices.Mark;

export const VOICE_PROVIDERS = ['eleven-labs'] as const satisfies readonly [
  VoiceProvider,
  ...VoiceProvider[],
];

export const VOICE_NAMES: readonly VoiceName[] = Object.values(Voices).map(
  (v): VoiceName => v.name
);

export const VOICES: readonly Voice[] = Object.values(Voices);

export function ttsProviderIdForVoice(voice: Voice): string {
  if (voice.provider === 'eleven-labs') return 'elevenlabs';
  const exhaustive: never = voice.provider;
  throw new Error(`unknown voice provider: ${exhaustive as string}`);
}
