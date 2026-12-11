import { expect, test } from 'bun:test';
import {
  attachmentsText,
  type BugReportNotice,
  CONTEXT_MENU,
  DEBUG_INFO_NOTE,
  DROP,
  FORM,
  noticeText,
  screenshotsText,
  waitingText,
} from '@pkgs/feedback-client-ts/copy';

const NOTICES: readonly BugReportNotice[] = [
  'describe',
  'sent',
  'offline',
  'later',
  'limit',
  'failed',
  'too-many',
  'too-many-attachments',
  'too-large',
  'attachment-too-large',
];

// regression: feedback-offered-only-as-bug-report
test('the app offers feedback, never only a bug report', () => {
  expect(FORM.title).toBe('Send feedback');
  expect(FORM.send).toBe('Send feedback');
  expect(CONTEXT_MENU.reportBug).toBe('Send feedback about this');
  const said = [
    ...Object.values(FORM),
    ...Object.values(DROP),
    DEBUG_INFO_NOTE,
    CONTEXT_MENU.reportBug,
    ...NOTICES.map(noticeText),
    ...[1, 2].flatMap((count) => [
      waitingText(count),
      screenshotsText(count),
      attachmentsText(count),
    ]),
  ];
  for (const text of said)
    expect(text.toLowerCase()).not.toContain('bug report');
});
