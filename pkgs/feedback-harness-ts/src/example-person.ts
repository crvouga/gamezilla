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

function inputNamed(testid: string): HTMLInputElement {
  const node = must(testid);
  if (node instanceof HTMLInputElement) return node;
  throw new Error(`${testid} is not a text input`);
}

function descriptionField(): HTMLTextAreaElement {
  const field = inner('bug-report-description', 'textarea');
  if (field instanceof HTMLTextAreaElement) return field;
  throw new Error('The bug report description is not a text area');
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

type Me = {
  readonly app: ExampleApp;
  readonly session: Session;
  readonly sent: string[];
  keyboardAlone: boolean;
  keyboardBeforeOpening: string | null;
  keyboardVisits: string[];
};

function key(type: string, name: string): KeyboardEvent {
  return new KeyboardEvent(type, {
    key: name,
    code: name,
    bubbles: true,
    cancelable: true,
  });
}

async function pressTab(me: Me): Promise<void> {
  const from = keyboardOn() ?? document.body;
  if (from.dispatchEvent(key('keydown', 'Tab'))) {
    const next = nextInFocusOrder(document.body, keyboardOn());
    if (next instanceof HTMLElement) next.focus();
    else keyboardOn()?.blur();
  }
  (keyboardOn() ?? document.body).dispatchEvent(key('keyup', 'Tab'));
  await me.app.settle();
}

async function tabTo(me: Me, control: HTMLElement): Promise<void> {
  const lap = document.querySelectorAll('*').length;
  for (let attempt = 0; attempt <= lap; attempt++) {
    if (keyboardOn() === control) return;
    await pressTab(me);
  }
  if (keyboardOn() !== control)
    throw new Error('The keyboard never reached it');
}

async function choose(me: Me, control: HTMLElement): Promise<void> {
  if (me.keyboardAlone) {
    await tabTo(me, control);
    me.app.phone.duringPress(() => {
      if (control.dispatchEvent(key('keydown', 'Enter'))) control.click();
    });
    control.dispatchEvent(key('keyup', 'Enter'));
  } else me.app.phone.duringPress(() => control.click());
  await me.app.settle();
}

async function press(me: Me, testid: string): Promise<void> {
  await choose(me, inner(testid, 'button, [role="switch"]'));
}

async function write(
  me: Me,
  field: HTMLInputElement | HTMLTextAreaElement,
  text: string
): Promise<void> {
  const room = field.maxLength < 0 ? Infinity : field.maxLength;
  if (!me.keyboardAlone) {
    const fits = text.slice(0, Math.max(0, room - field.value.length));
    if (fits === '') return;
    field.value += fits;
    field.dispatchEvent(new InputEvent('input', { bubbles: true }));
    await me.app.settle();
    return;
  }
  await tabTo(me, field);
  for (const letter of text) {
    field.dispatchEvent(key('keydown', letter));
    if (field.value.length < room) {
      field.value += letter;
      field.dispatchEvent(
        new InputEvent('input', { data: letter, bubbles: true })
      );
    }
    field.dispatchEvent(key('keyup', letter));
    await me.app.settle();
  }
}

async function chooseToReport(me: Me): Promise<void> {
  const offer = must('example-report-bug');
  if (me.keyboardAlone) await tabTo(me, offer);
  me.keyboardBeforeOpening = screen.keyboardPlace();
  await choose(me, offer);
}

async function open(me: Me): Promise<void> {
  if (screen.openBugReports() === 0) await chooseToReport(me);
}

async function describe(me: Me, text: string): Promise<void> {
  await open(me);
  const field = descriptionField();
  if (field.value !== '') {
    field.value = '';
    field.dispatchEvent(new InputEvent('input', { bubbles: true }));
  }
  await write(me, field, text);
}

async function sendAsShown(me: Me): Promise<void> {
  if (me.keyboardAlone) await press(me, 'bug-report-send');
  else {
    must('bug-report-form').dispatchEvent(
      new Event('submit', { cancelable: true, bubbles: true })
    );
    await me.app.settle();
  }
}

async function send(me: Me): Promise<void> {
  const description = screen.description();
  await sendAsShown(me);
  if (find('bug-report-done')) me.sent.push(description);
}

async function sendSaying(me: Me, text: string): Promise<void> {
  await describe(me, text);
  await send(me);
  await press(me, 'bug-report-done-close');
}

function exampleFile(me: Me, file: ExampleFile): File {
  const picture = file.contentType.startsWith('image/');
  const start = picture ? me.app.phone.picture : NOT_A_PICTURE;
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

async function addFiles(me: Me, files: readonly ExampleFile[]): Promise<void> {
  const input = inputNamed('bug-report-files');
  Object.defineProperty(input, 'files', {
    configurable: true,
    value: files.map((file) => exampleFile(me, file)),
  });
  input.dispatchEvent(new Event('change', { bubbles: true }));
  await me.app.settle();
}

async function dropFiles(me: Me, files: readonly ExampleFile[]): Promise<void> {
  const dropped = files.map((file) => exampleFile(me, file));
  const zone = must('bug-report-drop-zone');
  dragEvent('dragenter', zone, dropped);
  dragEvent('drop', zone, dropped);
  await me.app.settle();
}

async function dragFilesOver(me: Me, file: ExampleFile): Promise<void> {
  dragEvent('dragenter', must('bug-report-drop-zone'), [exampleFile(me, file)]);
  await me.app.settle();
}

async function dragFilesAway(me: Me, file: ExampleFile): Promise<void> {
  dragEvent('dragleave', must('bug-report-drop-zone'), [exampleFile(me, file)]);
  await me.app.settle();
}

async function typeText(me: Me, text: string): Promise<void> {
  const note = inputNamed('example-note');
  note.click();
  for (const letter of text) {
    note.dispatchEvent(
      new KeyboardEvent('keydown', { key: letter, bubbles: true })
    );
    note.value += letter;
    note.dispatchEvent(
      new InputEvent('input', { data: letter, bubbles: true })
    );
    note.dispatchEvent(
      new KeyboardEvent('keyup', { key: letter, bubbles: true })
    );
  }
  note.dispatchEvent(new Event('change', { bubbles: true }));
  await me.app.settle();
}

async function setShake(me: Me, on: boolean): Promise<void> {
  const toggle = inner('shake-setting-switch', '[role="switch"]');
  if ((toggle.getAttribute('aria-checked') === 'true') !== on)
    await choose(me, toggle);
  await me.app.settle();
}

function touch(me: Me, type: string, on: Touch[], changed: Touch[]): void {
  me.app.surface().dispatchEvent(
    new TouchEvent(type, {
      touches: on,
      targetTouches: on,
      changedTouches: changed,
      bubbles: true,
      cancelable: true,
    })
  );
}

async function holdFingers(me: Me, count: number, ms: number): Promise<void> {
  const target = me.app.surface();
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
    touch(me, 'touchstart', fingers.slice(0, index + 1), [finger]);
  await me.session.advanceTime(ms);
  for (const [index, finger] of fingers.entries())
    touch(me, 'touchend', fingers.slice(index + 1), [finger]);
  await me.app.settle();
}

async function reportBugAbout(me: Me, name: string): Promise<void> {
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
  await me.app.settle();
  await choose(me, must('context-menu-report-bug'));
}

async function moveKeyboardThroughBugReport(me: Me): Promise<void> {
  const stops = screen.keyboardStops();
  const visits: string[] = [];
  for (let attempt = 0; attempt <= stops.length; attempt++) {
    await pressTab(me);
    const place = screen.keyboardInBugReport() ? screen.keyboardPlace() : null;
    if (place === null || place === visits[0]) break;
    visits.push(place);
  }
  const first = Math.max(0, visits.indexOf(stops[0] ?? ''));
  me.keyboardVisits = [...visits.slice(first), ...visits.slice(0, first)];
}

async function addToDescription(me: Me, text: string): Promise<void> {
  await open(me);
  await write(me, descriptionField(), text);
}

async function discardDraft(me: Me): Promise<void> {
  await open(me);
  await press(me, 'bug-report-discard');
  await press(me, 'bug-report-discard-confirm');
}

async function comeBackAfter(me: Me, ms: number): Promise<void> {
  if (screen.openBugReports() > 0) await press(me, 'bug-report-close');
  await me.session.advanceTime(ms);
  await me.app.settle();
  await chooseToReport(me);
}

async function answerPhoneAboutShaking(
  me: Me,
  allowed: boolean
): Promise<void> {
  me.app.phone.answerMotion(allowed);
  await me.app.settle();
  if (find('shake-setting-allow')) await press(me, 'shake-setting-allow');
}

async function sendMany(me: Me, count: number): Promise<void> {
  for (let sent = 1; sent <= count; sent++)
    await sendSaying(me, `Bug number ${sent}`);
}

async function haveScreenshots(me: Me, count: number): Promise<void> {
  if (screen.openBugReports() === 0) await chooseToReport(me);
  for (let step = 0; step < count && screen.screenshots() < count; step++)
    await addFiles(me, [{ contentType: 'image/png' }]);
}

async function haveAttachments(me: Me, count: number): Promise<void> {
  if (screen.openBugReports() === 0) await chooseToReport(me);
  for (let step = 0; step < count && screen.attachments() < count; step++)
    await addFiles(me, [{ contentType: 'video/mp4' }]);
}

async function wait(me: Me, ms: number): Promise<void> {
  await me.session.advanceTime(ms);
  await me.app.settle();
}

function keyboardApi(me: Me) {
  return {
    press: (testid: string) => press(me, testid),
    useKeyboardAlone(): void {
      me.keyboardAlone = true;
    },
    keyboardBeforeOpening: (): string | null => me.keyboardBeforeOpening,
    keyboardVisits: (): readonly string[] => me.keyboardVisits,
    moveKeyboardThroughBugReport: () => moveKeyboardThroughBugReport(me),
  };
}

function reportingApi(me: Me) {
  return {
    chooseToReport: () => chooseToReport(me),
    reportBugAbout: (name: string) => reportBugAbout(me, name),
    describe: (text: string) => describe(me, text),
    addToDescription: (text: string) => addToDescription(me, text),
    discardDraft: () => discardDraft(me),
    comeBackAfter: (ms: number) => comeBackAfter(me, ms),
    send: () => send(me),
    sendSaying: (text: string) => sendSaying(me, text),
    sendMany: (count: number) => sendMany(me, count),
    kept: (): readonly string[] =>
      screen.waiting() === 0 ? [] : me.sent.slice(-screen.waiting()),
    type: (text: string) => typeText(me, text),
    setShake: (on: boolean) => setShake(me, on),
    answerPhoneAboutShaking: (allowed: boolean) =>
      answerPhoneAboutShaking(me, allowed),
  };
}

function filesApi(me: Me) {
  return {
    addFiles: (files: readonly ExampleFile[]) => addFiles(me, files),
    dropFiles: (files: readonly ExampleFile[]) => dropFiles(me, files),
    dragFilesOver: (file: ExampleFile) => dragFilesOver(me, file),
    dragFilesAway: (file: ExampleFile) => dragFilesAway(me, file),
    haveScreenshots: (count: number) => haveScreenshots(me, count),
    haveAttachments: (count: number) => haveAttachments(me, count),
  };
}

function touchAndTimeApi(me: Me) {
  return {
    holdFingers: (count: number, ms: number) => holdFingers(me, count, ms),
    wait: (ms: number) => wait(me, ms),
  };
}

export function createExamplePerson(session: Session, app: ExampleApp) {
  const me: Me = {
    app,
    session,
    sent: [],
    keyboardAlone: false,
    keyboardBeforeOpening: null,
    keyboardVisits: [],
  };
  return {
    ...keyboardApi(me),
    ...reportingApi(me),
    ...filesApi(me),
    ...touchAndTimeApi(me),
  };
}

export type ExamplePerson = ReturnType<typeof createExamplePerson>;
