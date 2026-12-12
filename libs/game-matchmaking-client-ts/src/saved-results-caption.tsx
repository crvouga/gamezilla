import { dateTimeFormat } from '@pkgs/intl-format-client-ts/intl-format';
import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import type { SavedResultsNotice } from '@pkgs/sync-engine-client-ts/query-region';
import { Text } from '@pkgs/ui-root-client-ts/text';
import type { JSX } from '@solidjs/web';
import { createMemo, Match, Show, Switch } from 'solid-js';

function SavedResultsLine(props: {
  readonly notice: SavedResultsNotice;
}): JSX.Element {
  const { i18n } = useLingui();
  const date = createMemo(() =>
    dateTimeFormat(i18n().locale, {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(props.notice.validatedAt))
  );
  return (
    <Text variant="caption" tone="secondary" testId="profile-saved-results">
      <Switch>
        <Match when={props.notice.kind === 'offline'}>
          <Trans>Offline. Showing results saved {date()}.</Trans>
        </Match>
        <Match when={props.notice.kind === 'failed'}>
          <Trans>Couldn’t refresh. Showing results saved {date()}.</Trans>
        </Match>
      </Switch>
    </Text>
  );
}

export function SavedResultsCaption(props: {
  readonly notice: SavedResultsNotice | null;
}): JSX.Element {
  return (
    <Show when={props.notice}>
      {(notice) => <SavedResultsLine notice={notice()} />}
    </Show>
  );
}
