import {
  MAX_ATTACHMENT_MB,
  MAX_ATTACHMENTS,
  MAX_DESCRIPTION_LENGTH,
  MAX_SCREENSHOTS,
} from '@pkgs/feedback-shared-ts/bug-report';

export type BugReportNotice =
  | 'describe'
  | 'sent'
  | 'offline'
  | 'later'
  | 'limit'
  | 'failed'
  | 'too-many'
  | 'too-many-attachments'
  | 'too-large'
  | 'attachment-too-large';

const NOTICE: Record<BugReportNotice, string> = {
  describe: 'Write your feedback before sending.',
  sent: 'Thank you. The team has your feedback.',
  offline:
    'You are offline. Your feedback will be sent when you are back online.',
  later: 'Your feedback is kept and will be sent later.',
  limit:
    'You have reached today’s feedback limit. Your feedback is kept and will be sent tomorrow.',
  failed:
    'Your feedback could not be sent. Try again, or remove a screenshot or attachment first.',
  'too-many': `Feedback carries at most ${MAX_SCREENSHOTS} screenshots. Remove one to add another.`,
  'too-many-attachments': `Feedback carries at most ${MAX_ATTACHMENTS} attachments. Remove one to add another.`,
  'too-large':
    'That picture is too large. Pictures can be up to 5 MB. Choose a smaller one.',
  'attachment-too-large': `That file is too large. A file can be up to ${MAX_ATTACHMENT_MB} MB. Choose a smaller one.`,
};

export function noticeText(notice: BugReportNotice): string {
  return NOTICE[notice];
}

export type BugReportDoneNotice = Extract<
  BugReportNotice,
  'sent' | 'offline' | 'later' | 'limit'
>;

export function doneNotice(
  notice: BugReportNotice | null
): BugReportDoneNotice | null {
  return notice === 'sent' ||
    notice === 'offline' ||
    notice === 'later' ||
    notice === 'limit'
    ? notice
    : null;
}

export function refusalNotice(
  notice: BugReportNotice | null
): BugReportNotice | null {
  return notice === null || notice === 'describe' || doneNotice(notice) !== null
    ? null
    : notice;
}

export function waitingText(count: number): string {
  return count === 1
    ? '1 piece of feedback is waiting to be sent.'
    : `${count} pieces of feedback are waiting to be sent.`;
}

export const DESCRIPTION_FULL = `Your description is full at ${MAX_DESCRIPTION_LENGTH.toLocaleString('en-US')} characters.`;

export function screenshotsText(count: number): string {
  return count === 1
    ? 'Your feedback has 1 screenshot.'
    : `Your feedback has ${count} screenshots.`;
}

export function attachmentsText(count: number): string {
  return count === 1
    ? 'Your feedback has 1 attachment.'
    : `Your feedback has ${count} attachments.`;
}

export const FORM = {
  title: 'Send feedback',
  send: 'Send feedback',
  sending: 'Sending…',
  label: 'Your feedback',
  placeholder:
    'A bug, an idea, anything at all. What happened, or what would make it better?',
} as const;

export const DROP = {
  label: 'Add files',
  hint: 'Drop pictures, videos or any other file here, or choose them.',
  over: 'Drop to add to your feedback',
  refused: 'These files cannot be added to your feedback',
  add: 'Add files',
} as const;

export function fileSizeText(bytes: number): string {
  const megabytes = bytes / (1024 * 1024);
  if (megabytes >= 1) return `${megabytes.toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export const DISCARD = {
  action: 'Discard draft',
  title: 'Discard this draft?',
  message:
    'Its description, screenshots and attachments are removed from this device for good. The team never gets them.',
  keep: 'Keep draft',
} as const;

export const DEBUG_INFO_NOTE =
  'Your feedback includes debug info: where you went and what you chose in the last 5 minutes, any trouble the app ran into, your device and the app version. It never includes what you typed.';

export const CONTEXT_MENU = {
  label: 'Actions',
  reportBug: 'Send feedback about this',
  copy: 'Copy',
  cut: 'Cut',
  paste: 'Paste',
  selectAll: 'Select all',
  undo: 'Undo',
  redo: 'Redo',
  openLink: 'Open link',
  openLinkInNewTab: 'Open link in new tab',
  copyLink: 'Copy link address',
  openImageInNewTab: 'Open image in new tab',
  copyImage: 'Copy image',
  saveImage: 'Save image',
  back: 'Back',
  forward: 'Forward',
  reload: 'Reload',
  copyPageLink: 'Copy page link',
  print: 'Print…',
  pasteRefused:
    'This browser does not let the app paste. Press Ctrl+V (⌘V on a Mac) instead.',
  copyFailed:
    'This browser did not let the app copy. Select it and press Ctrl+C (⌘C on a Mac) instead.',
} as const;

const SEARCH_QUOTE_LENGTH = 24;

export function searchText(selected: string): string {
  const words = selected.replace(/\s+/g, ' ').trim();
  const quote =
    words.length > SEARCH_QUOTE_LENGTH
      ? `${words.slice(0, SEARCH_QUOTE_LENGTH - 1).trimEnd()}…`
      : words;
  return `Search the web for “${quote}”`;
}
