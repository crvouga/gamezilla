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
import { StackHorizontal, StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { Switch } from '@pkgs/ui-root-client-ts/switch';
import { P } from '@pkgs/ui-root-client-ts/text';
import type { JSX } from '@solidjs/web';
import { createSignal, Show } from 'solid-js';
import { useOwnPrivacySettings } from './use-social-profile';

function VisibilityRow(props: {
  readonly label: string;
  readonly description: string;
  readonly value: VisibilityLevel;
  readonly onChange: (value: VisibilityLevel) => void;
}): JSX.Element {
  const { t } = useLingui();
  return (
    <StackHorizontal justify="between" align="center" gap="md">
      <StackVertical gap="xs">
        <P variant="label">{props.label}</P>
        <P variant="caption" tone="secondary">
          {props.description}
        </P>
      </StackVertical>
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
    </StackHorizontal>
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
      <StackVertical gap="xs">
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
    <StackHorizontal justify="between" align="center" gap="md">
      <StackVertical gap="xs">
        <P variant="label">
          <Trans>Location visibility</Trans>
        </P>
        <P variant="caption" tone="secondary">
          <Trans>
            Street address, postal code, and coordinates are always private.
          </Trans>
        </P>
      </StackVertical>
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
    </StackHorizontal>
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
        <StackHorizontal justify="between" align="center" gap="md">
          <StackVertical gap="xs">
            <P variant="label">
              <Trans>Friend requests</Trans>
            </P>
            <P variant="caption" tone="secondary">
              <Trans>Control who can send you a friend request</Trans>
            </P>
          </StackVertical>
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
        </StackHorizontal>
        <StackHorizontal justify="between" align="center" gap="md">
          <StackVertical gap="xs">
            <P variant="label">
              <Trans>Space invites</Trans>
            </P>
            <P variant="caption" tone="secondary">
              <Trans>Control who can add or invite you to a space</Trans>
            </P>
          </StackVertical>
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
        </StackHorizontal>
      </StackVertical>
    </Card>
  );
}

export function SocialPrivacyScreen(): JSX.Element {
  const { t } = useLingui();
  const router = useRouter();
  const { settings, savePrivacy } = useOwnPrivacySettings();
  const [savedNotice, setSavedNotice] = createSignal(false);

  const patch = (partial: Partial<SocialPrivacySettings>) => {
    const next: SocialPrivacySettings = { ...settings(), ...partial };
    setSavedNotice(false);
    void savePrivacy(next).then(() => setSavedNotice(true));
  };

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
        <Show when={savedNotice()}>
          <Notice dataSet={{ testid: 'social-privacy-saved' }}>
            <Trans>Privacy settings updated.</Trans>
          </Notice>
        </Show>
        <AccountDiscoverabilityCard settings={settings()} onPatch={patch} />
        <ProfileVisibilityCard settings={settings()} onPatch={patch} />
        <InteractionsCard settings={settings()} onPatch={patch} />
        <MenuSection title={<Trans>Account data</Trans>}>
          <MenuRow
            title={t`Personal data export & account deletion`}
            caption={t`Download your personal data or permanently delete your account`}
            leading={<ArchiveArt />}
            onClick={() => router.push('/profile/privacy')}
          />
        </MenuSection>
      </StackVertical>
    </ContentScreen>
  );
}
