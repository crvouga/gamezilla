// @io-wall-ok locale
import { useOptionalClientEnv } from '@libs/app-env-client-ts/client-env-context';
import {
  coordsToMicros,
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
import { Notice } from '@pkgs/ui-root-client-ts/notice';
import { Select } from '@pkgs/ui-root-client-ts/select';
import { StackHorizontal, StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { P } from '@pkgs/ui-root-client-ts/text';
import { TextInput } from '@pkgs/ui-root-client-ts/text-input';
import type { JSX } from '@solidjs/web';
import { createEffect, createSignal, Show } from 'solid-js';
import { useOwnProfileDetails } from './use-social-profile';

function parseCsv(value: string): string[] {
  return value
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item.length > 0)
    .slice(0, 12);
}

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
  readonly geoStatus: string | null;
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
  readonly onCaptureGeo: () => void;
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
            title={t`Use current location`}
            intent="neutral"
            variant="outline"
            icon={CompassIcon}
            onClick={props.onCaptureGeo}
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
        <Show when={props.fields.geoStatus}>
          {(msg) => (
            <P variant="caption" tone="secondary">
              {msg()}
            </P>
          )}
        </Show>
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

type DraftState = {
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

const EMPTY_DRAFT: DraftState = {
  displayName: '',
  bio: '',
  streetAddress: '',
  city: '',
  region: '',
  postalCode: '',
  country: '',
  timezone: '',
  latMicros: null,
  lngMicros: null,
  playStyle: '',
  gamesCsv: '',
  interestsCsv: '',
  languagesCsv: '',
};

function nonNullStr(v: string | null): string {
  return v ?? '';
}

function draftFromDetails(
  d: ReturnType<typeof useOwnProfileDetails>['details'] extends () => infer T
    ? T
    : never
): DraftState {
  const defaultTz = Intl.DateTimeFormat().resolvedOptions().timeZone ?? '';
  return {
    displayName: nonNullStr(d.displayName),
    bio: nonNullStr(d.bio),
    streetAddress: nonNullStr(d.streetAddress),
    city: nonNullStr(d.city),
    region: nonNullStr(d.region),
    postalCode: nonNullStr(d.postalCode),
    country: nonNullStr(d.country),
    timezone: d.timezone ?? defaultTz,
    latMicros: d.latitudeMicros,
    lngMicros: d.longitudeMicros,
    playStyle: d.playStyle ?? '',
    gamesCsv: d.favoriteGames.join(', '),
    interestsCsv: d.interests.join(', '),
    languagesCsv: d.languages.join(', '),
  };
}

function draftToInput(d: DraftState) {
  return {
    displayName: d.displayName || null,
    bio: d.bio || null,
    streetAddress: d.streetAddress || null,
    city: d.city || null,
    region: d.region || null,
    postalCode: d.postalCode || null,
    country: d.country || null,
    timezone: d.timezone || null,
    latitudeMicros: d.latMicros,
    longitudeMicros: d.lngMicros,
    playStyle: d.playStyle === '' ? null : d.playStyle,
    favoriteGames: parseCsv(d.gamesCsv),
    interests: parseCsv(d.interestsCsv),
    languages: parseCsv(d.languagesCsv),
  };
}

function useGeolocationCapture(
  getTimezone: () => string,
  patch: (p: Partial<DraftState>) => void
) {
  const env = useOptionalClientEnv();
  const { t } = useLingui();
  const [geoStatus, setGeoStatus] = createSignal<string | null>(null);
  const captureGeo = () => {
    const geolocation = env?.geolocation;
    if (geolocation === undefined) {
      setGeoStatus(t`Geolocation is not supported on this device.`);
      return;
    }
    const existingTz = getTimezone();
    setGeoStatus(t`Detecting location…`);
    void geolocation.getCurrentPosition().then(
      (coords) => {
        patch({
          latMicros: coordsToMicros(coords.latitude),
          lngMicros: coordsToMicros(coords.longitude),
          timezone:
            existingTz ||
            Intl.DateTimeFormat().resolvedOptions().timeZone ||
            '',
        });
        setGeoStatus(
          t`Coordinates captured privately for nearby recommendations.`
        );
      },
      () =>
        setGeoStatus(
          t`Could not access your location. Check browser permissions.`
        )
    );
  };
  return { geoStatus, setGeoStatus, captureGeo };
}

function useProfileDetailsDraft() {
  const { details, saveDetails, isSaving } = useOwnProfileDetails();
  const [draft, setDraft] = createSignal<DraftState>(EMPTY_DRAFT);
  const [saved, setSaved] = createSignal(false);
  const [initialized, setInitialized] = createSignal(false);
  const patch = (p: Partial<DraftState>) =>
    setDraft((prev) => ({ ...prev, ...p }));
  const geo = useGeolocationCapture(() => draft().timezone, patch);

  createEffect(details, (d) => {
    const hasAny =
      d.displayName !== null ||
      d.bio !== null ||
      d.city !== null ||
      d.favoriteGames.length > 0;
    if (initialized() || !hasAny) return;
    setDraft(draftFromDetails(d));
    setInitialized(true);
  });

  const save = async () => {
    setSaved(false);
    await saveDetails(draftToInput(draft()));
    setSaved(true);
  };

  return { draft, patch, ...geo, saved, isSaving, save };
}

function toLocationFields(
  d: DraftState,
  geoStatus: string | null
): LocationFields {
  return {
    streetAddress: d.streetAddress,
    city: d.city,
    region: d.region,
    postalCode: d.postalCode,
    country: d.country,
    timezone: d.timezone,
    hasCoords: d.latMicros !== null && d.lngMicros !== null,
    geoStatus,
  };
}

export function ProfileDetailsScreen(): JSX.Element {
  const { t } = useLingui();
  const state = useProfileDetailsDraft();
  const d = () => state.draft();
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
        <Show when={state.saved()}>
          <Notice dataSet={{ testid: 'profile-details-saved' }}>
            <Trans>Profile details saved.</Trans>
          </Notice>
        </Show>
        <AboutCard
          displayName={d().displayName}
          bio={d().bio}
          languagesCsv={d().languagesCsv}
          onDisplayName={(displayName) => state.patch({ displayName })}
          onBio={(bio) => state.patch({ bio })}
          onLanguages={(languagesCsv) => state.patch({ languagesCsv })}
        />
        <LocationCard
          fields={toLocationFields(d(), state.geoStatus())}
          onChange={state.patch}
          onCaptureGeo={state.captureGeo}
          onClearGeo={() => {
            state.patch({ latMicros: null, lngMicros: null });
            state.setGeoStatus(t`Coordinates cleared.`);
          }}
        />
        <GamingCard
          playStyle={d().playStyle}
          gamesCsv={d().gamesCsv}
          interestsCsv={d().interestsCsv}
          onPlayStyle={(playStyle) => state.patch({ playStyle })}
          onGames={(gamesCsv) => state.patch({ gamesCsv })}
          onInterests={(interestsCsv) => state.patch({ interestsCsv })}
        />
        <StackHorizontal justify="end">
          <Button
            title={state.isSaving() ? t`Saving…` : t`Save details`}
            intent="primary"
            disabled={state.isSaving()}
            onClick={() => void state.save()}
            dataSet={{ testid: 'profile-details-save' }}
          />
        </StackHorizontal>
      </StackVertical>
    </ContentScreen>
  );
}
