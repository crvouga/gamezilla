import { KeyRoundIcon } from '@pkgs/ui-root-client-ts/icons';
import { outlastLoadingDelay } from '@pkgs/ui-root-client-ts/story-time';
import { expect, fn, userEvent, within } from 'storybook/test';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import { CONFIG } from './synthetic-population.example';
import { toConfigurationDraft } from './synthetic-population-configuration';
import { SyntheticPopulationSettingsScreenView } from './synthetic-population-settings-screen-view';

const meta = {
  id: 'screens-admin-synthetic-population-config',
  title: 'Screens/Admin/Synthetic population settings',
  component: SyntheticPopulationSettingsScreenView,
  tags: ['autodocs'],
  parameters: {
    appRouter: true,
    controls: { exclude: ['denial', 'fields'] },
  },
  args: {
    ready: true,
    loading: false,
    failed: false,
    onRetry: fn(),
    fields: toConfigurationDraft(CONFIG),
    canSave: true,
    onChangeField: fn(),
    onSave: fn(async () => undefined),
    onCancel: fn(),
  },
} satisfies Meta<typeof SyntheticPopulationSettingsScreenView>;
export default meta;
type Story = StoryObj<typeof meta>;

/** An edited, valid configuration: save is offered. */
export const Editing: Story = {
  args: { fields: { ...toConfigurationDraft(CONFIG), desired: '48' } },
};

/** A cleared required number: save stays disabled until it is a whole number. */
export const MissingValue: Story = {
  args: {
    fields: { ...toConfigurationDraft(CONFIG), desired: '' },
    canSave: false,
  },
};

/** A lease shorter than the allowed minimum: save stays disabled. */
export const OutOfRange: Story = {
  args: {
    fields: { ...toConfigurationDraft(CONFIG), leaseMs: '1000' },
    canSave: false,
  },
};

const SAVE = { name: 'Save synthetic population' };

/** The save is in flight: the footer shows progress in place. */
export const Saving: Story = {
  args: {
    fields: { ...toConfigurationDraft(CONFIG), desired: '48' },
    onSave: fn(() => new Promise<void>(() => undefined)),
  },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', SAVE));
    await expect(args.onSave).toHaveBeenCalledTimes(1);
    outlastLoadingDelay(canvasElement);
    await expect(
      await canvas.findByRole('button', { name: 'Saving…' })
    ).toBeVisible();
  },
};

/**
 * The server refused the save: a toast says so and offers Try again, and the
 * work is kept.
 */
export const SaveFailed: Story = {
  args: {
    fields: { ...toConfigurationDraft(CONFIG), desired: '48' },
    onSave: fn(async () => {
      throw new Error(
        'Configuration could not be saved. Refresh and try again.'
      );
    }),
  },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', SAVE));
    await expect(args.onSave).toHaveBeenCalledTimes(1);
    const page = within(canvasElement.ownerDocument.body);
    await expect(await page.findByTestId('toast')).toHaveTextContent(
      "Couldn't save population settings"
    );
    await expect(page.getByTestId('toast-retry')).toBeVisible();
    await expect(canvas.getByRole('button', SAVE)).toBeEnabled();
  },
};

/** The save went through: a toast says so; the form stays as it was. */
export const Saved: Story = {
  args: {
    fields: { ...toConfigurationDraft(CONFIG), desired: '48' },
  },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', SAVE));
    await expect(args.onSave).toHaveBeenCalledTimes(1);
    const page = within(canvasElement.ownerDocument.body);
    await expect(await page.findByTestId('toast')).toHaveTextContent(
      'Population settings saved'
    );
    await expect(canvas.getByRole('button', SAVE)).toBeEnabled();
  },
};

/**
 * The first read has not finished: the form and Save wait for the saved
 * configuration, so nothing unknown can be saved.
 */
export const Loading: Story = {
  args: { ready: false, loading: true, canSave: false },
};

/**
 * The first read failed: nothing known can be saved over, so the form and
 * Save stay hidden and the retry reads again.
 */
export const Failed: Story = {
  args: { ready: false, failed: true, canSave: false },
};

/** A person who may view but not configure opens the settings link. */
export const Denied: Story = {
  args: {
    ready: false,
    canSave: false,
    denial: {
      icon: KeyRoundIcon,
      title: 'Not available',
      dataSet: {
        testid: 'synthetic-population-config-denied',
        reason: 'not_granted',
      },
    },
  },
};
