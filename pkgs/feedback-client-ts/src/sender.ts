import type { Timers } from '@pkgs/clock-shared-ts/types';
import { feedbackCredentials } from '@pkgs/feedback-shared-ts/context';
import type {
  BugReportFiles,
  BugReportSubmission,
} from '@pkgs/feedback-shared-ts/types';
import type { HttpClient } from '@pkgs/http-client-shared-ts/types';

export type SendOutcome = 'sent' | 'limit' | 'later' | 'failed';

export type SendBugReport = (
  submission: BugReportSubmission,
  files: BugReportFiles
) => Promise<SendOutcome>;

export const SEND_DEADLINE_MS = 120_000;

function toBlobPart(bytes: Uint8Array): BlobPart {
  return bytes.buffer instanceof ArrayBuffer &&
    bytes.byteOffset === 0 &&
    bytes.byteLength === bytes.buffer.byteLength
    ? bytes.buffer
    : bytes.slice();
}

function outcomeOf(status: number): SendOutcome {
  if (status >= 200 && status < 300) return 'sent';
  if (status === 429) return 'limit';
  return [400, 409, 413, 415].includes(status) ? 'failed' : 'later';
}

export function createBugReportSender(options: {
  readonly http: HttpClient;
  readonly endpoint: string;
  readonly timers: Timers;
  readonly deadlineMs?: number;
}): SendBugReport {
  return (submission, files) =>
    new Promise((resolve) => {
      const controller = new AbortController();
      let settled = false;
      const finish = (outcome: SendOutcome): void => {
        if (settled) return;
        settled = true;
        options.timers.clearTimeout(handle);
        resolve(outcome);
      };
      const handle = options.timers.setTimeout(() => {
        finish('later');
        controller.abort();
      }, options.deadlineMs ?? SEND_DEADLINE_MS);
      const form = new FormData();
      form.set('report', JSON.stringify(submission));
      for (const picture of files.pictures)
        form.append(
          'screenshot',
          new Blob([toBlobPart(picture.bytes)], {
            type: picture.contentType,
          }),
          'screenshot'
        );
      for (const attachment of files.attachments)
        form.append(
          'attachment',
          new Blob([toBlobPart(attachment.bytes)], {
            type: attachment.contentType,
          }),
          attachment.name
        );
      Promise.resolve()
        .then(() =>
          options.http.fetch(options.endpoint, {
            method: 'POST',
            body: form,
            headers: feedbackCredentials(),
            credentials: 'omit',
            signal: controller.signal,
          })
        )
        .then(
          (response) => finish(outcomeOf(response.status)),
          () => finish('later')
        );
    });
}

export function bugReportEndpoint(
  base: string,
  path = '/api/bug-reports'
): string {
  try {
    return new URL(path, base).href;
  } catch {
    return path;
  }
}
