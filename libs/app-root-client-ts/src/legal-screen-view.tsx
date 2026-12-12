import type { MessageDescriptor } from '@lingui/core';
import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { ContentScreen } from '@pkgs/ui-root-client-ts/content-screen';
import { H2 } from '@pkgs/ui-root-client-ts/heading';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { P } from '@pkgs/ui-root-client-ts/text';
import { TextLink } from '@pkgs/ui-root-client-ts/text-link';
import type { JSX } from '@solidjs/web';
import { For } from 'solid-js';

export type LegalScreenViewProps = {
  readonly document: 'privacy' | 'terms';
  readonly sections: readonly {
    readonly heading: MessageDescriptor;
    readonly paragraphs: readonly MessageDescriptor[];
  }[];
  readonly contact: string;
};

/**
 * The legal screen, presentational: one legal document as
 * titled sections, with a way to contact the team about it.
 */
export function LegalScreenView(props: LegalScreenViewProps): JSX.Element {
  const { t, i18n } = useLingui();
  const title = () =>
    props.document === 'privacy' ? t`Privacy Policy` : t`Terms of Service`;
  return (
    <ContentScreen
      screenId={props.document}
      breadcrumbs={[
        { name: t`Profile`, href: '/profile' },
        { name: t`Settings`, href: '/more' },
        { name: t`About`, href: '/more/about' },
        { name: title() },
      ]}
      dataSet={{ testid: `legal-${props.document}` }}
    >
      <StackVertical gap="xl">
        <P tone="secondary">
          <Trans>Effective November 30, 2026</Trans>
        </P>
        <For each={props.sections}>
          {(section) => (
            <StackVertical gap="sm">
              <H2>{i18n()._(section.heading)}</H2>
              <For each={section.paragraphs}>
                {(paragraph) => <P>{i18n()._(paragraph)}</P>}
              </For>
            </StackVertical>
          )}
        </For>
        <StackVertical gap="sm">
          <H2>
            <Trans>Contact</Trans>
          </H2>
          <P>
            <Trans>
              For privacy, legal or account concerns, use this published
              contact:
            </Trans>
          </P>
          <TextLink href={props.contact}>
            {props.contact.replace(/^mailto:/, '')}
          </TextLink>
          <TextLink href={props.document === 'privacy' ? '/terms' : '/privacy'}>
            {props.document === 'privacy'
              ? t`Terms of Service`
              : t`Privacy Policy`}
          </TextLink>
          <TextLink href="/more/account">
            <Trans>Open Account</Trans>
          </TextLink>
        </StackVertical>
      </StackVertical>
    </ContentScreen>
  );
}
