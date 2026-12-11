import { PROFILE_BIO_MAX_LENGTH } from '@libs/profile-shared-ts/social-types';
import { outlastLoadingDelay } from '@pkgs/ui-root-client-ts/story-time';
import { expect, fn, userEvent, within } from 'storybook/test';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import {
  type ProfileDetailsDraft,
  ProfileDetailsScreenView,
} from './profile-details-screen-view';

const EMPTY: ProfileDetailsDraft = {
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

const FILLED: ProfileDetailsDraft = {
  displayName: 'Avery Chen',
  bio: 'Weekend chess player, always up for a quick game of connect four.',
  streetAddress: '1200 SE Morrison St',
  city: 'Portland',
  region: 'Oregon',
  postalCode: '97214',
  country: 'United States',
  timezone: 'America/Los_Angeles',
  latMicros: null,
  lngMicros: null,
  playStyle: 'social',
  gamesCsv: 'Chess, Connect four',
  interestsCsv: 'blitz, puzzles',
  languagesCsv: 'English, Spanish',
};

const never = () => fn(() => new Promise<void>(() => undefined));

const meta = {
  id: 'screens-profile-details',
  title: 'Screens/Profile/About & location',
  component: ProfileDetailsScreenView,
  tags: ['autodocs'],
  parameters: {
    appRouter: true,
    controls: { exclude: ['draft'] },
  },
  args: {
    draft: FILLED,
    geolocationSupported: true,
    onPatch: fn(),
    onCaptureLocation: fn(() => Promise.resolve()),
    onSave: fn(() => Promise.resolve()),
  },
} satisfies Meta<typeof ProfileDetailsScreenView>;
export default meta;
type Story = StoryObj<typeof meta>;

/**
 * The person's saved details: name, bio and languages; address, region and
 * timezone (street and postal code marked private); play style, favorite
 * games and interests; and Save details at the end.
 */
export const Filled: Story = {};

/** Nothing saved yet (or still loading): every field shows its example placeholder. */
export const Empty: Story = { args: { draft: EMPTY } };

/** Coordinates were captured: Clear coordinates appears beside Use current location. */
export const WithCoordinates: Story = {
  args: {
    draft: { ...FILLED, latMicros: 45_517_000, lngMicros: -122_650_000 },
  },
};

/** The longest bio and many games and interests stay inside their fields. */
export const LongContent: Story = {
  args: {
    draft: {
      ...FILLED,
      displayName: 'Avery Alexandra Chen-Montgomery',
      bio: 'Weekend chess player and weeknight puzzle solver who loves a long endgame and teaching newcomers. '
        .repeat(4)
        .slice(0, PROFILE_BIO_MAX_LENGTH),
      city: 'Saint-Jean-sur-Richelieu',
      region: 'Quebec',
      country: 'Canada',
      timezone: 'America/Toronto',
      gamesCsv:
        'Chess, Connect four, Hearts, Word tiles, Battleship, Light cycles, Box pusher',
      interestsCsv:
        'blitz, rapid, endgames, puzzles, weekend tournaments, teaching, co-op runs',
      languagesCsv: 'English, French, Spanish, Portuguese',
    },
  },
};

/** Use current location is asking the device where it is. */
export const DetectingLocation: Story = {
  args: { onCaptureLocation: never() },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      await canvas.findByRole('button', { name: 'Use current location' })
    );
    outlastLoadingDelay(canvasElement);
    await expect(
      await canvas.findByRole('button', { name: 'Detecting location…' })
    ).toBeVisible();
  },
};

/** The device answered: a toast says the coordinates are kept private. */
export const LocationCaptured: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      await canvas.findByRole('button', { name: 'Use current location' })
    );
    await expect(args.onCaptureLocation).toHaveBeenCalledOnce();
    await expect(
      await within(canvasElement.ownerDocument.body).findByText(
        'Coordinates captured privately for nearby recommendations.'
      )
    ).toBeVisible();
  },
};

/** The browser refused the location: the toast points at its permissions. */
export const LocationDenied: Story = {
  args: {
    onCaptureLocation: fn(() => Promise.reject(new Error('denied'))),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      await canvas.findByRole('button', { name: 'Use current location' })
    );
    await expect(
      await within(canvasElement.ownerDocument.body).findByText(
        'Could not access your location. Check browser permissions.'
      )
    ).toBeVisible();
  },
};

/** A device that cannot tell where it is says so. */
export const LocationUnsupported: Story = {
  args: {
    geolocationSupported: false,
    onCaptureLocation: fn(() => Promise.reject(new Error('no geolocation'))),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      await canvas.findByRole('button', { name: 'Use current location' })
    );
    await expect(
      await within(canvasElement.ownerDocument.body).findByText(
        'Geolocation is not supported on this device.'
      )
    ).toBeVisible();
  },
};

/** Save details is in flight. */
export const Saving: Story = {
  args: { onSave: never() },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      await canvas.findByRole('button', { name: 'Save details' })
    );
    outlastLoadingDelay(canvasElement);
    await expect(
      await canvas.findByRole('button', { name: 'Saving…' })
    ).toBeVisible();
  },
};

/** The details saved: a toast confirms it. */
export const Saved: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      await canvas.findByRole('button', { name: 'Save details' })
    );
    await expect(args.onSave).toHaveBeenCalledOnce();
    await expect(
      await within(canvasElement.ownerDocument.body).findByText(
        'Profile details saved'
      )
    ).toBeVisible();
  },
};

/** The save failed: an error toast offers to try again, and the draft is kept. */
export const SaveFailed: Story = {
  args: { onSave: fn(() => Promise.reject(new Error('offline'))) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      await canvas.findByRole('button', { name: 'Save details' })
    );
    await expect(
      await within(canvasElement.ownerDocument.body).findByText(
        "Couldn't save your details"
      )
    ).toBeVisible();
  },
};
