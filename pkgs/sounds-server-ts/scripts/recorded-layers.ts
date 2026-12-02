import type { SonicLayer } from '@pkgs/sounds-shared-ts/sonic-identity';

const LAYER_BY_CATEGORY: Readonly<Record<string, SonicLayer>> = {
  navigation: 'touch',
  forms: 'control',
  feedback: 'feedback',
  notifications: 'message',
  social: 'message',
  multiplayer: 'message',
  chat: 'message',
  lobby: 'message',
  voice: 'message',
  misc: 'control',
  commerce: 'reward',
  gameplay: 'play',
};

export function recordedLayerFor(id: string): SonicLayer {
  return LAYER_BY_CATEGORY[id.split('.')[0] ?? ''] ?? 'play';
}
