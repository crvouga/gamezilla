import {
  attachmentName,
  attachmentType,
  isVideoAttachment,
  MAX_ATTACHMENT_BYTES,
  MAX_ATTACHMENTS,
  MAX_SCREENSHOT_BYTES,
  MAX_SCREENSHOTS,
  MAX_VIDEO_SOURCE_BYTES,
  pictureType,
  SCREENSHOT_TYPE,
} from '@pkgs/feedback-shared-ts/bug-report';
import type { BugReportNotice } from './copy';
import type { VideoCompressionPort } from './ports';
import type { BugReportStorage, Draft } from './storage';

export type ChosenFile = {
  readonly name: string;
  readonly contentType: string;
  readonly size: number;
  read(): Promise<Uint8Array>;
  blob?(): Promise<Blob>;
};

type AddEnvironment = {
  readonly storage: BugReportStorage;
  readonly createId: () => string;
  readonly capturing: boolean;
  readonly compressVideo?: VideoCompressionPort | undefined;
  readonly signal?: AbortSignal | undefined;
  readonly onCompressing?: ((active: boolean) => void) | undefined;
};

type AddOutcome =
  | { readonly refused: BugReportNotice }
  | { readonly added: 'screenshot' | 'attachment' }
  | { readonly cancelled: true };

function toBlobPart(bytes: Uint8Array): BlobPart {
  return bytes.buffer instanceof ArrayBuffer &&
    bytes.byteOffset === 0 &&
    bytes.byteLength === bytes.buffer.byteLength
    ? bytes.buffer
    : bytes.slice();
}

async function saveAttachment(
  environment: AddEnvironment,
  draft: Draft,
  file: { readonly name: string; readonly contentType: string },
  bytes: Uint8Array
): Promise<AddOutcome> {
  if (environment.signal?.aborted) return { cancelled: true };
  if (bytes.byteLength > MAX_ATTACHMENT_BYTES)
    return { refused: 'attachment-too-large' };
  if (draft.attachments.length >= MAX_ATTACHMENTS)
    return { refused: 'too-many-attachments' };
  const id = environment.createId();
  await environment.storage.putAttachment(id, bytes);
  draft.attachments.push({
    id,
    name: attachmentName(file.name),
    contentType: attachmentType(file.contentType),
    size: bytes.byteLength,
  });
  await environment.storage.saveDraft(draft);
  return { added: 'attachment' };
}

async function addCompressedVideo(
  environment: AddEnvironment,
  draft: Draft,
  file: ChosenFile
): Promise<AddOutcome> {
  if (draft.attachments.length >= MAX_ATTACHMENTS)
    return { refused: 'too-many-attachments' };
  const compressor = environment.compressVideo;
  if (
    !compressor ||
    !isVideoAttachment(file.contentType, file.name) ||
    file.size > MAX_VIDEO_SOURCE_BYTES
  )
    return { refused: 'attachment-too-large' };

  environment.onCompressing?.(true);
  try {
    const blob =
      file.blob ??
      (async () =>
        new Blob([toBlobPart(await file.read())], { type: file.contentType }));
    const compressed = await compressor.compress(
      {
        name: file.name,
        contentType: file.contentType,
        size: file.size,
        blob,
      },
      { maxBytes: MAX_ATTACHMENT_BYTES, signal: environment.signal }
    );
    if (environment.signal?.aborted) return { cancelled: true };
    if (
      !compressed ||
      compressed.bytes.byteLength === 0 ||
      compressed.bytes.byteLength > MAX_ATTACHMENT_BYTES
    )
      return { refused: 'attachment-too-large' };
    return await saveAttachment(
      environment,
      draft,
      compressed,
      compressed.bytes
    );
  } finally {
    environment.onCompressing?.(false);
  }
}

async function saveScreenshot(
  environment: AddEnvironment,
  draft: Draft,
  contentType: string,
  bytes: Uint8Array
): Promise<AddOutcome> {
  if (bytes.byteLength > MAX_SCREENSHOT_BYTES) return { refused: 'too-large' };
  const taken = draft.screenshots.length + (environment.capturing ? 1 : 0);
  if (taken >= MAX_SCREENSHOTS) return { refused: 'too-many' };
  const id = environment.createId();
  await environment.storage.putPicture(id, { contentType, bytes });
  draft.screenshots.push({ id, contentType, auto: false });
  await environment.storage.saveDraft(draft);
  return { added: 'screenshot' };
}

export async function addToDraft(
  environment: AddEnvironment,
  draft: Draft,
  file: ChosenFile
): Promise<AddOutcome> {
  const pictureSized = SCREENSHOT_TYPE.test(file.contentType);
  if (pictureSized && file.size > MAX_SCREENSHOT_BYTES)
    return { refused: 'too-large' };
  if (!pictureSized && file.size > MAX_ATTACHMENT_BYTES)
    return addCompressedVideo(environment, draft, file);
  const bytes = await file.read();
  const contentType = pictureType(bytes);
  if (contentType === null)
    return saveAttachment(environment, draft, file, bytes);
  return saveScreenshot(environment, draft, contentType, bytes);
}
