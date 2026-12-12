import { expect, test } from 'bun:test';
import { SpeakingAvatar } from '@pkgs/ui-root-client-ts/speaking-avatar';
import { screen } from '@solidjs/testing-library';
import { renderUi } from './render';

const SILENT = () => ({ isLoading: () => false, isSpeaking: () => false });

// regression: coach-mute-badge-covers-face
test("the coach's sound badge covers at most half the head's edge", () => {
  renderUi(() => <SpeakingAvatar message="Your move" speaker={SILENT} />, {
    width: 414,
    height: 714,
  });
  const head = screen.getByRole('button', { name: 'Coach settings' });
  const art = head.querySelector('img');
  const badge = head.querySelector<HTMLElement>(
    '[data-component="SoundIndicator"]'
  );
  const icon = badge?.querySelector('svg');
  expect(art).not.toBeNull();
  expect(badge).not.toBeNull();
  expect(icon).not.toBeNull();
  const badgeEdge =
    Number(icon?.getAttribute('width')) +
    2 * Number.parseFloat(badge?.style.padding ?? 'NaN');
  expect(badgeEdge).toBeLessThanOrEqual(Number(art?.getAttribute('width')) / 2);
});
