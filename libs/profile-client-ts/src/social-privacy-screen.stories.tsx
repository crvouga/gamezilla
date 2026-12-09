import { DEFAULT_SOCIAL_PRIVACY } from '@libs/profile-shared-ts/social-types';
import { fn } from 'storybook/test';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import { SocialPrivacyScreenView } from './social-privacy-screen';

const meta = {
  id: 'screens-profile-social-privacy',
  title: 'Screens/Profile/Social privacy',
  component: SocialPrivacyScreenView,
  tags: ['autodocs'],
  parameters: {
    appRouter: true,
  },
  args: {
    settings: DEFAULT_SOCIAL_PRIVACY,
    savedNotice: false,
    onPatch: fn(),
    onOpenAccountPrivacy: fn(),
  },
} satisfies Meta<typeof SocialPrivacyScreenView>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Default privacy settings for discoverability, visibility, and invites. */
export const Default: Story = {};

/** Shows the confirmation notice after a privacy setting is updated. */
export const SavedNotice: Story = {
  args: {
    savedNotice: true,
  },
};
