import type { LightCyclesFrameProfile } from './light-cycles-frame-probe';

export const LIGHT_CYCLES_FRAME_PROFILES: Readonly<
  Record<string, LightCyclesFrameProfile>
> = {
  'bot on a phone': {
    play: 'bot',
    network: { latencyMeanMs: 0, latencyJitterMs: 0, dropProbability: 0 },
    storageMs: 4,
    timerLateMs: 1,
    displayHz: 60,
    seconds: 20,
  },
  'two devices on one network': {
    play: 'two-devices',
    network: { latencyMeanMs: 3, latencyJitterMs: 3, dropProbability: 0 },
    storageMs: 10,
    timerLateMs: 2,
    displayHz: 60,
    seconds: 20,
  },
};

export const LIGHT_CYCLES_FRAME_SEEDS = [1, 2, 3] as const;
