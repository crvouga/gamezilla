import {
  type PlayStyle,
  PROFILE_BIO_MAX_LENGTH,
  PROFILE_DISPLAY_NAME_MAX_LENGTH,
} from '@libs/profile-shared-ts/social-types';
import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { Card } from '@pkgs/ui-root-client-ts/card';
import { ContentScreen } from '@pkgs/ui-root-client-ts/content-screen';
import { FormField } from '@pkgs/ui-root-client-ts/form-field';
import { H2 } from '@pkgs/ui-root-client-ts/heading';
import { CompassIcon } from '@pkgs/ui-root-client-ts/icons';
import { Select } from '@pkgs/ui-root-client-ts/select';
import { StackHorizontal, StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { P } from '@pkgs/ui-root-client-ts/text';
import { TextInput } from '@pkgs/ui-root-client-ts/text-input';
import {
  type UseMutationButtonResult,
  useMutationButton,
} from '@pkgs/ui-root-client-ts/use-mutation-button';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';

function AboutCard(props: {
  readonly displayName: string;
  readonly bio: string;
  readonly languagesCsv: string;
  readonly onDisplayName: (v: string) => void;
  readonly onBio: (v: string) => void;
  readonly onLanguages: (v: string) => void;
}): JSX.Element {
  const { t } = useLingui();
  return (
    <Card>
      <StackVertical gap="md">
        <H2 size="subtitle">
          <Trans>About you</Trans>
        </H2>
        <FormField label={t`Display name`}>
          {(control) => (
            <TextInput
              id={control.id}
              value={props.displayName}
              onChangeText={props.onDisplayName}
              placeholder={t`Your name`}
              maxlength={PROFILE_DISPLAY_NAME_MAX_LENGTH}
              dataSet={{ testid: 'profile-display-name-input' }}
            />
          )}
        </FormField>
        <FormField label={t`Bio`}>
          {(control) => (
            <TextInput
              id={control.id}
              value={props.bio}
              onChangeText={props.onBio}
              placeholder={t`Tell players what you enjoy playing`}
              maxlength={PROFILE_BIO_MAX_LENGTH}
              dataSet={{ testid: 'profile-bio-input' }}
            />
          )}
        </FormField>
        <FormField label={t`Languages (comma-separated)`}>
          {(control) => (
            <TextInput
              id={control.id}
              value={props.languagesCsv}
              onChangeText={props.onLanguages}
              placeholder={t`English, Spanish`}
            />
          )}
        </FormField>
      </StackVertical>
    </Card>
  );
}

type LocationFields = {
  readonly streetAddress: string;
  readonly city: string;
  readonly region: string;
  readonly postalCode: string;
  readonly country: string;
  readonly timezone: string;
  readonly hasCoords: boolean;
};

function LabeledTextInput(props: {
  readonly label: string;
  readonly value: string;
  readonly placeholder: string;
  readonly onChange: (v: string) => void;
  readonly testId?: string | undefined;
}): JSX.Element {
  return (
    <FormField label={props.label}>
      {(c) => (
        <TextInput
          id={c.id}
          value={props.value}
          onChangeText={props.onChange}
          placeholder={props.placeholder}
          dataSet={props.testId ? { testid: props.testId } : undefined}
        />
      )}
    </FormField>
  );
}

function AddressFieldsGroup(props: {
  readonly fields: LocationFields;
  readonly onChange: (patch: Partial<LocationFields>) => void;
}): JSX.Element {
  const { t } = useLingui();
  const f = () => props.fields;
  return (
    <>
      <LabeledTextInput
        label={t`Street address (private)`}
        value={f().streetAddress}
        placeholder={t`123 Main St`}
        onChange={(streetAddress) => props.onChange({ streetAddress })}
        testId="profile-street-input"
      />
      <StackHorizontal wrap gap="sm">
        <LabeledTextInput
          label={t`City`}
          value={f().city}
          placeholder={t`San Francisco`}
          onChange={(city) => props.onChange({ city })}
          testId="profile-city-input"
        />
        <LabeledTextInput
          label={t`State / Region`}
          value={f().region}
          placeholder={t`California`}
          onChange={(region) => props.onChange({ region })}
          testId="profile-region-input"
        />
      </StackHorizontal>
      <StackHorizontal wrap gap="sm">
        <LabeledTextInput
          label={t`Postal code (private)`}
          value={f().postalCode}
          placeholder={t`94107`}
          onChange={(postalCode) => props.onChange({ postalCode })}
        />
        <LabeledTextInput
          label={t`Country`}
          value={f().country}
          placeholder={t`United States`}
          onChange={(country) => props.onChange({ country })}
          testId="profile-country-input"
        />
      </StackHorizontal>
    </>
  );
}

function LocationCard(props: {
  readonly fields: LocationFields;
  readonly onChange: (patch: Partial<LocationFields>) => void;
  readonly capture: UseMutationButtonResult;
  readonly onClearGeo: () => void;
}): JSX.Element {
  const { t } = useLingui();
  return (
    <Card>
      <StackVertical gap="md">
        <H2 size="subtitle">
          <Trans>Location & address</Trans>
        </H2>
        <P variant="caption" tone="secondary">
          <Trans>
            Used to recommend nearby friends and spaces. Street address, postal
            code, and coordinates are always kept strictly private.
          </Trans>
        </P>
        <AddressFieldsGroup fields={props.fields} onChange={props.onChange} />
        <FormField label={t`Timezone`}>
          {(c) => (
            <TextInput
              id={c.id}
              value={props.fields.timezone}
              onChangeText={(timezone) => props.onChange({ timezone })}
              placeholder={t`America/Los_Angeles`}
            />
          )}
        </FormField>
        <StackHorizontal wrap gap="sm" align="center">
          <Button
            {...props.capture.buttonProps}
            intent="neutral"
            variant="outline"
            icon={CompassIcon}
            dataSet={{ testid: 'profile-use-geolocation' }}
          />
          <Show when={props.fields.hasCoords}>
            <Button
              title={t`Clear coordinates`}
              intent="neutral"
              variant="ghost"
              onClick={props.onClearGeo}
            />
          </Show>
        </StackHorizontal>
      </StackVertical>
    </Card>
  );
}

function GamingCard(props: {
  readonly playStyle: PlayStyle | '';
  readonly gamesCsv: string;
  readonly interestsCsv: string;
  readonly onPlayStyle: (v: PlayStyle | '') => void;
  readonly onGames: (v: string) => void;
  readonly onInterests: (v: string) => void;
}): JSX.Element {
  const { t } = useLingui();
  return (
    <Card>
      <StackVertical gap="md">
        <H2 size="subtitle">
          <Trans>Gaming & recommendations</Trans>
        </H2>
        <Select<PlayStyle | ''>
          label={t`Play style`}
          value={props.playStyle}
          onValueChange={props.onPlayStyle}
          options={[
            { value: '', label: t`Not specified` },
            { value: 'casual', label: t`Casual` },
            { value: 'competitive', label: t`Competitive` },
            { value: 'social', label: t`Social` },
            { value: 'learner', label: t`Learner` },
          ]}
        />
        <FormField label={t`Favorite games (comma-separated)`}>
          {(c) => (
            <TextInput
              id={c.id}
              value={props.gamesCsv}
              onChangeText={props.onGames}
              placeholder={t`Strategy, puzzles, board games`}
            />
          )}
        </FormField>
        <FormField label={t`Interests (comma-separated)`}>
          {(c) => (
            <TextInput
              id={c.id}
              value={props.interestsCsv}
              onChangeText={props.onInterests}
              placeholder={t`blitz, puzzles, weekend tournaments`}
            />
          )}
        </FormField>
      </StackVertical>
    </Card>
  );
}

export type ProfileDetailsDraft = {
  readonly displayName: string;
  readonly bio: string;
  readonly streetAddress: string;
  readonly city: string;
  readonly region: string;
  readonly postalCode: string;
  readonly country: string;
  readonly timezone: string;
  readonly latMicros: number | null;
  readonly lngMicros: number | null;
  readonly playStyle: PlayStyle | '';
  readonly gamesCsv: string;
  readonly interestsCsv: string;
  readonly languagesCsv: string;
};

function toLocationFields(d: ProfileDetailsDraft): LocationFields {
  return {
    streetAddress: d.streetAddress,
    city: d.city,
    region: d.region,
    postalCode: d.postalCode,
    country: d.country,
    timezone: d.timezone,
    hasCoords: d.latMicros !== null && d.lngMicros !== null,
  };
}

export type ProfileDetailsScreenViewProps = {
  readonly draft: ProfileDetailsDraft;
  /** Whether this device can tell where it is; changes what a failed capture says. */
  readonly geolocationSupported: boolean;
  readonly onPatch: (patch: Partial<ProfileDetailsDraft>) => void;
  /** Reads this device's position into the draft; rejects when it cannot. */
  readonly onCaptureLocation: () => Promise<void>;
  /** Saves the draft; rejects when the save failed. */
  readonly onSave: () => Promise<void>;
};

function useCaptureButton(
  props: ProfileDetailsScreenViewProps
): UseMutationButtonResult {
  const { t } = useLingui();
  return useMutationButton({
    operation: () => props.onCaptureLocation(),
    labels: {
      idle: t`Use current location`,
      loading: t`Detecting location…`,
      success: t`Coordinates captured privately for nearby recommendations.`,
      get error() {
        return props.geolocationSupported
          ? t`Could not access your location. Check browser permissions.`
          : t`Geolocation is not supported on this device.`;
      },
    },
  });
}

function useSaveButton(
  props: ProfileDetailsScreenViewProps
): UseMutationButtonResult {
  const { t } = useLingui();
  return useMutationButton({
    operation: () => props.onSave(),
    labels: {
      idle: t`Save details`,
      loading: t`Saving…`,
      success: t`Profile details saved`,
      error: t`Couldn't save your details`,
    },
  });
}

/**
 * `/profile/details`, presentational: the About, Location & address and
 * Gaming cards of the social profile, with Use current location and Save
 * details (each tells its outcome in a toast).
 * `ProfileDetailsScreen` wires the draft to the person's saved details.
 */
export function ProfileDetailsScreenView(
  props: ProfileDetailsScreenViewProps
): JSX.Element {
  const capture = useCaptureButton(props);
  const save = useSaveButton(props);
  const d = () => props.draft;
  return (
    <ContentScreen
      screenId="profile-details"
      breadcrumbs={[
        { name: <Trans>Profile</Trans>, href: '/profile' },
        { name: <Trans>Edit profile</Trans>, href: '/profile/edit' },
        { name: <Trans>About & location</Trans> },
      ]}
      width="list"
    >
      <StackVertical gap="xl">
        <AboutCard
          displayName={d().displayName}
          bio={d().bio}
          languagesCsv={d().languagesCsv}
          onDisplayName={(displayName) => props.onPatch({ displayName })}
          onBio={(bio) => props.onPatch({ bio })}
          onLanguages={(languagesCsv) => props.onPatch({ languagesCsv })}
        />
        <LocationCard
          fields={toLocationFields(d())}
          onChange={props.onPatch}
          capture={capture}
          onClearGeo={() => props.onPatch({ latMicros: null, lngMicros: null })}
        />
        <GamingCard
          playStyle={d().playStyle}
          gamesCsv={d().gamesCsv}
          interestsCsv={d().interestsCsv}
          onPlayStyle={(playStyle) => props.onPatch({ playStyle })}
          onGames={(gamesCsv) => props.onPatch({ gamesCsv })}
          onInterests={(interestsCsv) => props.onPatch({ interestsCsv })}
        />
        <StackHorizontal justify="end">
          <Button
            {...save.buttonProps}
            intent="primary"
            dataSet={{ testid: 'profile-details-save' }}
          />
        </StackHorizontal>
      </StackVertical>
    </ContentScreen>
  );
}
