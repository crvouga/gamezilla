import type {
  ConnectionPort,
  MotionPort,
  MotionSample,
  ScreenshotPort,
} from '@pkgs/feedback-client-ts/ports';
import type { ScreenBox } from '@pkgs/feedback-shared-ts/types';
import type { Session } from '@pkgs/harness-root-shared-ts/runtime-types';

const PICTURE = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
]);
const SHAKE_SAMPLE_MS = 50;
const SHAKE_SAMPLES = 12;

function createScreenshots() {
  let takesScreenshots = true;
  const marked: (ScreenBox | null)[] = [];
  const takenWhileOpen: boolean[] = [];
  const port: ScreenshotPort = {
    capture(options) {
      if (!takesScreenshots) return Promise.resolve(null);
      marked.push(options?.highlight ?? null);
      takenWhileOpen.push(
        document.querySelector('[data-testid="bug-report-form"]') !== null
      );
      return Promise.resolve({ contentType: 'image/png', bytes: PICTURE });
    },
  };
  return {
    port,
    setTakes(next: boolean): void {
      takesScreenshots = next;
    },
    lastMarks: (): ScreenBox | null | undefined => marked.at(-1),
    lastShowsBugReport: (): boolean | null => takenWhileOpen.at(-1) ?? null,
  };
}

function createConnection() {
  let online = true;
  const listeners = new Set<() => void>();
  const port: ConnectionPort = {
    online: () => online,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  return {
    port,
    setOnline(next: boolean): void {
      online = next;
      for (const listener of listeners) listener();
    },
  };
}

function createMotion() {
  let asksBeforeMotion = false;
  let motionAnswer: boolean | null = null;
  let pressing = false;
  let asking: ((allowed: boolean) => void)[] = [];
  const listeners = new Set<(sample: MotionSample) => void>();
  const open = (): MotionPort => {
    asking = [];
    return {
      available: true,
      needsPermission: asksBeforeMotion,
      requestPermission() {
        if (motionAnswer !== null) return Promise.resolve(motionAnswer);
        if (!pressing) return Promise.resolve(false);
        return new Promise((resolve) => asking.push(resolve));
      },
      subscribe(listener) {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    };
  };
  return {
    open,
    setAsks(next: boolean): void {
      asksBeforeMotion = next;
    },
    answer(allowed: boolean): void {
      motionAnswer = allowed;
      for (const tell of asking.splice(0)) tell(allowed);
    },
    allows(): 'waiting' | 'allowed' | 'refused' {
      if (!asksBeforeMotion) return 'allowed';
      if (motionAnswer === null) return 'waiting';
      return motionAnswer ? 'allowed' : 'refused';
    },
    duringPress(act: () => void): void {
      pressing = true;
      try {
        act();
      } finally {
        pressing = false;
      }
    },
    emit(sample: MotionSample): void {
      for (const listener of listeners) listener(sample);
    },
  };
}

export function createExamplePhone(session: Session) {
  const screenshots = createScreenshots();
  const connection = createConnection();
  const motion = createMotion();
  return {
    screenshot: screenshots.port,
    connection: connection.port,
    motion: motion.open,
    picture: PICTURE,
    setOnline: connection.setOnline,
    setTakesScreenshots: screenshots.setTakes,
    setAsksBeforeMotion: motion.setAsks,
    answerMotion: motion.answer,
    allowsMotion: motion.allows,
    duringPress: motion.duringPress,
    lastScreenshotMarks: screenshots.lastMarks,
    lastScreenshotShowsBugReport: screenshots.lastShowsBugReport,
    async shake(): Promise<void> {
      for (let sample = 0; sample < SHAKE_SAMPLES; sample++) {
        const x = sample % 2 === 0 ? 30 : -30;
        motion.emit({ x, y: 0, z: 9.8 });
        await session.advanceTime(SHAKE_SAMPLE_MS);
      }
      await session.waitForIdle();
    },
  };
}
