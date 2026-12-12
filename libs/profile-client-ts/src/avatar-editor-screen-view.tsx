import type { AvatarConfig } from '@libs/profile-shared-ts/avatar-config';
import { resolveAvatarSeed } from '@libs/profile-shared-ts/avatar-config';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { AvatarHero } from '@pkgs/ui-root-client-ts/avatar-hero';
import { Card } from '@pkgs/ui-root-client-ts/card';
import { ConfirmationModal } from '@pkgs/ui-root-client-ts/confirmation-modal';
import { ContentScreen } from '@pkgs/ui-root-client-ts/content-screen';
import {
  FormScreen,
  type FormScreenProps,
} from '@pkgs/ui-root-client-ts/form-screen';
import { Grid } from '@pkgs/ui-root-client-ts/grid';
import { Spinner } from '@pkgs/ui-root-client-ts/spinner';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import type { JSX } from '@solidjs/web';
import { createMemo, For, Show } from 'solid-js';
import { avatarEditorFields, avatarStyleKey } from './avatar-editor-fields';
import {
  BackgroundColorPicker,
  StyleCombobox,
  TraitCombobox,
} from './avatar-editor-pickers';
import { AvatarEditorSeedField } from './avatar-editor-seed-field';
import { avatarStyle, avatarStyleSettled } from './avatar-style';
import { selectedVariantForField } from './option-helpers';
import { ProfileDiceBearAvatar } from './public-profile-dicebear-avatar';

const HERO_SIZE = '2xl';

export type AvatarEditorStatus = 'loading' | 'ready';

export type AvatarEditorScreenViewProps = {
  readonly status: AvatarEditorStatus;
  /** The look being edited; starts as the saved avatar. */
  readonly draft: AvatarConfig;
  /** The profile (or device) id a blank seed falls back to. */
  readonly seedFallback: string;
  /** The draft differs from the saved avatar and there is a profile to save to. */
  readonly canSave: boolean;
  /** Leaving with unsaved changes asks first. */
  readonly confirmingDiscard: boolean;
  /** Inline notice for a refused avatar change, under the preview. */
  readonly notice?: JSX.Element;
  readonly onDraftChange: (draft: AvatarConfig) => void;
  readonly onRandomizeSeed: () => void;
  readonly onCopySeed: () => void;
  /** Breadcrumb and Cancel: leaves, or asks first when the draft is dirty. */
  readonly onBack: () => void;
  readonly onConfirmDiscard: () => void;
  readonly onKeepEditing: () => void;
  /** Saves the draft; rejects when the change is refused. */
  readonly onSave: () => Promise<void>;
};

function EditorLoading(props: {
  breadcrumbs: FormScreenProps['breadcrumbs'];
}): JSX.Element {
  return (
    <ContentScreen
      screenId="avatar-editor"
      breadcrumbs={props.breadcrumbs}
      width="menu"
    >
      <Grid columns={{ base: 1, lg: 2 }} align="start" gap="lg">
        <Card>
          <AvatarHero size={HERO_SIZE}>
            <Spinner size="lg" />
          </AvatarHero>
        </Card>
      </Grid>
    </ContentScreen>
  );
}

function StyleAndTraits(props: AvatarEditorScreenViewProps): JSX.Element {
  const styleKey = createMemo(() => avatarStyleKey(props.draft));
  const fields = createMemo(() => avatarEditorFields(avatarStyle(styleKey())));
  const seed = () => props.draft.seed.trim() || props.seedFallback;
  const setOptions = (options: Record<string, unknown>) =>
    props.onDraftChange({ ...props.draft, options });
  return (
    <>
      <StyleCombobox
        styleKey={styleKey()}
        seed={seed()}
        seedFallback={props.seedFallback}
        onChange={(key) =>
          props.onDraftChange({ ...props.draft, style: key, options: {} })
        }
      />
      <For each={fields().featureEnums}>
        {(field, index) => (
          <TraitCombobox
            field={field}
            styleKey={styleKey()}
            seed={seed()}
            options={props.draft.options}
            selectedVariant={selectedVariantForField(
              field,
              props.draft.options[field.key]
            )}
            seedFallback={props.seedFallback}
            triggerTestId={index() === 0 ? Handles.profileAvatarTrait : null}
            onSelect={(variant) => {
              const next = { ...props.draft.options };
              if (variant === null) delete next[field.key];
              else next[field.key] = [variant];
              setOptions(next);
            }}
          />
        )}
      </For>
      <For each={fields().colorFields}>
        {(field) => (
          <BackgroundColorPicker
            field={field}
            options={props.draft.options}
            onOptionsChange={setOptions}
          />
        )}
      </For>
    </>
  );
}

function EditorContent(props: AvatarEditorScreenViewProps): JSX.Element {
  const heroConfig = createMemo<AvatarConfig>(() => ({
    style: avatarStyleKey(props.draft),
    seed: resolveAvatarSeed(props.draft, props.seedFallback),
    options: props.draft.options,
  }));
  return (
    <Grid columns={{ base: 1, lg: 2 }} align="start" gap="lg">
      <Card>
        <AvatarHero size={HERO_SIZE}>
          <ProfileDiceBearAvatar
            config={heroConfig()}
            fallbackSeed={props.seedFallback}
            size={HERO_SIZE}
          />
        </AvatarHero>
        {props.notice}
        <AvatarEditorSeedField
          seed={props.draft.seed}
          onSeedChange={(seed) => props.onDraftChange({ ...props.draft, seed })}
          onRandomize={() => props.onRandomizeSeed()}
          onCopy={() => props.onCopySeed()}
        />
      </Card>
      <StackVertical gap="md">
        <StyleAndTraits {...props} />
      </StackVertical>
    </Grid>
  );
}

function avatarEditorBreadcrumbs(
  props: Pick<AvatarEditorScreenViewProps, 'onBack'>
): FormScreenProps['breadcrumbs'] {
  return [
    {
      name: <Trans>Profile</Trans>,
      href: '/profile',
      onClick: () => props.onBack(),
    },
    { name: <Trans>Avatar</Trans> },
  ];
}

/**
 * `/profile/avatar`, presentational: the avatar preview, seed, style, trait
 * and background pickers, Save / Cancel and the discard confirmation.
 * `AvatarEditorScreen` owns the draft and the save mutation.
 */
export function AvatarEditorScreenView(
  props: AvatarEditorScreenViewProps
): JSX.Element {
  const { t } = useLingui();
  const breadcrumbs = () => avatarEditorBreadcrumbs(props);
  const opened = createMemo<boolean>(
    (was) =>
      was === true ||
      (props.status === 'ready' &&
        avatarStyleSettled(avatarStyleKey(props.draft)))
  );
  return (
    <>
      <ConfirmationModal
        visible={props.confirmingDiscard}
        title={<Trans>Discard changes?</Trans>}
        message={<Trans>You have unsaved avatar changes.</Trans>}
        confirmLabel={<Trans>Discard</Trans>}
        variant="destructive"
        onConfirm={() => props.onConfirmDiscard()}
        onCancel={() => props.onKeepEditing()}
        confirmDataSet={{ testid: Handles.profileAvatarDiscardConfirm }}
        cancelDataSet={{ testid: Handles.profileAvatarDiscardKeep }}
      />
      <Show
        when={opened()}
        fallback={<EditorLoading breadcrumbs={breadcrumbs()} />}
      >
        <FormScreen
          screenId="avatar-editor"
          breadcrumbs={breadcrumbs()}
          cancel={{
            label: <Trans>Cancel</Trans>,
            onClick: () => props.onBack(),
            dataSet: { testid: Handles.profileAvatarCancel },
          }}
          submit={{
            label: <Trans>Save</Trans>,
            loadingLabel: <Trans>Saving…</Trans>,
            successLabel: t`Saved`,
            errorLabel: t`Couldn't save`,
            operation: () => props.onSave(),
            get disabled() {
              return !props.canSave;
            },
            dataSet: { testid: Handles.profileAvatarSave },
          }}
        >
          <EditorContent {...props} />
        </FormScreen>
      </Show>
    </>
  );
}
