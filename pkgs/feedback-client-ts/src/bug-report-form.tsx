import { MAX_DESCRIPTION_LENGTH } from '@pkgs/feedback-shared-ts/bug-report';
import { asLocalized } from '@pkgs/i18n-shared-ts/localized-string';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { ConfirmationModal } from '@pkgs/ui-root-client-ts/confirmation-modal';
import { FileDropZone } from '@pkgs/ui-root-client-ts/file-drop-zone';
import { Form } from '@pkgs/ui-root-client-ts/form';
import { IconButton } from '@pkgs/ui-root-client-ts/icon-button';
import {
  FileIcon,
  PlusIcon,
  SendIcon,
  XIcon,
} from '@pkgs/ui-root-client-ts/icons';
import { Image } from '@pkgs/ui-root-client-ts/image';
import { Notice } from '@pkgs/ui-root-client-ts/notice';
import { StackHorizontal, StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { P } from '@pkgs/ui-root-client-ts/text';
import { Textarea } from '@pkgs/ui-root-client-ts/textarea';
import { ToastStack } from '@pkgs/ui-root-client-ts/toast-stack';
import { VisuallyHidden } from '@pkgs/ui-root-client-ts/visually-hidden';
import { createSignal, For, Show } from 'solid-js';
import type { BugReportState } from './controller';
import {
  attachmentsText,
  type BugReportNotice,
  DEBUG_INFO_NOTE,
  DESCRIPTION_FULL,
  DISCARD,
  DROP,
  fileSizeText,
  noticeText,
  refusalNotice,
  screenshotsText,
  waitingText,
} from './copy';
import type { ChosenFile } from './draft-files';

export type BugReportFormViewProps = {
  description: string;
  screenshots: BugReportState['screenshots'];
  attachments: BugReportState['attachments'];
  /** Files chosen or dropped and still being saved. */
  adding: number;
  /** Whether an oversized video is currently being compressed to fit. */
  compressing?: boolean;
  phase: BugReportState['phase'];
  notice: BugReportNotice | null;
  /** Bug reports kept on the device until they can be sent. */
  waiting: number;
  onDescribe: (description: string) => void;
  /** Every file chosen or dropped; pictures become screenshots, the rest attachments. */
  onAddFiles: (files: readonly ChosenFile[]) => void;
  onRemoveScreenshot: (id: string) => void;
  onRemoveAttachment: (id: string) => void;
  onSend: () => void;
  /** Gives the draft up for good; asked only once the person has confirmed. */
  onDiscard: () => void;
  onClose: () => void;
};

const NOTICE_ID = 'bug-report-notice';
const FULL_ID = 'bug-report-description-full';

function chosen(file: File): ChosenFile {
  return {
    name: file.name,
    contentType: file.type,
    size: file.size,
    read: async () => new Uint8Array(await file.arrayBuffer()),
    blob: () => Promise.resolve(file),
  };
}

function Attachments(props: BugReportFormViewProps) {
  return (
    <For each={props.attachments}>
      {(attachment) => (
        <StackHorizontal align="center" gap="xs" testId="bug-report-attachment">
          <FileIcon size="sm" tone="secondary" />
          <P variant="caption">
            {`${attachment.name} · ${fileSizeText(attachment.size)}`}
          </P>
          <IconButton
            label={`Remove ${attachment.name}`}
            tooltip="none"
            size="sm"
            disabled={props.phase === 'sending'}
            onClick={() => props.onRemoveAttachment(attachment.id)}
            dataSet={{ testid: 'bug-report-remove-attachment' }}
          >
            <XIcon size="sm" />
          </IconButton>
        </StackHorizontal>
      )}
    </For>
  );
}

function Screenshots(props: BugReportFormViewProps & { open: () => void }) {
  const busy = () => props.phase === 'sending';
  return (
    <StackHorizontal
      wrap
      align="center"
      gap="sm"
      testId="bug-report-screenshots"
    >
      <For each={props.screenshots}>
        {(screenshot, index) => (
          <StackHorizontal
            align="start"
            gap="none"
            testId="bug-report-screenshot"
          >
            <Image
              src={screenshot.url ?? ''}
              alt={`Screenshot ${index() + 1}`}
              ratio="square"
              fit="cover"
              shape="control"
              size="sm"
            />
            <IconButton
              label={`Remove screenshot ${index() + 1}`}
              tooltip="none"
              size="sm"
              disabled={busy()}
              onClick={() => props.onRemoveScreenshot(screenshot.id)}
              dataSet={{ testid: 'bug-report-remove-screenshot' }}
            >
              <XIcon size="sm" />
            </IconButton>
          </StackHorizontal>
        )}
      </For>
      <Button
        title={DROP.add}
        icon={PlusIcon}
        variant="outline"
        size="sm"
        disabled={busy()}
        loading={props.adding > 0}
        onClick={props.open}
        dataSet={{ testid: 'bug-report-add-files' }}
      />
    </StackHorizontal>
  );
}

function Files(props: BugReportFormViewProps & { open: () => void }) {
  return (
    <StackVertical gap="xs">
      <Screenshots {...props} />
      <Attachments {...props} />
      <P variant="caption" tone="secondary" testId="bug-report-drop-hint">
        {DROP.hint}
      </P>
      <Show when={props.compressing}>
        <P
          variant="caption"
          tone="secondary"
          role="status"
          testId="bug-report-compressing"
        >
          Compressing video…
        </P>
      </Show>
      <Show
        when={
          props.screenshots.length === 0 &&
          props.adding > 0 &&
          !props.compressing
        }
      >
        <P
          variant="caption"
          tone="secondary"
          role="status"
          testId="bug-report-capturing"
        >
          Taking screenshot…
        </P>
      </Show>
      <Show when={props.screenshots.length === 0 && props.adding === 0}>
        <P variant="caption" tone="secondary">
          No screenshot will be sent.
        </P>
      </Show>
    </StackVertical>
  );
}

function Discard(props: BugReportFormViewProps) {
  const [asking, setAsking] = createSignal(false);
  return (
    <>
      <Button
        title={DISCARD.action}
        intent="danger"
        variant="ghost"
        fullWidth
        disabled={props.phase === 'sending'}
        onClick={() => setAsking(true)}
        dataSet={{ testid: 'bug-report-discard' }}
      />
      <ConfirmationModal
        visible={asking()}
        title={DISCARD.title}
        message={DISCARD.message}
        confirmLabel={DISCARD.action}
        cancelLabel={DISCARD.keep}
        variant="destructive"
        confirmDataSet={{ testid: 'bug-report-discard-confirm' }}
        cancelDataSet={{ testid: 'bug-report-discard-keep' }}
        onConfirm={() => {
          setAsking(false);
          props.onDiscard();
        }}
        onCancel={() => setAsking(false)}
      />
    </>
  );
}

function Description(props: BugReportFormViewProps) {
  const full = () => props.description.length >= MAX_DESCRIPTION_LENGTH;
  const describedBy = () =>
    [full() ? FULL_ID : null, props.notice === 'describe' ? NOTICE_ID : null]
      .filter((id) => id !== null)
      .join(' ') || undefined;
  return (
    <>
      <Textarea
        rows={5}
        autoGrow
        maxLength={MAX_DESCRIPTION_LENGTH}
        aria-label={asLocalized('What happened?')}
        aria-describedby={describedBy()}
        placeholder={asLocalized(
          'What happened, and what did you expect instead?'
        )}
        value={props.description}
        onValueChange={(description) => props.onDescribe(description)}
        disabled={props.phase === 'sending'}
        invalid={props.notice === 'describe'}
        testId="bug-report-description"
      />
      <Show when={full()}>
        <P
          variant="caption"
          tone="secondary"
          role="status"
          id={FULL_ID}
          testId="bug-report-description-full"
        >
          {DESCRIPTION_FULL}
        </P>
      </Show>
    </>
  );
}

function Notices(props: BugReportFormViewProps) {
  return (
    <>
      <Show when={props.notice === 'describe'}>
        <Notice
          tone="error"
          id={NOTICE_ID}
          dataSet={{ testid: 'bug-report-notice' }}
        >
          {noticeText('describe')}
        </Notice>
      </Show>
      <ToastStack placement="dialog">
        <Show when={refusalNotice(props.notice)}>
          {(notice) => (
            <Notice tone="error" dataSet={{ testid: 'bug-report-notice' }}>
              {noticeText(notice())}
            </Notice>
          )}
        </Show>
      </ToastStack>
      <Show when={props.waiting > 0}>
        <Notice tone="info" dataSet={{ testid: 'bug-report-waiting' }}>
          {waitingText(props.waiting)}
        </Notice>
      </Show>
      <Notice dataSet={{ testid: 'bug-report-debug-info' }}>
        {DEBUG_INFO_NOTE}
      </Notice>
    </>
  );
}

function Draft(props: BugReportFormViewProps & { open: () => void }) {
  return (
    <Form
      gap="md"
      aria-label="Report a bug"
      testId="bug-report-form"
      onSubmit={() => props.onSend()}
    >
      <Description {...props} />
      <Files {...props} />
      <Notices {...props} />
      <Button
        title="Send bug report"
        loadingLabel="Sending…"
        icon={SendIcon}
        type="submit"
        fullWidth
        loading={props.phase === 'sending'}
        dataSet={{ testid: 'bug-report-send' }}
      />
      <Discard {...props} />
    </Form>
  );
}

/**
 * The whole bug report: say what happened, see which screenshots and
 * attachments go with it, and send. Files are added by choosing them or by
 * dropping them anywhere on the draft. Nothing else is asked of a person who
 * just hit a bug. Once it is sent (or kept to send later) the surface closes
 * and a toast says so; there is no "done" page.
 */
export function BugReportFormView(props: BugReportFormViewProps) {
  const said = () =>
    `${screenshotsText(props.screenshots.length)} ${attachmentsText(props.attachments.length)}`;
  return (
    <>
      <VisuallyHidden role="status" aria-atomic testId="bug-report-said">
        {said()}
      </VisuallyHidden>
      <FileDropZone
        label={DROP.label}
        dragLabel={DROP.over}
        rejectLabel={DROP.refused}
        disabled={props.phase === 'sending'}
        onSelect={(files) => props.onAddFiles(files.map(chosen))}
        testId="bug-report-files"
        dataSet={{ testid: 'bug-report-drop-zone' }}
      >
        {(open) => <Draft {...props} open={open} />}
      </FileDropZone>
    </>
  );
}
