import type {
  AttachmentFile,
  BugReportFiles,
  BugReportSubject,
  BugReportSubmission,
  DebugEvent,
  ScreenshotFile,
} from '@pkgs/feedback-shared-ts/types';
import {
  readBytes,
  readObjectBytes,
  readUtf8,
  writeUtf8,
} from '@pkgs/object-store-root-shared-ts/helpers';
import type { ObjectStore } from '@pkgs/object-store-root-shared-ts/interface';
import {
  type Check,
  hasFields,
  isBoolean,
  isBugReportSubject,
  isBugReportSubmission,
  isDebugEvent,
  isDebugEventList,
  isKeptAttachmentList,
  isNumber,
  isText,
  listOf,
  optional,
} from './stored-guards';

export type DraftScreenshot = {
  readonly id: string;
  readonly contentType: string;
  readonly auto: boolean;
};

export type DraftAttachment = {
  readonly id: string;
  readonly name: string;
  readonly contentType: string;
  readonly size: number;
};

export type Draft = {
  readonly reportId: string;
  description: string;
  screenshots: DraftScreenshot[];
  attachments: DraftAttachment[];
  screenshotRemoved?: boolean;
  events: readonly DebugEvent[];
  subject?: BugReportSubject;
};

type StoredDraft = Omit<Draft, 'attachments'> & {
  attachments?: DraftAttachment[];
};

export type KeptBugReport = {
  readonly submission: BugReportSubmission;
  readonly files: BugReportFiles;
};

type KeptAttachmentDescription = Pick<AttachmentFile, 'name' | 'contentType'>;

export type ShakePreference = 'on' | 'off';

export type ShakePreferenceStore = {
  read(): ShakePreference | null;
  write(value: ShakePreference): void;
};

const JSON_TYPE = 'application/json';
const TURN_DIGITS = 12;

const isDraftScreenshot: Check = (value) =>
  hasFields(value, { id: isText, contentType: isText, auto: isBoolean });

const isDraftAttachment: Check = (value) =>
  hasFields(value, {
    id: isText,
    name: isText,
    contentType: isText,
    size: isNumber,
  });

function isStoredDraft(value: unknown): value is StoredDraft {
  return hasFields(value, {
    reportId: isText,
    description: isText,
    screenshots: listOf(isDraftScreenshot),
    attachments: optional(listOf(isDraftAttachment)),
    screenshotRemoved: optional(isBoolean),
    events: listOf(isDebugEvent),
    subject: optional(isBugReportSubject),
  });
}

function isShakePreference(value: unknown): value is ShakePreference {
  return value === 'on' || value === 'off';
}

export class BugReportStorage {
  constructor(
    private readonly store: ObjectStore,
    private readonly createId: () => string,
    private readonly durableShake?: ShakePreferenceStore
  ) {}

  private async readJson<T>(
    key: string,
    isValue: (value: unknown) => value is T
  ): Promise<T | null> {
    try {
      const text = await readUtf8(this.store, key);
      if (text === null) return null;
      const value: unknown = JSON.parse(text);
      return isValue(value) ? value : null;
    } catch {
      return null;
    }
  }

  private writeJson(key: string, value: unknown): Promise<void> {
    return writeUtf8(this.store, key, JSON.stringify(value), JSON_TYPE);
  }

  async reporterId(): Promise<string> {
    const known = await this.readJson('reporter-id.json', isText);
    if (known !== null) return known;
    const id = this.createId();
    await this.writeJson('reporter-id.json', id).catch(() => undefined);
    return id;
  }

  async loadDraft(): Promise<Draft> {
    const draft = await this.readJson('draft.json', isStoredDraft);
    return draft && typeof draft.reportId === 'string'
      ? { ...draft, attachments: draft.attachments ?? [] }
      : {
          reportId: this.createId(),
          description: '',
          screenshots: [],
          attachments: [],
          events: [],
        };
  }

  saveDraft(draft: Draft): Promise<void> {
    return this.writeJson('draft.json', draft).catch(() => undefined);
  }

  async clearDraft(draft: Draft): Promise<Draft> {
    await this.store
      .deleteMany([
        'draft.json',
        ...draft.screenshots.map((screenshot) => `pictures/${screenshot.id}`),
        ...draft.attachments.map((attachment) => `files/${attachment.id}`),
      ])
      .catch(() => undefined);
    return this.loadDraft();
  }

  putPicture(id: string, file: ScreenshotFile): Promise<void> {
    return this.store.put(`pictures/${id}`, file.bytes, file.contentType);
  }

  deletePicture(id: string): Promise<void> {
    return this.store.delete(`pictures/${id}`).catch(() => undefined);
  }

  pictureUrl(id: string): Promise<string | null> {
    return this.store.getUri(`pictures/${id}`).catch(() => null);
  }

  async readPicture(
    screenshot: DraftScreenshot
  ): Promise<ScreenshotFile | null> {
    const bytes = await readObjectBytes(
      this.store,
      `pictures/${screenshot.id}`
    ).catch(() => null);
    return bytes ? { contentType: screenshot.contentType, bytes } : null;
  }

  putAttachment(id: string, bytes: Uint8Array): Promise<void> {
    return this.store.put(`files/${id}`, bytes, 'application/octet-stream');
  }

  deleteAttachment(id: string): Promise<void> {
    return this.store.delete(`files/${id}`).catch(() => undefined);
  }

  async readAttachment(
    attachment: DraftAttachment
  ): Promise<AttachmentFile | null> {
    const bytes = await readObjectBytes(
      this.store,
      `files/${attachment.id}`
    ).catch(() => null);
    return bytes
      ? { name: attachment.name, contentType: attachment.contentType, bytes }
      : null;
  }

  async keep(kept: KeptBugReport): Promise<string> {
    const last = (await this.waitingIds()).at(-1);
    const turn = last === undefined ? 1 : Number.parseInt(last, 10) + 1;
    const folder = `waiting/${String(turn).padStart(TURN_DIGITS, '0')}-${kept.submission.id}`;
    for (const [index, picture] of kept.files.pictures.entries())
      await this.store.put(
        `${folder}/pictures/${index}`,
        picture.bytes,
        picture.contentType
      );
    for (const [index, file] of kept.files.attachments.entries())
      await this.store.put(
        `${folder}/attachments/${index}`,
        file.bytes,
        'application/octet-stream'
      );
    await this.writeJson(
      `${folder}/attachments.json`,
      kept.files.attachments.map(
        ({ name, contentType }): KeptAttachmentDescription => ({
          name,
          contentType,
        })
      )
    );
    await this.writeJson(`${folder}/report.json`, kept.submission);
    return folder.slice('waiting/'.length);
  }

  async waitingIds(): Promise<readonly string[]> {
    const keys = await this.store.listKeys('waiting/').catch(() => []);
    return keys
      .filter((key) => key.endsWith('/report.json'))
      .map((key) => key.split('/')[1] ?? '')
      .sort();
  }

  async readWaiting(id: string): Promise<KeptBugReport | null> {
    const folder = `waiting/${id}`;
    const submission = await this.readJson(
      `${folder}/report.json`,
      isBugReportSubmission
    );
    if (!submission) return null;
    const pictures: ScreenshotFile[] = [];
    for (const key of await this.store.listKeys(`${folder}/pictures/`)) {
      const object = await this.store.get(key);
      if (object)
        pictures.push({
          contentType: object.contentType,
          bytes: await readBytes(object.body),
        });
    }
    return {
      submission,
      files: { pictures, attachments: await this.readKeptAttachments(folder) },
    };
  }

  private async readKeptAttachments(
    folder: string
  ): Promise<readonly AttachmentFile[]> {
    const described =
      (await this.readJson(
        `${folder}/attachments.json`,
        isKeptAttachmentList
      )) ?? [];
    const attachments: AttachmentFile[] = [];
    for (const [index, description] of described.entries()) {
      const bytes = await readObjectBytes(
        this.store,
        `${folder}/attachments/${index}`
      ).catch(() => null);
      if (bytes) attachments.push({ ...description, bytes });
    }
    return attachments;
  }

  async dropWaiting(id: string): Promise<void> {
    const keys = await this.store.listKeys(`waiting/${id}/`);
    await this.store.deleteMany(keys);
  }

  private readDurableShake(): ShakePreference | null {
    try {
      const value = this.durableShake?.read() ?? null;
      return isShakePreference(value) ? value : null;
    } catch {
      return null;
    }
  }

  private writeDurableShake(value: ShakePreference): void {
    try {
      this.durableShake?.write(value);
    } catch {
      // Storage unavailable (e.g. private browsing); fall back to object store.
    }
  }

  async shakePreference(): Promise<ShakePreference | null> {
    const durable = this.readDurableShake();
    if (durable !== null) return durable;
    const stored = await this.readJson('shake.json', isShakePreference);
    if (stored !== null) this.writeDurableShake(stored);
    return stored;
  }

  setShakePreference(value: ShakePreference): Promise<void> {
    this.writeDurableShake(value);
    return this.writeJson('shake.json', value).catch(() => undefined);
  }

  async loadTrail(): Promise<readonly DebugEvent[]> {
    return (await this.readJson('trail.json', isDebugEventList)) ?? [];
  }

  saveTrail(events: readonly DebugEvent[]): Promise<void> {
    return this.writeJson('trail.json', events).catch(() => undefined);
  }
}
