import {
  attachmentName,
  attachmentType,
  MAX_ATTACHMENT_BYTES,
  MAX_ATTACHMENTS,
  MAX_SCREENSHOT_BYTES,
  MAX_SCREENSHOTS,
  pictureType,
  SCREENSHOT_TYPE,
} from '@pkgs/feedback-shared-ts/bug-report';
import type { BugReportNotice } from './copy';
import type { BugReportStorage, Draft } from './storage';

export type ChosenFile = {
  readonly name: string;
  readonly contentType: string;
  readonly size: number;
  read(): Promise<Uint8Array>;
};

type AddEnvironment = {
  readonly storage: BugReportStorage;
  readonly createId: () => string;
  readonly capturing: boolean;
};

type AddOutcome =
  | { readonly refused: BugReportNotice }
  | { readonly added: 'screenshot' | 'attachment' };

async function addAttachment(
  environment: AddEnvironment,
  draft: Draft,
  file: ChosenFile,
  bytes: Uint8Array
): Promise<AddOutcome> {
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

export async function addToDraft(
  environment: AddEnvironment,
  draft: Draft,
  file: ChosenFile
): Promise<AddOutcome> {
  const pictureSized = SCREENSHOT_TYPE.test(file.contentType);
  const limit = pictureSized ? MAX_SCREENSHOT_BYTES : MAX_ATTACHMENT_BYTES;
  if (file.size > limit)
    return { refused: pictureSized ? 'too-large' : 'attachment-too-large' };
  const bytes = await file.read();
  const contentType = pictureType(bytes);
  if (contentType === null)
    return addAttachment(environment, draft, file, bytes);
  const taken = draft.screenshots.length + (environment.capturing ? 1 : 0);
  if (taken >= MAX_SCREENSHOTS) return { refused: 'too-many' };
  const id = environment.createId();
  await environment.storage.putPicture(id, { contentType, bytes });
  draft.screenshots.push({ id, contentType, auto: false });
  await environment.storage.saveDraft(draft);
  return { added: 'screenshot' };
}
