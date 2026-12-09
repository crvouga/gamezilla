import type {
  FriendRequestPolicy,
  LocationVisibilityLevel,
  SocialPrivacySettings,
  SpaceInvitePolicy,
  VisibilityLevel,
} from '@libs/profile-shared-ts/social-types';
import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { useRouter } from '@pkgs/ui-root-client-ts/app-router';
import { Card } from '@pkgs/ui-root-client-ts/card';
import { ContentScreen } from '@pkgs/ui-root-client-ts/content-screen';
import { H2 } from '@pkgs/ui-root-client-ts/heading';
import { ArchiveArt } from '@pkgs/ui-root-client-ts/illustration';
import { MenuRow } from '@pkgs/ui-root-client-ts/menu-row';
import { MenuSection } from '@pkgs/ui-root-client-ts/menu-section';
import { Notice } from '@pkgs/ui-root-client-ts/notice';
import { Select } from '@pkgs/ui-root-client-ts/select';
import {
  Stack,
  StackHorizontal,
  StackVertical,
} from '@pkgs/ui-root-client-ts/stack';
import { Switch } from '@pkgs/ui-root-client-ts/switch';
import { P } from '@pkgs/ui-root-client-ts/text';
import type { JSX } from '@solidjs/web';
import { createSignal, Show } from 'solid-js';
import { useOwnPrivacySettings } from './use-social-profile';

function SelectRow(props: {
  readonly label: JSX.Element;
  readonly description: JSX.Element;
  readonly control: JSX.Element;
}): JSX.Element {
  return (
    <Stack
      direction={{ base: 'vertical', sm: 'horizontal' }}
      justify="between"
      gap={{ base: 'sm', sm: 'md' }}
    >
      <StackVertical grow gap="xs">
        <P variant="label">{props.label}</P>
        <P variant="caption" tone="secondary">
          {props.description}
        </P>
      </StackVertical>
      {props.control}
    </Stack>
  );
}

function VisibilityRow(props: {
  readonly label: string;
  readonly description: string;
  readonly value: VisibilityLevel;
  readonly onChange: (value: VisibilityLevel) => void;
}): JSX.Element {
  const { t } = useLingui();
  return (
    <SelectRow
      label={props.label}
      description={props.description}
      control={
        <Select<VisibilityLevel>
          value={props.value}
          onValueChange={props.onChange}
          options={[
            { value: 'everyone', label: t`Everyone` },
            { value: 'friends', label: t`Friends only` },
            { value: 'nobody', label: t`Only me` },
          ]}
          aria-label={props.label}
        />
      }
    />
  );
}

function ToggleRow(props: {
  readonly label: string;
  readonly description: string;
  readonly checked: boolean;
  readonly onChange: (next: boolean) => void;
  readonly testId?: string | undefined;
}): JSX.Element {
  return (
    <StackHorizontal justify="between" align="center" gap="md">
      <StackVertical grow gap="xs">
        <P variant="label">{props.label}</P>
        <P variant="caption" tone="secondary">
          {props.description}
        </P>
      </StackVertical>
      <Switch
        value={props.checked}
        onValueChange={props.onChange}
        aria-label={props.label}
        dataSet={props.testId ? { testid: props.testId } : undefined}
      />
    </StackHorizontal>
  );
}

function AccountDiscoverabilityCard(props: {
  readonly settings: SocialPrivacySettings;
  readonly onPatch: (partial: Partial<SocialPrivacySettings>) => void;
}): JSX.Element {
  const { t } = useLingui();
  return (
    <Card>
      <StackVertical gap="lg">
        <H2 size="subtitle">
          <Trans>Account & discoverability</Trans>
        </H2>
        <ToggleRow
          label={t`Private account`}
          description={t`Only approved friends can see your bio, activity, friends list, matches, and stats.`}
          checked={props.settings.accountPrivate}
          onChange={(accountPrivate) => props.onPatch({ accountPrivate })}
          testId="privacy-private-account"
        />
        <ToggleRow
          label={t`Discoverable in search`}
          description={t`Allow people who are not yet friends to find you by username.`}
          checked={props.settings.discoverableInSearch}
          onChange={(discoverableInSearch) =>
            props.onPatch({ discoverableInSearch })
          }
          testId="privacy-discoverable-search"
        />
        <ToggleRow
          label={t`Appear in friend recommendations`}
          description={t`Allow the recommendation engine to suggest your profile to mutual friends and nearby players.`}
          checked={props.settings.discoverableInRecommendations}
          onChange={(discoverableInRecommendations) =>
            props.onPatch({ discoverableInRecommendations })
          }
          testId="privacy-discoverable-recs"
        />
      </StackVertical>
    </Card>
  );
}

function LocationVisibilityRow(props: {
  readonly value: LocationVisibilityLevel;
  readonly onChange: (v: LocationVisibilityLevel) => void;
}): JSX.Element {
  const { t } = useLingui();
  return (
    <SelectRow
      label={<Trans>Location visibility</Trans>}
      description={
        <Trans>
          Street address, postal code, and coordinates are always private.
        </Trans>
      }
      control={
        <Select<LocationVisibilityLevel>
          value={props.value}
          onValueChange={props.onChange}
          options={[
            { value: 'city', label: t`City, region & country` },
            { value: 'region', label: t`Region & country` },
            { value: 'country', label: t`Country only` },
            { value: 'nobody', label: t`Hidden` },
          ]}
          aria-label={t`Location visibility`}
        />
      }
    />
  );
}

function ProfileVisibilityCard(props: {
  readonly settings: SocialPrivacySettings;
  readonly onPatch: (partial: Partial<SocialPrivacySettings>) => void;
}): JSX.Element {
  const { t } = useLingui();
  const s = () => props.settings;
  const set =
    <K extends keyof SocialPrivacySettings>(k: K) =>
    (v: SocialPrivacySettings[K]) =>
      props.onPatch({ [k]: v });
  return (
    <Card>
      <StackVertical gap="lg">
        <H2 size="subtitle">
          <Trans>Profile & info visibility</Trans>
        </H2>
        <VisibilityRow
          label={t`Profile details`}
          description={t`Display name, bio, interests, and favorite games`}
          value={s().profileVisibility}
          onChange={set('profileVisibility')}
        />
        <LocationVisibilityRow
          value={s().locationVisibility}
          onChange={set('locationVisibility')}
        />
        <VisibilityRow
          label={t`Activity feed`}
          description={t`Status updates, recent matches, and social milestones`}
          value={s().activityVisibility}
          onChange={set('activityVisibility')}
        />
        <VisibilityRow
          label={t`Friends list`}
          description={t`Who can view your list of friends`}
          value={s().friendsVisibility}
          onChange={set('friendsVisibility')}
        />
        <VisibilityRow
          label={t`Match history`}
          description={t`Recent finished matches on your profile`}
          value={s().matchesVisibility}
          onChange={set('matchesVisibility')}
        />
        <VisibilityRow
          label={t`Stats & leaderboards`}
          description={t`Win rate, totals, and opponent standings`}
          value={s().statsVisibility}
          onChange={set('statsVisibility')}
        />
        <VisibilityRow
          label={t`Live spaces & presence`}
          description={t`Show when you host or play in a space`}
          value={s().presenceVisibility}
          onChange={set('presenceVisibility')}
        />
      </StackVertical>
    </Card>
  );
}

function InteractionsCard(props: {
  readonly settings: SocialPrivacySettings;
  readonly onPatch: (partial: Partial<SocialPrivacySettings>) => void;
}): JSX.Element {
  const { t } = useLingui();
  return (
    <Card>
      <StackVertical gap="lg">
        <H2 size="subtitle">
          <Trans>Interactions</Trans>
        </H2>
        <SelectRow
          label={<Trans>Friend requests</Trans>}
          description={<Trans>Control who can send you a friend request</Trans>}
          control={
            <Select<FriendRequestPolicy>
              value={props.settings.friendRequestsPolicy}
              onValueChange={(friendRequestsPolicy) =>
                props.onPatch({ friendRequestsPolicy })
              }
              options={[
                { value: 'everyone', label: t`Everyone` },
                { value: 'friends_of_friends', label: t`Friends of friends` },
                { value: 'nobody', label: t`Nobody` },
              ]}
              aria-label={t`Friend requests`}
            />
          }
        />
        <SelectRow
          label={<Trans>Space invites</Trans>}
          description={
            <Trans>Control who can add or invite you to a space</Trans>
          }
          control={
            <Select<SpaceInvitePolicy>
              value={props.settings.spaceInvitesPolicy}
              onValueChange={(spaceInvitesPolicy) =>
                props.onPatch({ spaceInvitesPolicy })
              }
              options={[
                { value: 'everyone', label: t`Everyone` },
                { value: 'friends', label: t`Friends only` },
                { value: 'nobody', label: t`Nobody` },
              ]}
              aria-label={t`Space invites`}
            />
          }
        />
      </StackVertical>
    </Card>
  );
}

export type SocialPrivacyScreenViewProps = {
  readonly settings: SocialPrivacySettings;
  readonly savedNotice: boolean;
  readonly onPatch: (partial: Partial<SocialPrivacySettings>) => void;
  readonly onOpenAccountPrivacy: () => void;
};

/**
 * Presentational view for configuring profile discoverability, activity
 * visibility, and invite privacy controls.
 */
export function SocialPrivacyScreenView(
  props: SocialPrivacyScreenViewProps
): JSX.Element {
  const { t } = useLingui();
  return (
    <ContentScreen
      screenId="social-privacy"
      breadcrumbs={[
        { name: <Trans>Profile</Trans>, href: '/profile' },
        { name: <Trans>Social privacy</Trans> },
      ]}
      width="list"
    >
      <StackVertical gap="xl">
        <Show when={props.savedNotice}>
          <Notice dataSet={{ testid: 'social-privacy-saved' }}>
            <Trans>Privacy settings updated.</Trans>
          </Notice>
        </Show>
        <AccountDiscoverabilityCard
          settings={props.settings}
          onPatch={props.onPatch}
        />
        <ProfileVisibilityCard
          settings={props.settings}
          onPatch={props.onPatch}
        />
        <InteractionsCard settings={props.settings} onPatch={props.onPatch} />
        <MenuSection title={<Trans>Account data</Trans>}>
          <MenuRow
            title={t`Personal data export & account deletion`}
            caption={t`Download your personal data or permanently delete your account`}
            leading={<ArchiveArt />}
            onClick={props.onOpenAccountPrivacy}
          />
        </MenuSection>
      </StackVertical>
    </ContentScreen>
  );
}

export function SocialPrivacyScreen(): JSX.Element {
  const router = useRouter();
  const { settings, savePrivacy } = useOwnPrivacySettings();
  const [savedNotice, setSavedNotice] = createSignal(false);

  const patch = (partial: Partial<SocialPrivacySettings>) => {
    const next: SocialPrivacySettings = { ...settings(), ...partial };
    setSavedNotice(false);
    void savePrivacy(next).then(() => setSavedNotice(true));
  };

  return (
    <SocialPrivacyScreenView
      settings={settings()}
      savedNotice={savedNotice()}
      onPatch={patch}
      onOpenAccountPrivacy={() => router.push('/profile/privacy')}
    />
  );
}
