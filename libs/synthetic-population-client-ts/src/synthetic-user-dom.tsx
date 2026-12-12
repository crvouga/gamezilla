import type { Inspection } from '@libs/synthetic-population-shared-ts/inspection';
import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { CodeBlock } from '@pkgs/ui-root-client-ts/code-block';
import { MenuRow } from '@pkgs/ui-root-client-ts/menu-row';
import { MenuSection } from '@pkgs/ui-root-client-ts/menu-section';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { useMutationButton } from '@pkgs/ui-root-client-ts/use-mutation-button';
import type { JSX } from '@solidjs/web';
import { For, Show } from 'solid-js';
import { useMomentLabel } from './synthetic-user-labels';

function InspectionDetails(props: { view: Inspection }): JSX.Element {
  const moment = useMomentLabel();
  return (
    <>
      <For each={props.view.controls}>
        {(item) => (
          <MenuRow title={item.name || item.testId} caption={item.role} />
        )}
      </For>
      <For each={props.view.actions}>
        {(action) => (
          <MenuRow
            title={action.action}
            caption={moment(action.atMs)}
            value={action.outcome}
          />
        )}
      </For>
      <StackVertical padding="lg">
        <CodeBlock wrap testId="synthetic-population-dom">
          {props.view.html}
        </CodeBlock>
      </StackVertical>
    </>
  );
}

/**
 * The in-process UI inspector: a request for a live DOM capture and, once
 * one is current, its route, controls, recent actions and sanitized markup.
 */
export function SyntheticUserDom(props: {
  snapshot: Inspection | null;
  inspect: () => Promise<void>;
}): JSX.Element {
  const { t } = useLingui();
  const inspect = useMutationButton({
    labels: {
      idle: t`Capture live DOM`,
      success: t`Capture requested`,
      error: t`Couldn't request a capture`,
    },
    operation: () => props.inspect(),
  });
  return (
    <MenuSection
      title={<Trans>In-process UI inspector</Trans>}
      description={
        <Trans>
          This is a sanitized DOM snapshot of the selected application instance.
          It is not a screenshot.
        </Trans>
      }
    >
      <MenuRow
        title={<Trans>Live DOM</Trans>}
        caption={
          props.snapshot === null
            ? t`Not captured for this session yet`
            : props.snapshot.route
        }
        trailing={
          <Button
            {...inspect.buttonProps}
            intent="neutral"
            variant="outline"
            size="sm"
            dataSet={{ testid: 'synthetic-population-inspect' }}
          />
        }
      />
      <Show when={props.snapshot} keyed>
        {(view) => <InspectionDetails view={view} />}
      </Show>
    </MenuSection>
  );
}
