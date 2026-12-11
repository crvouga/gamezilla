import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { DatabaseIcon, FileIcon } from '@pkgs/ui-root-client-ts/icons';
import { LoadingState } from '@pkgs/ui-root-client-ts/loading-state';
import { MenuRow } from '@pkgs/ui-root-client-ts/menu-row';
import { MenuSection } from '@pkgs/ui-root-client-ts/menu-section';
import { Spinner } from '@pkgs/ui-root-client-ts/spinner';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { P } from '@pkgs/ui-root-client-ts/text';
import { useMutationButton } from '@pkgs/ui-root-client-ts/use-mutation-button';
import type { JSX } from '@solidjs/web';
import { createMemo, Match, Show, Switch } from 'solid-js';
import type {
  CatalogueLoadCopy,
  CatalogueLoadJob,
} from './catalogue-load-client';
import {
  type CatalogueLoadCommand,
  type CatalogueLoadLink,
  type CatalogueLoadStage,
  type CatalogueStartBlock,
  catalogueLoadCommand,
} from './catalogue-load-places';
import {
  CatalogueLoadResultView,
  useCatalogueFormat,
} from './catalogue-load-result-view';
import type { CatalogueSourceView } from './catalogue-load-view';

export type CatalogueLoadHubViewProps = {
  readonly copy: CatalogueLoadCopy;
  readonly stage: CatalogueLoadStage;
  readonly link: CatalogueLoadLink;
  /** The puzzles available to solvers; `null` until a load reported it. */
  readonly pool: number | null;
  /** The latest load; `null` when none has run or is known. */
  readonly job: CatalogueLoadJob | null;
  readonly source: CatalogueSourceView;
  readonly onOpenSource: () => void;
  /** Checks again whether the file is saved. */
  readonly onRecheck: () => void;
  readonly onStart: () => Promise<void>;
  readonly onAskStop: () => void;
};

function SourceValue(props: { source: CatalogueSourceView }): JSX.Element {
  return (
    <Switch fallback={<Trans>Not checked</Trans>}>
      <Match when={props.source.status === 'checking'}>
        <Trans>Checking…</Trans>
      </Match>
      <Match when={props.source.status === 'check-failed'}>
        <Trans>Could not check</Trans>
      </Match>
      <Match when={props.source.status === 'saved'}>
        {props.source.filename}
      </Match>
      <Match when={props.source.status === 'missing'}>
        <Trans>None saved</Trans>
      </Match>
      <Match when={props.source.status === 'chosen'}>
        <Trans>Not saved yet</Trans>
      </Match>
      <Match when={props.source.status === 'uploading'}>
        <Trans>Saving…</Trans>
      </Match>
    </Switch>
  );
}

function StartBlock(props: {
  blocked: CatalogueStartBlock;
  sourceName: string;
  checkFailed: boolean;
}): JSX.Element {
  return (
    <Switch>
      <Match when={props.blocked === 'connecting'}>
        <P
          variant="caption"
          tone="secondary"
          dataSet={{ testid: 'puzzle-load-blocked', reason: props.blocked }}
        >
          <Trans>Connecting to puzzle status…</Trans>
        </P>
      </Match>
      <Match when={props.blocked === 'offline'}>
        <P
          variant="caption"
          tone="secondary"
          dataSet={{ testid: 'puzzle-load-blocked', reason: props.blocked }}
        >
          <Trans>Loading can start once you are back online.</Trans>
        </P>
      </Match>
      <Match when={props.blocked === 'checking'}>
        <P
          variant="caption"
          tone="secondary"
          dataSet={{ testid: 'puzzle-load-blocked', reason: props.blocked }}
        >
          <Trans>Checking for the saved {props.sourceName} first.</Trans>
        </P>
      </Match>
      <Match when={props.blocked === 'no-source'}>
        <P
          variant="caption"
          tone="secondary"
          dataSet={{ testid: 'puzzle-load-blocked', reason: props.blocked }}
        >
          <Show
            when={props.checkFailed}
            fallback={
              <Trans>Save a {props.sourceName} before loading puzzles.</Trans>
            }
          >
            <Trans>Could not check for a saved {props.sourceName}.</Trans>
          </Show>
        </P>
      </Match>
    </Switch>
  );
}

type HubCommandProps = {
  command: CatalogueLoadCommand;
  sourceName: string;
  checkFailed: boolean;
  lastFailed: boolean;
  loadedBefore: boolean;
  onOpenSource: () => void;
  onRecheck: () => void;
  onStart: () => Promise<void>;
  onAskStop: () => void;
};

type StartLoad = ReturnType<typeof useStartLoad>;

function useStartLoad(props: HubCommandProps) {
  const { t } = useLingui();
  return useMutationButton({
    operation: () => props.onStart(),
    get disabled() {
      return props.command.kind !== 'start' || props.command.blocked !== null;
    },
    labels: {
      get idle() {
        return props.loadedBefore ? t`Load again` : t`Start loading`;
      },
      get loading() {
        return t`Starting load…`;
      },
      get error() {
        return t`Couldn't start loading`;
      },
    },
  });
}

function StartNotices(props: {
  blocked: CatalogueStartBlock | null;
  sourceName: string;
  checkFailed: boolean;
}): JSX.Element {
  return (
    <Show when={props.blocked} keyed>
      {(reason) => (
        <StartBlock
          blocked={reason}
          sourceName={props.sourceName}
          checkFailed={props.checkFailed}
        />
      )}
    </Show>
  );
}

function SourceButtons(props: {
  blocked: CatalogueStartBlock | null;
  sourceName: string;
  checkFailed: boolean;
  onOpenSource: () => void;
  onRecheck: () => void;
}): JSX.Element {
  const { t } = useLingui();
  return (
    <>
      <Show when={props.blocked === 'no-source' && !props.checkFailed}>
        <Button
          title={t`Choose ${props.sourceName}`}
          intent="primary"
          variant="solid"
          size="lg"
          fullWidth
          onClick={() => props.onOpenSource()}
          dataSet={{ testid: 'puzzle-load-choose' }}
        />
      </Show>
      <Show when={props.checkFailed}>
        <Button
          title={t`Check again`}
          intent="primary"
          variant="solid"
          size="lg"
          fullWidth
          onClick={() => props.onRecheck()}
          dataSet={{ testid: 'puzzle-load-recheck' }}
        />
      </Show>
    </>
  );
}

function StartOrStopButton(props: {
  start: StartLoad;
  command: CatalogueLoadCommand;
  loadedBefore: boolean;
  lastFailed: boolean;
  onAskStop: () => void;
}): JSX.Element {
  const { t } = useLingui();
  return (
    <Show
      when={props.command.kind === 'stop'}
      fallback={
        <Button
          {...props.start.buttonProps}
          size="lg"
          fullWidth
          variant={
            props.loadedBefore && !props.lastFailed ? 'outline' : 'solid'
          }
          dataSet={{ testid: 'puzzle-load-start' }}
        />
      }
    >
      <Button
        title={t`Stop loading`}
        disabled={props.command.blocked !== null}
        intent="danger"
        variant="outline"
        size="lg"
        fullWidth
        onClick={() => props.onAskStop()}
        dataSet={{ testid: 'puzzle-load-stop' }}
      />
    </Show>
  );
}

function ReplaceSourceButton(props: {
  command: CatalogueLoadCommand;
  lastFailed: boolean;
  onOpenSource: () => void;
}): JSX.Element {
  const { t } = useLingui();
  return (
    <Show when={props.command.kind === 'start' && props.lastFailed}>
      <Button
        title={t`Replace the file`}
        intent="neutral"
        variant="outline"
        size="lg"
        fullWidth
        onClick={() => props.onOpenSource()}
        dataSet={{ testid: 'puzzle-load-replace' }}
      />
    </Show>
  );
}

function HubCommand(props: HubCommandProps): JSX.Element {
  const start = useStartLoad(props);
  const blocked = (): CatalogueStartBlock | null =>
    props.command.kind === 'start' ? props.command.blocked : null;
  return (
    <>
      <StackVertical gap="sm">
        <StartOrStopButton
          start={start}
          command={props.command}
          loadedBefore={props.loadedBefore}
          lastFailed={props.lastFailed}
          onAskStop={props.onAskStop}
        />
        <ReplaceSourceButton
          command={props.command}
          lastFailed={props.lastFailed}
          onOpenSource={props.onOpenSource}
        />
        <SourceButtons
          blocked={blocked()}
          sourceName={props.sourceName}
          checkFailed={props.checkFailed}
          onOpenSource={props.onOpenSource}
          onRecheck={props.onRecheck}
        />
      </StackVertical>
      <StackVertical minHeight="control">
        <StartNotices
          blocked={blocked()}
          sourceName={props.sourceName}
          checkFailed={props.checkFailed}
        />
      </StackVertical>
    </>
  );
}

function HubRows(
  props: Pick<
    CatalogueLoadHubViewProps,
    'copy' | 'pool' | 'source' | 'onOpenSource'
  >
): JSX.Element {
  const format = useCatalogueFormat();
  return (
    <MenuSection>
      <MenuRow
        leading={<DatabaseIcon size="md" />}
        iconTone="brand"
        title={<Trans>Available puzzles</Trans>}
        value={props.pool === null ? '—' : format.count(props.pool)}
        dataSet={{ testid: 'puzzle-load-pool' }}
      />
      <MenuRow
        leading={<FileIcon size="md" />}
        iconTone="info"
        title={props.copy.sourceName}
        caption={<SourceValue source={props.source} />}
        trailing={
          props.source.status === 'checking' ? (
            <Spinner size="sm" decorative />
          ) : undefined
        }
        onClick={() => props.onOpenSource()}
        dataSet={{
          testid: 'puzzle-load-source',
          status: props.source.status,
        }}
      />
    </MenuSection>
  );
}

function hubCommand(props: CatalogueLoadHubViewProps): CatalogueLoadCommand {
  return catalogueLoadCommand({
    stage: props.stage,
    link: props.link,
    source: props.source.status,
    saved: props.source.filename !== null,
  });
}

function HubCommandSlot(props: CatalogueLoadHubViewProps): JSX.Element {
  const command = createMemo(() => hubCommand(props));
  return (
    <HubCommand
      command={command()}
      sourceName={props.copy.sourceName}
      checkFailed={props.source.status === 'check-failed'}
      lastFailed={props.job?.status === 'failed'}
      loadedBefore={props.job !== null && props.job.status !== 'adding'}
      onOpenSource={props.onOpenSource}
      onRecheck={props.onRecheck}
      onStart={props.onStart}
      onAskStop={props.onAskStop}
    />
  );
}

function HubConnecting(): JSX.Element {
  return (
    <LoadingState
      variant="compact"
      caption={<Trans>Connecting to puzzle status…</Trans>}
    />
  );
}

/**
 * The loader's hub. With a latest load: how it stands and how far it is,
 * then the one command (start, or stop the load running), the pool and
 * the shared file (a row that opens its own place), then the load's
 * figures. Before any load: the pool and the file, then the command.
 */
export function CatalogueLoadHubView(
  props: CatalogueLoadHubViewProps
): JSX.Element {
  const opened = createMemo(
    (before: boolean | undefined) =>
      before === true || hubCommand(props).blocked !== 'connecting'
  );
  return (
    <StackVertical gap="lg" testId="puzzle-load-hub">
      <Show when={opened()} fallback={<HubConnecting />}>
        <Show
          when={props.job}
          fallback={
            <>
              <HubRows {...props} />
              <HubCommandSlot {...props} />
            </>
          }
        >
          {(job) => (
            <CatalogueLoadResultView job={job()}>
              <HubCommandSlot {...props} />
              <HubRows {...props} />
            </CatalogueLoadResultView>
          )}
        </Show>
      </Show>
    </StackVertical>
  );
}
