import { accessibleName } from '@pkgs/a11y-shared-ts/accessible-name';
import { auditTree, formatFailure } from '@pkgs/a11y-shared-ts/audit';
import {
  controlsIn,
  describeControl,
  keyboardStops,
} from '@pkgs/a11y-shared-ts/controls';
import { nextInFocusOrder } from '@pkgs/a11y-shared-ts/focus';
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
import type { Session } from '@pkgs/harness-root-shared-ts/runtime-types';
import type { ExampleApp } from './example-app';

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
const MEGABYTE = 1024 * 1024;
const MOST_WAITING = 100;
const FIRST_FINGER_X = 100;
const FINGER_APART = 60;
const FINGER_Y = 300;
const SAID = '[role="status"], [role="alert"], [aria-live]';

export type ExampleFile = {
  readonly contentType: string;
  readonly megabytes?: number;
};

const NOT_A_PICTURE = new Uint8Array([
  0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70,
]);

function find(testid: string): HTMLElement | null {
  return document.querySelector<HTMLElement>(`[data-testid="${testid}"]`);
}

function all(testid: string): HTMLElement[] {
  return [
    ...document.querySelectorAll<HTMLElement>(`[data-testid="${testid}"]`),
  ];
}

function must(testid: string): HTMLElement {
  const node = find(testid);
  if (!node) throw new Error(`Nothing on screen named ${testid}`);
  return node;
}

function inner(testid: string, selector: string): HTMLElement {
  const node = must(testid);
  const control = node.matches(selector)
    ? node
    : node.querySelector<HTMLElement>(selector);
  if (!control) throw new Error(`${testid} holds no ${selector}`);
  return control;
}

function descriptionField(): HTMLTextAreaElement {
  return inner('bug-report-description', 'textarea') as HTMLTextAreaElement;
}

function keyboardOn(): HTMLElement | null {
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

export function createExamplePerson(session: Session, app: ExampleApp) {
  let keyboardAlone = false;
  let keyboardBeforeOpening: string | null = null;
  let keyboardVisits: string[] = [];
  const sent: string[] = [];

  function key(type: string, name: string): KeyboardEvent {
    return new KeyboardEvent(type, {
      key: name,
      code: name,
      bubbles: true,
      cancelable: true,
    });
  }
  async function pressTab(): Promise<void> {
    const from = keyboardOn() ?? document.body;
    if (from.dispatchEvent(key('keydown', 'Tab'))) {
      const next = nextInFocusOrder(document.body, keyboardOn());
      if (next instanceof HTMLElement) next.focus();
      else keyboardOn()?.blur();
    }
    (keyboardOn() ?? document.body).dispatchEvent(key('keyup', 'Tab'));
    await app.settle();
  }
  async function tabTo(control: HTMLElement): Promise<void> {
    const lap = document.querySelectorAll('*').length;
    for (let press = 0; press <= lap; press++) {
      if (keyboardOn() === control) return;
      await pressTab();
    }
    if (keyboardOn() !== control)
      throw new Error('The keyboard never reached it');
  }
  async function choose(control: HTMLElement): Promise<void> {
    if (keyboardAlone) {
      await tabTo(control);
      app.phone.duringPress(() => {
        if (control.dispatchEvent(key('keydown', 'Enter'))) control.click();
      });
      control.dispatchEvent(key('keyup', 'Enter'));
    } else app.phone.duringPress(() => control.click());
    await app.settle();
  }
  async function write(
    field: HTMLInputElement | HTMLTextAreaElement,
    text: string
  ): Promise<void> {
    const room = field.maxLength < 0 ? Infinity : field.maxLength;
    if (!keyboardAlone) {
      const fits = text.slice(0, Math.max(0, room - field.value.length));
      if (fits === '') return;
      field.value += fits;
      field.dispatchEvent(new InputEvent('input', { bubbles: true }));
      await app.settle();
      return;
    }
    await tabTo(field);
    for (const letter of text) {
      field.dispatchEvent(key('keydown', letter));
      if (field.value.length < room) {
        field.value += letter;
        field.dispatchEvent(
          new InputEvent('input', { data: letter, bubbles: true })
        );
      }
      field.dispatchEvent(key('keyup', letter));
      await app.settle();
    }
  }
  const press = (testid: string): Promise<void> =>
    choose(inner(testid, 'button, [role="switch"]'));
  async function chooseToReport(): Promise<void> {
    const offer = must('example-report-bug');
    if (keyboardAlone) await tabTo(offer);
    keyboardBeforeOpening = screen.keyboardPlace();
    await choose(offer);
  }
  async function open(): Promise<void> {
    if (screen.openBugReports() === 0) await chooseToReport();
  }
  async function describe(text: string): Promise<void> {
    await open();
    const field = descriptionField();
    if (field.value !== '') {
      field.value = '';
      field.dispatchEvent(new InputEvent('input', { bubbles: true }));
    }
    await write(field, text);
  }
  async function send(): Promise<void> {
    const description = screen.description();
    await sendAsShown();
    if (find('bug-report-done')) sent.push(description);
  }
  async function sendAsShown(): Promise<void> {
    if (keyboardAlone) await press('bug-report-send');
    else {
      must('bug-report-form').dispatchEvent(
        new Event('submit', { cancelable: true, bubbles: true })
      );
      await app.settle();
    }
  }
  async function sendSaying(text: string): Promise<void> {
    await describe(text);
    await send();
    await press('bug-report-done-close');
  }
  function exampleFile(file: ExampleFile): File {
    const picture = file.contentType.startsWith('image/');
    const start = picture ? app.phone.picture : NOT_A_PICTURE;
    const bytes = new Uint8Array(
      Math.max(start.length, (file.megabytes ?? 0) * MEGABYTE)
    );
    bytes.set(start);
    return new File([bytes], picture ? 'chosen' : 'chosen.bin', {
      type: file.contentType,
    });
  }
  function dragging(files: readonly File[]): Record<string, unknown> {
    return {
      types: ['Files'],
      items: files.map((file) => ({ kind: 'file', type: file.type })),
      files,
    };
  }
  function dragEvent(
    type: string,
    zone: HTMLElement,
    files: readonly File[]
  ): void {
    const event = new Event(type, { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'dataTransfer', {
      value: dragging(files),
    });
    zone.dispatchEvent(event);
  }
  async function addFiles(files: readonly ExampleFile[]): Promise<void> {
    const input = must('bug-report-files') as HTMLInputElement;
    Object.defineProperty(input, 'files', {
      configurable: true,
      value: files.map(exampleFile),
    });
    input.dispatchEvent(new Event('change', { bubbles: true }));
    await app.settle();
  }
  async function dropFiles(files: readonly ExampleFile[]): Promise<void> {
    const dropped = files.map(exampleFile);
    const zone = must('bug-report-drop-zone');
    dragEvent('dragenter', zone, dropped);
    dragEvent('drop', zone, dropped);
    await app.settle();
  }
  async function dragFilesOver(file: ExampleFile): Promise<void> {
    dragEvent('dragenter', must('bug-report-drop-zone'), [exampleFile(file)]);
    await app.settle();
  }
  async function dragFilesAway(file: ExampleFile): Promise<void> {
    dragEvent('dragleave', must('bug-report-drop-zone'), [exampleFile(file)]);
    await app.settle();
  }
  async function type(text: string): Promise<void> {
    const note = must('example-note') as HTMLInputElement;
    note.click();
    for (const key of text) {
      note.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
      note.value += key;
      note.dispatchEvent(new InputEvent('input', { data: key, bubbles: true }));
      note.dispatchEvent(new KeyboardEvent('keyup', { key, bubbles: true }));
    }
    note.dispatchEvent(new Event('change', { bubbles: true }));
    await app.settle();
  }
  async function setShake(on: boolean): Promise<void> {
    const toggle = inner('shake-setting-switch', '[role="switch"]');
    if ((toggle.getAttribute('aria-checked') === 'true') !== on)
      await choose(toggle);
    await app.settle();
  }
  function touch(type: string, on: Touch[], changed: Touch[]): void {
    app.surface().dispatchEvent(
      new TouchEvent(type, {
        touches: on,
        targetTouches: on,
        changedTouches: changed,
        bubbles: true,
        cancelable: true,
      })
    );
  }
  async function holdFingers(count: number, ms: number): Promise<void> {
    const target = app.surface();
    const fingers = Array.from(
      { length: count },
      (_, identifier) =>
        new Touch({
          identifier,
          target,
          clientX: FIRST_FINGER_X + identifier * FINGER_APART,
          clientY: FINGER_Y,
        })
    );
    for (const [index, finger] of fingers.entries())
      touch('touchstart', fingers.slice(0, index + 1), [finger]);
    await session.advanceTime(ms);
    for (const [index, finger] of fingers.entries())
      touch('touchend', fingers.slice(index + 1), [finger]);
    await app.settle();
  }
  async function reportBugAbout(name: string): Promise<void> {
    const thing = screen.named(name);
    const box = thing.getBoundingClientRect();
    const at = { clientX: box.x + 4, clientY: box.y + 4, bubbles: true };
    thing.dispatchEvent(
      new PointerEvent('pointerdown', {
        ...at,
        button: 2,
        pointerType: 'mouse',
      })
    );
    thing.dispatchEvent(
      new MouseEvent('contextmenu', { ...at, button: 2, cancelable: true })
    );
    await app.settle();
    await choose(must('context-menu-report-bug'));
  }
  return {
    press,
    reportBugAbout,
    holdFingers,
    chooseToReport,
    describe,
    send,
    sendSaying,
    kept: (): readonly string[] =>
      screen.waiting() === 0 ? [] : sent.slice(-screen.waiting()),
    useKeyboardAlone(): void {
      keyboardAlone = true;
    },
    keyboardBeforeOpening: (): string | null => keyboardBeforeOpening,
    keyboardVisits: (): readonly string[] => keyboardVisits,
    async moveKeyboardThroughBugReport(): Promise<void> {
      const stops = screen.keyboardStops();
      const visits: string[] = [];
      for (let press = 0; press <= stops.length; press++) {
        await pressTab();
        const place = screen.keyboardInBugReport()
          ? screen.keyboardPlace()
          : null;
        if (place === null || place === visits[0]) break;
        visits.push(place);
      }
      const first = Math.max(0, visits.indexOf(stops[0] ?? ''));
      keyboardVisits = [...visits.slice(first), ...visits.slice(0, first)];
    },
    async addToDescription(text: string): Promise<void> {
      await open();
      await write(descriptionField(), text);
    },
    async discardDraft(): Promise<void> {
      await open();
      await press('bug-report-discard');
      await press('bug-report-discard-confirm');
    },
    async comeBackAfter(ms: number): Promise<void> {
      if (screen.openBugReports() > 0) await press('bug-report-close');
      await session.advanceTime(ms);
      await app.settle();
      await chooseToReport();
    },
    addFiles,
    dropFiles,
    dragFilesOver,
    dragFilesAway,
    type,
    setShake,
    async answerPhoneAboutShaking(allowed: boolean): Promise<void> {
      app.phone.answerMotion(allowed);
      await app.settle();
      if (find('shake-setting-allow')) await press('shake-setting-allow');
    },
    async sendMany(count: number): Promise<void> {
      for (let sent = 1; sent <= count; sent++)
        await sendSaying(`Bug number ${sent}`);
    },
    async haveScreenshots(count: number): Promise<void> {
      if (screen.openBugReports() === 0) await chooseToReport();
      for (let step = 0; step < count && screen.screenshots() < count; step++)
        await addFiles([{ contentType: 'image/png' }]);
    },
    async haveAttachments(count: number): Promise<void> {
      if (screen.openBugReports() === 0) await chooseToReport();
      for (let step = 0; step < count && screen.attachments() < count; step++)
        await addFiles([{ contentType: 'video/mp4' }]);
    },
    async wait(ms: number): Promise<void> {
      await session.advanceTime(ms);
      await app.settle();
    },
  };
}

export type ExamplePerson = ReturnType<typeof createExamplePerson>;
