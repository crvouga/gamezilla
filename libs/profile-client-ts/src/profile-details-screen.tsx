import { useOptionalClientEnv } from '@libs/app-env-client-ts/client-env-context';
import { coordsToMicros } from '@libs/profile-shared-ts/social-types';
import { dateTimeFormat } from '@pkgs/intl-format-client-ts/intl-format';
import type { JSX } from '@solidjs/web';
import { createEffect, createSignal } from 'solid-js';
import {
  type ProfileDetailsDraft,
  ProfileDetailsScreenView,
} from './profile-details-screen-view';
import { useOwnProfileDetails } from './use-social-profile';

function parseCsv(value: string): string[] {
  return value
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item.length > 0)
    .slice(0, 12);
}

const EMPTY_DRAFT: ProfileDetailsDraft = {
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
): ProfileDetailsDraft {
  const defaultTz = dateTimeFormat(undefined).resolvedOptions().timeZone ?? '';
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

function draftToInput(d: ProfileDetailsDraft) {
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
  patch: (p: Partial<ProfileDetailsDraft>) => void
) {
  const env = useOptionalClientEnv();
  const capture = async () => {
    const geolocation = env?.geolocation;
    if (geolocation === undefined) throw new Error('no geolocation');
    const existingTz = getTimezone();
    const coords = await geolocation.getCurrentPosition();
    patch({
      latMicros: coordsToMicros(coords.latitude),
      lngMicros: coordsToMicros(coords.longitude),
      timezone:
        existingTz ||
        dateTimeFormat(undefined).resolvedOptions().timeZone ||
        '',
    });
  };
  return { capture, supported: () => env?.geolocation !== undefined };
}

function useProfileDetailsDraft() {
  const { details, saveDetails } = useOwnProfileDetails();
  const [draft, setDraft] = createSignal<ProfileDetailsDraft>(EMPTY_DRAFT);
  const [initialized, setInitialized] = createSignal(false);
  const patch = (p: Partial<ProfileDetailsDraft>) =>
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

  const save = () => saveDetails(draftToInput(draft()));

  return { draft, patch, geo, save };
}

/** `/profile/details`: wires `ProfileDetailsScreenView` to the saved details and geolocation. */
export function ProfileDetailsScreen(): JSX.Element {
  const state = useProfileDetailsDraft();
  return (
    <ProfileDetailsScreenView
      draft={state.draft()}
      geolocationSupported={state.geo.supported()}
      onPatch={state.patch}
      onCaptureLocation={state.geo.capture}
      onSave={state.save}
    />
  );
}
