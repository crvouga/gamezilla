import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import { LegalScreenView } from './legal-screen-view';
import { PRIVACY_POLICY } from './privacy-policy';
import { TERMS_OF_SERVICE } from './terms-of-service';

const meta = {
  id: 'screens-settings-legal',
  title: 'Screens/Settings/Legal',
  component: LegalScreenView,
  tags: ['autodocs'],
  parameters: { appRouter: true },
  args: {
    document: 'privacy',
    sections: PRIVACY_POLICY,
    contact: 'mailto:privacy@example.test',
  },
} satisfies Meta<typeof LegalScreenView>;
export default meta;
type Story = StoryObj<typeof meta>;

export const PrivacyPolicy: Story = {};
export const TermsOfService: Story = {
  args: { document: 'terms', sections: TERMS_OF_SERVICE },
};
export const WebContact: Story = {
  args: { contact: 'https://example.test/contact' },
};
