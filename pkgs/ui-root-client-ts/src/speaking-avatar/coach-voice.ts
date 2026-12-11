import { defineContext } from '@pkgs/solid-context-client-ts/define-context';
import type { SpeakingAvatarSpeaker } from './index';

const CoachVoiceContext = defineContext<SpeakingAvatarSpeaker>('CoachVoice');

export const CoachVoiceProvider = CoachVoiceContext.Provider;

export function useCoachVoice(): SpeakingAvatarSpeaker | undefined {
  return CoachVoiceContext.useOptional();
}
