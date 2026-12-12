import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { FilePicker } from '@pkgs/ui-root-client-ts/file-picker';
import { FileIcon } from '@pkgs/ui-root-client-ts/icons';
import { LoadingState } from '@pkgs/ui-root-client-ts/loading-state';
import { MenuRow } from '@pkgs/ui-root-client-ts/menu-row';
import { MenuSection } from '@pkgs/ui-root-client-ts/menu-section';
import { Notice } from '@pkgs/ui-root-client-ts/notice';
import { ProgressBar } from '@pkgs/ui-root-client-ts/progress-bar';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { P } from '@pkgs/ui-root-client-ts/text';
import { ToastStack } from '@pkgs/ui-root-client-ts/toast-stack';
import { useMutationButton } from '@pkgs/ui-root-client-ts/use-mutation-button';
import { dynamic, type JSX } from '@solidjs/web';
import { Show } from 'solid-js';
import type {
  CatalogueLoadCopy,
  CatalogueSourceUpload,
} from './catalogue-load-client';
import type { CatalogueLoadLink } from './catalogue-load-places';
import { useCatalogueFormat } from './catalogue-load-result-view';
import type { CatalogueSourceView } from './catalogue-load-view';

export type CatalogueLoadSourceViewProps = {
  readonly copy: CatalogueLoadCopy;
  readonly link: CatalogueLoadLink;
  readonly source: CatalogueSourceView;
  readonly onSelectFile: (file: File | null) => void;
  readonly onSave: () => Promise<void>;
  readonly onRecheck: () => void;
  readonly onAskStop: () => void;
  /** Returns to the loader's hub, where loading starts. */
  readonly onDone: () => void;
};

function SourceUpload(props: {
  upload: CatalogueSourceUpload;
  sourceName: string;
  onAskStop: () => void;
}): JSX.Element {
  const { t } = useLingui();
  const format = useCatalogueFormat();
  const percent = () => Math.floor(props.upload.progress * 100);
  return (
    <>
      <StackVertical role="status" testId="puzzle-source-saving">
        <ProgressBar
          label={t`Uploading ${props.sourceName}`}
          progress={props.upload.progress}
          dataSet={{ testid: 'puzzle-source-progress' }}
          description={
            <Trans>
              {format.count(percent())}% of the {props.sourceName} is uploaded
              so far. Keep this screen open until the upload finishes.
            </Trans>
          }
        />
      </StackVertical>
      <Show when={props.upload.stoppable}>
        <Button
          title={t`Stop uploading`}
          intent="danger"
          variant="outline"
          size="lg"
          fullWidth
          onClick={() => props.onAskStop()}
          dataSet={{ testid: 'puzzle-load-stop' }}
        />
      </Show>
    </>
  );
}

function useSourceSave(props: CatalogueLoadSourceViewProps) {
  const { t } = useLingui();
  return useMutationButton({
    operation: () => props.onSave(),
    get disabled() {
      return props.source.status !== 'chosen' || props.link === 'offline';
    },
    labels: {
      get idle() {
        return t`Upload ${props.copy.sourceName}`;
      },
      get loading() {
        return t`Uploading ${props.copy.sourceName}…`;
      },
      get error() {
        return t`Couldn't upload the ${props.copy.sourceName}`;
      },
    },
  });
}

function SourceMissingNotice(props: {
  source: CatalogueSourceView;
  sourceName: string;
}): JSX.Element {
  return (
    <Notice dataSet={{ testid: 'puzzle-source-missing' }}>
      <Show
        when={props.source.chosen === null}
        fallback={
          <Trans>
            No {props.sourceName} is saved yet. Upload the chosen file to save
            it, then start loading its puzzles.
          </Trans>
        }
      >
        <Trans>
          No {props.sourceName} is saved yet. Choose one and upload it, then
          start loading its puzzles.
        </Trans>
      </Show>
    </Notice>
  );
}

function SourceChoice(props: CatalogueLoadSourceViewProps): JSX.Element {
  const { t } = useLingui();
  const FileLabel = dynamic(() => props.copy.fileLabel);
  const FileHint = dynamic(() => props.copy.fileHint);
  const save = useSourceSave(props);
  return (
    <>
      <SourceMissingNotice
        source={props.source}
        sourceName={props.copy.sourceName}
      />
      <FilePicker
        label={<FileLabel />}
        accept={props.copy.fileAccept}
        chooseLabel={t`Choose file`}
        emptyLabel={t`No file chosen`}
        fileName={props.source.chosen}
        hint={props.source.chosen === null ? <FileHint /> : undefined}
        onSelect={(file) => props.onSelectFile(file)}
        dataSet={{ testid: 'puzzle-load-file' }}
        fileDataSet={{ testid: 'puzzle-source-chosen' }}
      />
      <Button
        {...save.buttonProps}
        size="lg"
        fullWidth
        dataSet={{ testid: 'puzzle-source-save' }}
      />
    </>
  );
}

function choosingFile(source: CatalogueSourceView): boolean {
  return source.status === 'missing' || source.status === 'chosen';
}

function SourceFiles(props: {
  source: CatalogueSourceView;
  sourceName: string;
}): JSX.Element {
  return (
    <Show
      when={
        props.source.filename !== null ||
        (!choosingFile(props.source) && props.source.chosen !== null)
      }
    >
      <MenuSection>
        <Show when={props.source.filename} keyed>
          {(filename) => (
            <MenuRow
              leading={<FileIcon size="md" />}
              iconTone="info"
              title={<Trans>Saved {props.sourceName}</Trans>}
              caption={filename}
              dataSet={{ testid: 'puzzle-source-saved' }}
            />
          )}
        </Show>
        <Show
          when={
            props.source.filename === null &&
            !choosingFile(props.source) &&
            props.source.chosen
          }
          keyed
        >
          {(chosen) => (
            <MenuRow
              leading={<FileIcon size="md" />}
              iconTone="info"
              title={<Trans>Chosen {props.sourceName}</Trans>}
              caption={chosen}
              dataSet={{ testid: 'puzzle-source-chosen' }}
            />
          )}
        </Show>
      </MenuSection>
    </Show>
  );
}

function SourceCheck(props: CatalogueLoadSourceViewProps): JSX.Element {
  return (
    <>
      <Show
        when={props.source.status === 'unknown' && props.link === 'offline'}
      >
        <P
          variant="caption"
          tone="secondary"
          dataSet={{ testid: 'puzzle-source-check-offline' }}
        >
          <Trans>
            Checking for the saved {props.copy.sourceName} waits for the
            connection.
          </Trans>
        </P>
      </Show>
      <Show when={props.source.status === 'checking'}>
        <LoadingState
          dataSet={{ testid: 'puzzle-source-checking' }}
          variant="compact"
          caption={
            <Trans>Checking for the saved {props.copy.sourceName}…</Trans>
          }
        />
      </Show>
      <Show when={props.source.checkError} keyed>
        {(error) => (
          <Notice tone="error" dataSet={{ testid: 'puzzle-source-error' }}>
            {error}
          </Notice>
        )}
      </Show>
    </>
  );
}

function SourceReady(props: CatalogueLoadSourceViewProps): JSX.Element {
  const { t } = useLingui();
  return (
    <>
      <Notice dataSet={{ testid: 'puzzle-source-ready' }}>
        <Show
          when={props.link === 'offline'}
          fallback={
            <Trans>
              The {props.copy.sourceName} is saved. Choose Done to start loading
              its puzzles.
            </Trans>
          }
        >
          <Trans>
            The {props.copy.sourceName} is saved. Loading its puzzles can start
            once you are back online.
          </Trans>
        </Show>
      </Notice>
      <Button
        title={t`Done`}
        intent={props.link === 'offline' ? 'neutral' : 'primary'}
        variant={props.link === 'offline' ? 'outline' : 'solid'}
        size="lg"
        fullWidth
        onClick={() => props.onDone()}
        dataSet={{ testid: 'puzzle-source-done' }}
      />
    </>
  );
}

function SourceRecheck(props: CatalogueLoadSourceViewProps): JSX.Element {
  const { t } = useLingui();
  return (
    <Button
      dataSet={{ testid: 'puzzle-source-recheck' }}
      title={t`Check for a saved file again`}
      intent="neutral"
      variant="outline"
      size="lg"
      fullWidth
      disabled={props.link === 'offline'}
      onClick={() => props.onRecheck()}
    />
  );
}

/**
 * The shared source file's own place: what the last check found, the saved
 * or chosen file, choosing and uploading one when none is saved, checking
 * again, and the upload under way with its stop.
 */
export function CatalogueLoadSourceView(
  props: CatalogueLoadSourceViewProps
): JSX.Element {
  const status = () => props.source.status;
  const choosing = () => choosingFile(props.source);
  const recheckOffered = () =>
    status() === 'check-failed' || status() === 'saved' || choosing();
  return (
    <StackVertical gap="lg" testId="puzzle-source-place">
      <SourceFiles source={props.source} sourceName={props.copy.sourceName} />
      <SourceCheck {...props} />
      <Show when={status() !== 'checking'}>
        <Show when={status() === 'saved'}>
          <SourceReady {...props} />
        </Show>
        <ToastStack>
          <Show when={props.source.saveError} keyed>
            {(error) => (
              <Notice
                tone="error"
                dataSet={{ testid: 'puzzle-source-save-error' }}
              >
                {error}
              </Notice>
            )}
          </Show>
        </ToastStack>
        <Show when={choosing()}>
          <SourceChoice {...props} />
        </Show>
        <Show when={props.source.upload}>
          {(upload) => (
            <SourceUpload
              upload={upload()}
              sourceName={props.copy.sourceName}
              onAskStop={props.onAskStop}
            />
          )}
        </Show>
        <Show when={recheckOffered()}>
          <SourceRecheck {...props} />
        </Show>
      </Show>
    </StackVertical>
  );
}
