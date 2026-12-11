import { defineContext } from '@pkgs/solid-context-client-ts/define-context';
import type { Accessor } from 'solid-js';

export type SpeakingAvatarSpeechArgs = {
  readonly text: string;
  readonly contextKey?: string | undefined;
  readonly enabled: boolean;
};

export type SpeakingAvatarSpeech = {
  readonly isLoading: Accessor<boolean>;
  readonly isSpeaking: Accessor<boolean>;
};

export type SpeakingAvatarSpeaker = (
  args: Accessor<SpeakingAvatarSpeechArgs>
) => SpeakingAvatarSpeech;

const CoachVoiceContext = defineContext<SpeakingAvatarSpeaker>('CoachVoice');

export const CoachVoiceProvider = CoachVoiceContext.Provider;

export function useCoachVoice(): SpeakingAvatarSpeaker | undefined {
  return CoachVoiceContext.useOptional();
}
