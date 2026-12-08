import type {
  ConnectionPort,
  ScreenshotPort,
  VideoCompressionPort,
} from '@pkgs/feedback-client-ts/ports';
import type { ScreenBox } from '@pkgs/feedback-shared-ts/types';

const PICTURE = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
]);
const COMPRESSED_VIDEO = new Uint8Array([
  0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70,
]);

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

function createVideoCompression() {
  let compressesVideos = true;
  const port: VideoCompressionPort = {
    compress(file) {
      if (!compressesVideos) return Promise.resolve(null);
      return Promise.resolve({
        name: file.name,
        contentType: 'video/mp4',
        bytes: COMPRESSED_VIDEO,
      });
    },
  };
  return {
    port,
    setCompresses(next: boolean): void {
      compressesVideos = next;
    },
  };
}

export function createExamplePhone() {
  const screenshots = createScreenshots();
  const videoCompression = createVideoCompression();
  const connection = createConnection();
  return {
    screenshot: screenshots.port,
    compressVideo: videoCompression.port,
    connection: connection.port,
    picture: PICTURE,
    setOnline: connection.setOnline,
    setTakesScreenshots: screenshots.setTakes,
    setCompressesVideos: videoCompression.setCompresses,
    lastScreenshotMarks: screenshots.lastMarks,
    lastScreenshotShowsBugReport: screenshots.lastShowsBugReport,
  };
}
