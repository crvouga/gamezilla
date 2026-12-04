import { accessibleName } from '@pkgs/a11y-shared-ts/accessible-name';
import { auditTree, formatFailure } from '@pkgs/a11y-shared-ts/audit';
import {
  controlsIn,
  describeControl,
  keyboardStops,
} from '@pkgs/a11y-shared-ts/controls';
import { isHiddenFromAt } from '@pkgs/a11y-shared-ts/visibility';
import {
  attachmentsText,
  type BugReportNotice,
  DEBUG_INFO_NOTE,
  DESCRIPTION_FULL,
  noticeText,
  SHAKE_REFUSED,
  screenshotsText,
  waitingText,
} from '@pkgs/feedback-client-ts/copy';
import {
  MAX_ATTACHMENTS,
  MAX_SCREENSHOTS,
} from '@pkgs/feedback-shared-ts/bug-report';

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
const MOST_WAITING = 100;
const SAID = '[role="status"], [role="alert"], [aria-live]';
export function find(testid: string): HTMLElement | null {
  return document.querySelector<HTMLElement>(`[data-testid="${testid}"]`);
}

function all(testid: string): HTMLElement[] {
  return [
    ...document.querySelectorAll<HTMLElement>(`[data-testid="${testid}"]`),
  ];
}

export function must(testid: string): HTMLElement {
  const node = find(testid);
  if (!node) throw new Error(`Nothing on screen named ${testid}`);
  return node;
}

export function inner(testid: string, selector: string): HTMLElement {
  const node = must(testid);
  const control = node.matches(selector)
    ? node
    : node.querySelector<HTMLElement>(selector);
  if (!control) throw new Error(`${testid} holds no ${selector}`);
  return control;
}

export function inputNamed(testid: string): HTMLInputElement {
  const node = must(testid);
  if (node instanceof HTMLInputElement) return node;
  throw new Error(`${testid} is not a text input`);
}

export function descriptionField(): HTMLTextAreaElement {
  const field = inner('bug-report-description', 'textarea');
  if (field instanceof HTMLTextAreaElement) return field;
  throw new Error('The bug report description is not a text area');
}

export function keyboardOn(): HTMLElement | null {
  const active = document.activeElement;
  return active instanceof HTMLElement && active !== document.body
    ? active
    : null;
}

function said(): string[] {
  return [...document.querySelectorAll(SAID)]
    .filter((region) => !isHiddenFromAt(region))
    .map((region) => region.textContent.trim());
}

export const screen = {
  named(name: string): HTMLElement {
    const things = [
      ...document.querySelectorAll<HTMLElement>('main button, main input'),
    ].filter((thing) => accessibleName(thing) === name);
    const [thing, ...others] = things;
    if (!thing || others.length > 0)
      throw new Error(`${things.length} things in the app are called ${name}`);
    return thing;
  },
  openBugReports: (): number =>
    all('bug-report-form').length + all('bug-report-done').length,
  description: (): string => descriptionField().value,
  screenshots: (): number => all('bug-report-screenshot').length,
  attachments: (): number => all('bug-report-attachment').length,
  showsWhereToDrop: (): boolean =>
    find('bug-report-drop-zone')?.hasAttribute('data-dragging') === true,
  notice(): BugReportNotice | null {
    const text = find('bug-report-notice')?.textContent.trim();
    return NOTICES.find((notice) => noticeText(notice) === text) ?? null;
  },
  toldAboutDebugInfo: (): boolean =>
    find('bug-report-debug-info')?.textContent.trim() === DEBUG_INFO_NOTE,
  shakeToReport: (): boolean =>
    inner('shake-setting-switch', '[role="switch"]').getAttribute(
      'aria-checked'
    ) === 'true',
  toldToReportWithoutShaking: (): boolean =>
    find('shake-setting-refused')?.textContent.trim() === SHAKE_REFUSED,
  waiting(): number {
    const text = find('bug-report-waiting')?.textContent.trim();
    if (text === undefined) return 0;
    for (let count = 1; count <= MOST_WAITING; count++)
      if (text === waitingText(count)) return count;
    throw new Error(`The device says of its kept bug reports: ${text}`);
  },
  toldDescriptionIsFull: (): boolean =>
    find('bug-report-description-full')?.textContent.trim() ===
    DESCRIPTION_FULL,
  keyboardInBugReport: (): boolean =>
    find('bug-report')?.closest('[role="dialog"]')?.contains(keyboardOn()) ===
    true,
  keyboardOnDescription: (): boolean => keyboardOn() === descriptionField(),
  keyboardPlace(): string | null {
    const control = keyboardOn();
    return control ? describeControl(control) : null;
  },
  keyboardStops: (): string[] =>
    keyboardStops(must('bug-report')).map(describeControl),
  heardControls() {
    const report = must('bug-report');
    return {
      controls: controlsIn(report).map(describeControl),
      problems: auditTree(report).map(formatFailure),
    };
  },
  heardNotice(): BugReportNotice | null {
    const heard = said();
    return NOTICES.find((notice) => heard.includes(noticeText(notice))) ?? null;
  },
  heardScreenshots(): number | null {
    const heard = said();
    for (let count = 0; count <= MAX_SCREENSHOTS; count++)
      if (heard.some((text) => text.includes(screenshotsText(count))))
        return count;
    return null;
  },
  heardAttachments(): number | null {
    const heard = said();
    for (let count = 0; count <= MAX_ATTACHMENTS; count++)
      if (heard.some((text) => text.includes(attachmentsText(count))))
        return count;
    return null;
  },
};
