const ELEVEN_LABS_MODEL = 'eleven_multilingual_v2' as const;
const ELEVEN_LABS_PROVIDER = 'eleven-labs' as const;

export type VoiceSettings = {
  readonly stability: number;
  readonly similarityBoost: number;
  readonly style: number;
  readonly speed: number;
  readonly speakerBoost: boolean;
};

const NARRATOR: VoiceSettings = {
  stability: 0.5,
  similarityBoost: 0.75,
  style: 0,
  speed: 1,
  speakerBoost: true,
};

const LIVELY: VoiceSettings = {
  stability: 0.42,
  similarityBoost: 0.8,
  style: 0.35,
  speed: 1.03,
  speakerBoost: true,
};

function elevenLabsVoice<const N extends string, const V extends string>(
  name: N,
  voiceId: V,
  settings: VoiceSettings = NARRATOR
) {
  return {
    name,
    provider: ELEVEN_LABS_PROVIDER,
    voiceId,
    model: ELEVEN_LABS_MODEL,
    settings,
  } as const;
}

export const Voices = {
  Coach: elevenLabsVoice('Coach', 'FGY2WhTYpPnrIDTdsKH5', LIVELY),
  David: elevenLabsVoice('David', 'Zv7P8CISODgj9wDHyyI9'),
  Sam: elevenLabsVoice('Sam', '7WggD3IoWTIPT19PNyrW'),
  Rachel: elevenLabsVoice('Rachel', '21m00Tcm4TlvDq8ikWAM'),
  JayWayne: elevenLabsVoice('Jay Wayne', '8Ln42OXYupYsag45MAUy'),
  LeoV2: elevenLabsVoice('Leo V2', 'bbGtsRRKUfYO634UxSjz'),
  Mark: elevenLabsVoice('Mark', '1SM7GgM6IMuvQlz2BwM3'),
} as const;

export type Voice = (typeof Voices)[keyof typeof Voices];

export type VoiceProvider = Voice['provider'];
export type VoiceName = Voice['name'];

export const DEFAULT_TTS_VOICE: Voice = Voices.Coach;

export const VOICE_PROVIDERS = ['eleven-labs'] as const satisfies readonly [
  VoiceProvider,
  ...VoiceProvider[],
];

export const VOICE_NAMES: readonly VoiceName[] = Object.values(Voices).map(
  (v): VoiceName => v.name
);

export const VOICES: readonly Voice[] = Object.values(Voices);

export function voiceNamed(name: VoiceName): Voice {
  return VOICES.find((voice) => voice.name === name) ?? DEFAULT_TTS_VOICE;
}

export function ttsProviderIdForVoice(voice: Voice): string {
  if (voice.provider === 'eleven-labs') return 'elevenlabs';
  const exhaustive: never = voice.provider;
  throw new Error(`unknown voice provider: ${exhaustive}`);
}
