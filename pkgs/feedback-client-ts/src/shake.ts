import type { Clock } from '@pkgs/clock-shared-ts/types';
import type { MotionPort, MotionSample } from './ports';
import type { BugReportStorage, ShakePreference } from './storage';

const HARD_MOTION = 13;
const WINDOW_MS = 500;
const MIN_SPAN_MS = 250;
const COOLDOWN_MS = 2000;

export function createShakeDetector(
  clock: Clock
): (sample: MotionSample) => boolean {
  let recent: { at: number; hard: boolean }[] = [];
  let quietUntil = 0;
  return (sample) => {
    const at = clock.now();
    if (at < quietUntil) return false;
    recent.push({
      at,
      hard: Math.hypot(sample.x, sample.y, sample.z) > HARD_MOTION,
    });
    recent = recent.filter((entry) => entry.at > at - WINDOW_MS);
    const span = at - (recent[0]?.at ?? at);
    const hard = recent.filter((entry) => entry.hard).length;
    if (span < MIN_SPAN_MS || hard * 4 < recent.length * 3) return false;
    recent = [];
    quietUntil = at + COOLDOWN_MS;
    return true;
  };
}

export type ShakeState =
  | 'on'
  | 'off'
  | 'needs-permission'
  | 'refused'
  | 'unavailable';

type PhoneAnswer = 'allowed' | 'waiting' | 'refused';

export class ShakeControl {
  private started = false;
  private wanted = true;
  private savedPreference: ShakePreference | null = null;
  private phone: PhoneAnswer = 'waiting';
  private stop: (() => void) | null = null;
  private rearming: Promise<void> | null = null;
  private disposed = false;
  private readonly listeners = new Set<() => void>();
  readonly ready: Promise<void>;

  constructor(
    private readonly options: {
      readonly motion: MotionPort;
      readonly storage: BugReportStorage;
      readonly clock: Clock;
      readonly onShake: () => void;
    }
  ) {
    this.ready = this.start().catch(() => undefined);
  }

  readonly state = (): ShakeState => {
    if (!this.started) return 'unavailable';
    if (!this.wanted) return 'off';
    if (this.phone === 'allowed') return 'on';
    return this.phone === 'refused' ? 'refused' : 'needs-permission';
  };

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private allowed(): Promise<boolean> {
    return this.options.motion.requestPermission().catch(() => false);
  }

  private sync(): void {
    const feel = this.wanted && this.phone === 'allowed' && !this.disposed;
    if (feel && this.stop === null) {
      const shaken = createShakeDetector(this.options.clock);
      this.stop = this.options.motion.subscribe((sample) => {
        if (shaken(sample)) this.options.onShake();
      });
    } else if (!feel) {
      this.stop?.();
      this.stop = null;
    }
    for (const listener of this.listeners) listener();
  }

  private async start(): Promise<void> {
    const { motion, storage } = this.options;
    if (!motion.available) return;
    const preference = await storage.shakePreference();
    this.savedPreference = preference;
    this.wanted = preference !== 'off';
    if (!motion.needsPermission) this.phone = 'allowed';
    else if (preference === 'on' && (await this.allowed()))
      this.phone = 'allowed';
    this.started = true;
    this.sync();
  }

  private async ask(): Promise<void> {
    const { motion, storage } = this.options;
    if (!motion.available) return;
    const answer =
      motion.needsPermission && this.phone !== 'allowed'
        ? this.allowed()
        : Promise.resolve(true);
    await this.ready;
    this.phone = (await answer) ? 'allowed' : 'refused';
    if (this.wanted && this.phone === 'allowed') {
      this.savedPreference = 'on';
      await storage.setShakePreference('on');
    }
    this.sync();
  }

  /**
   * Re-checks motion permission during a user gesture when the person already
   * opted in previously (e.g. iOS Safari rejects permission checks on load
   * without a gesture). Never flips to refused or clears the saved preference.
   */
  readonly rearm = (): Promise<void> => {
    if (
      !this.started ||
      !this.wanted ||
      this.savedPreference !== 'on' ||
      this.phone !== 'waiting' ||
      !this.options.motion.needsPermission ||
      this.disposed
    )
      return Promise.resolve();
    this.rearming ??= this.allowed()
      .then((granted) => {
        if (granted && this.wanted && !this.disposed) {
          this.phone = 'allowed';
          this.sync();
        }
      })
      .finally(() => {
        this.rearming = null;
      });
    return this.rearming;
  };

  readonly allow = (): Promise<void> => this.ask();

  readonly turnOn = async (): Promise<void> => {
    if (!this.options.motion.available) return;
    const asked = this.ask();
    await this.ready;
    this.wanted = true;
    this.savedPreference = 'on';
    this.sync();
    await this.options.storage.setShakePreference('on');
    await asked;
  };

  readonly turnOff = async (): Promise<void> => {
    await this.ready;
    if (!this.options.motion.available) return;
    this.wanted = false;
    this.savedPreference = 'off';
    this.sync();
    await this.options.storage.setShakePreference('off');
  };

  dispose(): void {
    this.disposed = true;
    this.stop?.();
    this.stop = null;
    this.listeners.clear();
  }
}
