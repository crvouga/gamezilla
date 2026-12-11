import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import {
  AccountDeviceLoading,
  AccountDevicesLoading,
  AccountLoading,
  AccountProvidersLoading,
} from './account-route-loading';

function stackRoute(pathname: string) {
  return { storyRoute: { pathname, tab: false, spaceBody: false } };
}

const meta = {
  id: 'screens-account-loading',
  title: 'Screens/Account/Loading',
  component: AccountLoading,
  tags: ['autodocs'],
  parameters: { appRouter: true, ...stackRoute('/more/account') },
} satisfies Meta<typeof AccountLoading>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Account's code is still downloading: its breadcrumbs and a loader. */
export const Account: Story = {};

/** Devices' code is still downloading: the trail back to Account stays. */
export const Devices: Story = {
  parameters: stackRoute('/more/account/devices'),
  render: () => <AccountDevicesLoading />,
};

/** A device's code is still downloading: the trail back to Account stays. */
export const Device: Story = {
  parameters: stackRoute('/more/account/device/story-device'),
  render: () => <AccountDeviceLoading />,
};

/** Sign-in providers' code is still downloading. */
export const Providers: Story = {
  parameters: stackRoute('/more/account/providers'),
  render: () => <AccountProvidersLoading />,
};
