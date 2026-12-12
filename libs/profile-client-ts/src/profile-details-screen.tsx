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

const EMPTY_DRAFT: ProfileDetailsDraft = {
  city: '',
  region: '',
  country: '',
  timezone: '',
  latMicros: null,
  lngMicros: null,
  playStyle: '',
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
    city: nonNullStr(d.city),
    region: nonNullStr(d.region),
    country: nonNullStr(d.country),
    timezone: d.timezone ?? defaultTz,
    latMicros: d.latitudeMicros,
    lngMicros: d.longitudeMicros,
    playStyle: d.playStyle ?? '',
  };
}

function draftToInput(d: ProfileDetailsDraft) {
  return {
    city: d.city || null,
    region: d.region || null,
    country: d.country || null,
    timezone: d.timezone || null,
    latitudeMicros: d.latMicros,
    longitudeMicros: d.lngMicros,
    playStyle: d.playStyle === '' ? null : d.playStyle,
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
      d.city !== null || d.country !== null || d.playStyle !== null;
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
