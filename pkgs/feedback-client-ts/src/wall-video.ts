import { attachmentType } from '@pkgs/feedback-shared-ts/bug-report';
import type {
  CompressedVideo,
  VideoCompressionInput,
  VideoCompressionOptions,
  VideoCompressionPort,
} from './ports';
import {
  compressedVideoName,
  pickVideoMimeType,
  planVideoCompression,
  type VideoCompressionPlan,
  type VideoMimeFormat,
} from './video-compression';

type BrowserWindow = Window & typeof globalThis;

type CapturableCanvas = HTMLCanvasElement & {
  captureStream?: (frameRate?: number) => MediaStream;
};

type RecordingArgs = {
  readonly view: BrowserWindow;
  readonly video: HTMLVideoElement;
  readonly context: CanvasRenderingContext2D;
  readonly stream: MediaStream;
  readonly format: VideoMimeFormat;
  readonly plan: VideoCompressionPlan;
  readonly maxBytes: number;
  readonly durationSeconds: number;
  readonly signal: AbortSignal | undefined;
};

const METADATA_TIMEOUT_MS = 10_000;
const RECORD_GRACE_MS = 15_000;
const CHUNK_TIMESLICE_MS = 500;
const OVERFLOW_RATIO = 1.1;

function waitForMetadata(
  video: HTMLVideoElement,
  view: BrowserWindow,
  signal: AbortSignal | undefined
): Promise<boolean> {
  if (signal?.aborted) return Promise.resolve(false);
  if (video.readyState >= 1 && video.videoWidth > 0)
    return Promise.resolve(true);
  return new Promise((resolve) => {
    const listeners = new AbortController();
    let settled = false;
    const finish = (ok: boolean): void => {
      if (settled) return;
      settled = true;
      view.clearTimeout(timer);
      listeners.abort();
      resolve(ok);
    };
    const timer = view.setTimeout(() => finish(false), METADATA_TIMEOUT_MS);
    const opts = { once: true, signal: listeners.signal };
    video.addEventListener('loadedmetadata', () => finish(true), opts);
    video.addEventListener('error', () => finish(false), opts);
    signal?.addEventListener('abort', () => finish(false), opts);
  });
}

function stopRecorder(recorder: MediaRecorder): void {
  if (recorder.state === 'inactive') return;
  try {
    recorder.stop();
  } catch {
    return;
  }
}

function stopStream(stream: MediaStream): void {
  for (const track of stream.getTracks()) track.stop();
}

function startFrameInterval(
  view: BrowserWindow,
  video: HTMLVideoElement,
  context: CanvasRenderingContext2D,
  plan: VideoCompressionPlan
): () => void {
  const draw = (): void => {
    context.drawImage(video, 0, 0, plan.width, plan.height);
  };
  draw();
  const handle = view.setInterval(
    draw,
    Math.max(16, Math.round(1000 / plan.fps))
  );
  return () => view.clearInterval(handle);
}

function attachRecorderHandlers(args: {
  readonly recorder: MediaRecorder;
  readonly format: VideoMimeFormat;
  readonly maxBytes: number;
  readonly signal: AbortSignal | undefined;
  readonly listenerSignal: AbortSignal;
  readonly finish: (blob: Blob | null) => void;
  readonly fail: () => void;
}): void {
  const { recorder, format, maxBytes, signal, listenerSignal, finish, fail } =
    args;
  const chunks: Blob[] = [];
  const overflowLimit = Math.ceil(maxBytes * OVERFLOW_RATIO);
  let collectedBytes = 0;

  recorder.addEventListener(
    'dataavailable',
    (event) => {
      if (event.data.size === 0) return;
      chunks.push(event.data);
      collectedBytes += event.data.size;
      if (collectedBytes > overflowLimit) fail();
    },
    { signal: listenerSignal }
  );
  recorder.addEventListener('error', fail, {
    once: true,
    signal: listenerSignal,
  });
  recorder.addEventListener(
    'stop',
    () =>
      finish(
        signal?.aborted || chunks.length === 0
          ? null
          : new Blob(chunks, { type: format.mimeType })
      ),
    { once: true, signal: listenerSignal }
  );
}

function recordVideo(args: RecordingArgs): Promise<Blob | null> {
  const { view, video, context, stream, format, plan, maxBytes, signal } = args;
  const recorder = new view.MediaRecorder(stream, {
    mimeType: format.mimeType,
    videoBitsPerSecond: plan.videoBitsPerSecond,
  });

  return new Promise((resolve) => {
    const listeners = new AbortController();
    let settled = false;
    const stopFrames = startFrameInterval(view, video, context, plan);
    const finish = (blob: Blob | null): void => {
      if (settled) return;
      settled = true;
      view.clearTimeout(timer);
      stopFrames();
      listeners.abort();
      stopRecorder(recorder);
      resolve(blob);
    };
    const fail = (): void => finish(null);
    const once = { once: true, signal: listeners.signal };

    attachRecorderHandlers({
      recorder,
      format,
      maxBytes,
      signal,
      listenerSignal: listeners.signal,
      finish,
      fail,
    });
    const deadlineMs = Math.ceil(args.durationSeconds * 1000) + RECORD_GRACE_MS;
    const timer = view.setTimeout(fail, deadlineMs);
    video.addEventListener(
      'ended',
      () => {
        context.drawImage(video, 0, 0, plan.width, plan.height);
        stopFrames();
        stopRecorder(recorder);
      },
      once
    );
    video.addEventListener('error', fail, once);
    signal?.addEventListener('abort', fail, once);

    recorder.start(CHUNK_TIMESLICE_MS);
    void Promise.resolve(video.play()).catch(fail);
  });
}

function supportedFormat(view: BrowserWindow): VideoMimeFormat | null {
  if (
    typeof view.MediaRecorder !== 'function' ||
    typeof view.URL.createObjectURL !== 'function'
  )
    return null;
  return pickVideoMimeType((type) => view.MediaRecorder.isTypeSupported(type));
}

function createCaptureCanvas(
  document: Document,
  plan: VideoCompressionPlan
): {
  readonly context: CanvasRenderingContext2D;
  readonly stream: MediaStream;
} | null {
  const canvas: CapturableCanvas = document.createElement('canvas');
  canvas.width = plan.width;
  canvas.height = plan.height;
  const context = canvas.getContext('2d');
  if (!context || typeof canvas.captureStream !== 'function') return null;
  return { context, stream: canvas.captureStream(plan.fps) };
}

function releaseVideo(video: HTMLVideoElement): void {
  video.pause();
  video.removeAttribute('src');
  video.load();
}

async function encodeLoadedVideo(args: {
  readonly document: Document;
  readonly view: BrowserWindow;
  readonly video: HTMLVideoElement;
  readonly fileName: string;
  readonly format: VideoMimeFormat;
  readonly options: VideoCompressionOptions;
}): Promise<CompressedVideo | null> {
  const { document, view, video, fileName, format, options } = args;
  const plan = planVideoCompression({
    width: video.videoWidth,
    height: video.videoHeight,
    durationSeconds: video.duration,
    maxBytes: options.maxBytes,
  });
  if (!plan) return null;
  const capture = createCaptureCanvas(document, plan);
  if (!capture) return null;
  try {
    const encoded = await recordVideo({
      view,
      video,
      context: capture.context,
      stream: capture.stream,
      format,
      plan,
      maxBytes: options.maxBytes,
      durationSeconds: video.duration,
      signal: options.signal,
    });
    if (!encoded || options.signal?.aborted) return null;
    const bytes = new Uint8Array(await encoded.arrayBuffer());
    if (bytes.byteLength === 0 || bytes.byteLength > options.maxBytes)
      return null;
    return {
      name: compressedVideoName(fileName, format.extension),
      contentType: attachmentType(format.mimeType),
      bytes,
    };
  } finally {
    stopStream(capture.stream);
  }
}

async function compress(
  document: Document,
  file: VideoCompressionInput,
  options: VideoCompressionOptions
): Promise<CompressedVideo | null> {
  const view = document.defaultView;
  if (!view || options.signal?.aborted) return null;
  const format = supportedFormat(view);
  if (!format) return null;
  const blob = await file.blob();
  if (options.signal?.aborted) return null;

  const objectUrl = view.URL.createObjectURL(blob);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  video.src = objectUrl;
  try {
    const loaded = await waitForMetadata(video, view, options.signal);
    if (!loaded || options.signal?.aborted) return null;
    return await encodeLoadedVideo({
      document,
      view,
      video,
      fileName: file.name,
      format,
      options,
    });
  } finally {
    releaseVideo(video);
    view.URL.revokeObjectURL(objectUrl);
  }
}

export function browserVideoCompressionPort(
  document: Document
): VideoCompressionPort {
  return {
    compress: (file, options) =>
      compress(document, file, options).catch(() => null),
  };
}
