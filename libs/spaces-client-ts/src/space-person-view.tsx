import { DeviceAvatar } from '@libs/profile-client-ts/device-avatar';
import { parseAvatarConfig } from '@libs/profile-shared-ts/avatar-config';
import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import type { AvatarSizeName } from '@pkgs/ui-root-client-ts/avatar';
import { Badge } from '@pkgs/ui-root-client-ts/badge';
import { NameText } from '@pkgs/ui-root-client-ts/name-text';
import { StackHorizontal, StackVertical } from '@pkgs/ui-root-client-ts/stack';
import type { TextRole } from '@pkgs/ui-root-client-ts/text';
import { P, Text } from '@pkgs/ui-root-client-ts/text';
import type { TextLines, TextWrap } from '@pkgs/ui-root-client-ts/text-classes';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';

export type SpacePerson = {
  readonly id: string;
  readonly name: string;
  readonly avatarConfig: string | null;
  readonly bot: boolean;
};

/** A person's avatar; nothing when the person is not known yet. */
export function SpacePersonAvatar(props: {
  readonly person: SpacePerson | null;
  readonly size: AvatarSizeName;
  readonly vividBackdrop?: boolean | undefined;
}): JSX.Element {
  return (
    <Show when={props.person} keyed>
      {(person) => (
        <DeviceAvatar
          avatarConfig={parseAvatarConfig(person.avatarConfig)}
          seedFallback={person.id}
          name={person.name}
          size={props.size}
          vividBackdrop={props.vividBackdrop ?? false}
        />
      )}
    </Show>
  );
}

function BotLabel(props: { readonly person: SpacePerson }): JSX.Element {
  return (
    <Show when={props.person.bot}>
      <StackHorizontal align="center">
        <Badge
          label={<Trans>Bot</Trans>}
          intent="neutral"
          size="sm"
          dataSet={{ testid: `account-automation-${props.person.id}` }}
        />
      </StackHorizontal>
    </Show>
  );
}

/**
 * A person's shown name with their "Bot" label. Clamped names are a block,
 * otherwise the name runs inline.
 */
export function SpacePersonName(props: {
  readonly person: SpacePerson | null;
  readonly variant?: TextRole | undefined;
  readonly lines?: TextLines | undefined;
  /**
   * `break`: breaks anywhere. Without it a long name wraps after `_`, `.`
   * or `-` first, so it breaks mid-word only when one run cannot fit.
   */
  readonly wrap?: TextWrap | undefined;
  readonly testId?: string | undefined;
}): JSX.Element {
  const { t } = useLingui();
  const shown = (name: string): string =>
    name.trim() === '' ? t`Guest` : name;
  return (
    <Show when={props.person} keyed>
      {(person) => (
        <Show
          when={props.lines !== undefined}
          fallback={
            <>
              <Text variant={props.variant ?? 'body'} testId={props.testId}>
                <NameText name={shown(person.name)} />
              </Text>{' '}
              <BotLabel person={person} />
            </>
          }
        >
          <StackHorizontal align="center" gap="xs" grow>
            <StackVertical shrink>
              <P
                variant={props.variant ?? 'body'}
                lines={props.lines}
                wrap={props.wrap}
                testId={props.testId}
              >
                <NameText name={shown(person.name)} />
              </P>
            </StackVertical>
            <BotLabel person={person} />
          </StackHorizontal>
        </Show>
      )}
    </Show>
  );
}
