import { describe, expect, test } from 'bun:test';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import {
  createPolicedCuePort,
  UI_SOUND_THEME,
} from '@pkgs/design-system-client-ts/ui-sound-theme';
import { createRecordingHaptics } from '@pkgs/device-shared-ts/haptics';
import { isSoundId } from '@pkgs/sounds-shared-ts/sound-id';
import { soundAssetUrls } from '@pkgs/sounds-shared-ts/sound-urls';
import type { UiCue } from '@pkgs/ui-root-client-ts/theme-context';
import { UI_CUES } from '@pkgs/ui-root-client-ts/theme-context';
import {
  cuePlaybackVolume,
  OUTCOME_QUIET_MS,
  quietMsAfter,
  TICK_QUIET_MS,
} from '@pkgs/ui-root-client-ts/ui-cue-policy';

function playedThrough() {
  const { clock } = createHarnessClock();
  const heard: string[] = [];
  const haptics = createRecordingHaptics();
  const cue = createPolicedCuePort(
    (sound) => heard.push(sound),
    clock,
    haptics
  );
  return {
    heard,
    haptics,
    cue,
    advance: (ms: number) => clock.advance(ms),
    settle: () => Promise.resolve(),
  };
}

const ASSET_URLS: Readonly<Record<string, string>> = soundAssetUrls;

describe('the sound theme', () => {
  test('every cue of the design system has a sound that exists', () => {
    expect(Object.keys(UI_SOUND_THEME).sort()).toEqual([...UI_CUES].sort());
    for (const cue of UI_CUES) {
      const sound = UI_SOUND_THEME[cue];
      expect(isSoundId(sound)).toBe(true);
      expect(ASSET_URLS[sound]).toBeString();
    }
  });

  test('press cues are told apart by weight', () => {
    const sounds = new Set([
      UI_SOUND_THEME.press,
      UI_SOUND_THEME['press-primary'],
      UI_SOUND_THEME['press-secondary'],
      UI_SOUND_THEME['press-destructive'],
    ]);
    expect(sounds.size).toBe(4);
  });
});

describe('the moments around the person', () => {
  const MOMENTS = [
    'notification',
    'connection-lost',
    'connection-restored',
    'space-person-joined',
    'space-person-left',
    'friend-online',
    'friend-offline',
  ] as const satisfies readonly UiCue[];

  test('each has a sound of its own, told apart from the person own outcomes', () => {
    const sounds = new Set(MOMENTS.map((cue) => UI_SOUND_THEME[cue]));
    expect(sounds.size).toBe(MOMENTS.length);
    for (const own of ['space-joined', 'space-left', 'success'] as const)
      expect(sounds.has(UI_SOUND_THEME[own])).toBe(false);
  });

  test('plays once per outcome window like every other outcome', () => {
    for (const cue of MOMENTS) expect(quietMsAfter(cue)).toBe(OUTCOME_QUIET_MS);
    expect(quietMsAfter('validation-error')).toBe(OUTCOME_QUIET_MS);
    expect(quietMsAfter('validation-success')).toBe(OUTCOME_QUIET_MS);
  });
});

describe('people coming and going in a space', () => {
  test('are felt as well as heard, once per outcome window', async () => {
    for (const cue of ['space-person-joined', 'space-person-left'] as const) {
      const { heard, haptics, cue: play, settle } = playedThrough();
      play(cue);
      play(cue);
      await settle();
      expect(heard).toEqual([UI_SOUND_THEME[cue]]);
      expect(haptics.calls).toEqual(['selection']);
    }
  });
});

describe('the cue policy on a virtual clock', () => {
  test('plays the sound the theme gives the cue and matching haptic pulse', async () => {
    const { heard, haptics, cue, settle } = playedThrough();
    cue('success');
    await settle();
    expect(heard).toEqual([UI_SOUND_THEME.success]);
    expect(haptics.calls).toEqual(['success']);
  });

  test('drops a repeat of the same cue inside its quiet time and plays it after', async () => {
    const { heard, cue, advance, settle } = playedThrough();
    cue('press');
    advance(quietMsAfter('press') - 1);
    cue('press');
    await settle();
    expect(heard).toHaveLength(1);
    advance(1);
    cue('press');
    await settle();
    expect(heard).toHaveLength(2);
  });

  test('keeps slider ticks sparser than presses', async () => {
    const { heard, cue, advance, settle } = playedThrough();
    cue('tick');
    advance(TICK_QUIET_MS - 1);
    cue('tick');
    await settle();
    expect(heard).toHaveLength(1);
    advance(1);
    cue('tick');
    await settle();
    expect(heard).toHaveLength(2);
    expect(TICK_QUIET_MS).toBeGreaterThan(quietMsAfter('press'));
  });

  test('plays an outcome once however many layers announce it', async () => {
    const { heard, cue, advance, settle } = playedThrough();
    cue('error');
    cue('error');
    advance(OUTCOME_QUIET_MS - 1);
    cue('error');
    await settle();
    expect(heard).toHaveLength(1);
    advance(1);
    cue('error');
    await settle();
    expect(heard).toHaveLength(2);
  });
});

describe('one gesture, one sound', () => {
  test('a press that opens a dialog is heard as the dialog opening, not both', async () => {
    const { heard, cue, settle } = playedThrough();
    cue('press-primary');
    cue('modal-open');
    await settle();
    expect(heard).toEqual([UI_SOUND_THEME['modal-open']]);
  });

  test('the heavier cue wins whichever came first', async () => {
    const { heard, cue, settle } = playedThrough();
    cue('success');
    cue('press');
    await settle();
    expect(heard).toEqual([UI_SOUND_THEME.success]);
  });

  test('cues of one weight keep the first, so a gesture never speaks twice', async () => {
    const { heard, cue, settle } = playedThrough();
    cue('tab');
    cue('toggle-on');
    await settle();
    expect(heard).toEqual([UI_SOUND_THEME.tab]);
  });

  test('cues in separate gestures each sound', async () => {
    const { heard, cue, advance, settle } = playedThrough();
    cue('press-primary');
    await settle();
    advance(400);
    cue('success');
    await settle();
    expect(heard).toEqual([
      UI_SOUND_THEME['press-primary'],
      UI_SOUND_THEME.success,
    ]);
  });

  test('a gesture that makes no sound settles to nothing', async () => {
    const { heard, settle } = playedThrough();
    await settle();
    expect(heard).toEqual([]);
  });
});

const NAVIGATION_AND_CHROME: readonly UiCue[] = [
  'tab',
  'forward',
  'back',
  'page-forward',
  'page-back',
  'modal-open',
  'modal-close',
  'menu-open',
  'expand',
  'collapse',
  'picker-open',
  'cancel',
];

const ROUTINE_CONTROLS: readonly UiCue[] = [
  'press',
  'press-secondary',
  'pick',
  'choose',
  'picker-select',
  'tick',
  'commit',
  'step-up',
  'step-down',
];

const COMMON_OUTCOMES: readonly UiCue[] = [
  'space-joined',
  'space-left',
  'success',
  'copy',
];

const CELEBRATIONS_AND_ALERTS: readonly UiCue[] = [
  'error',
  'warning',
  'friend-request-accepted',
  'notification',
  'connection-lost',
  'connection-restored',
];

describe('loudness hierarchy', () => {
  test('every cue has a positive playback volume within (0, 1]', () => {
    for (const cue of UI_CUES) {
      const volume = cuePlaybackVolume(cue);
      expect(volume).toBeGreaterThan(0);
      expect(volume).toBeLessThanOrEqual(1);
    }
  });

  test('navigation and chrome transitions stay whisper-quiet compared to primary presses and alerts', () => {
    const primary = cuePlaybackVolume('press-primary');
    const alert = cuePlaybackVolume('warning');
    for (const cue of NAVIGATION_AND_CHROME) {
      expect(cuePlaybackVolume(cue)).toBeLessThanOrEqual(0.2);
      expect(cuePlaybackVolume(cue)).toBeLessThan(primary / 2);
      expect(cuePlaybackVolume(cue)).toBeLessThan(alert / 4);
    }
  });

  test('routine non-mutating controls stay quieter than deliberate primary presses', () => {
    const primary = cuePlaybackVolume('press-primary');
    for (const cue of ROUTINE_CONTROLS) {
      expect(cuePlaybackVolume(cue)).toBeLessThan(primary);
    }
  });

  test('common everyday outcomes stay restrained below alerts and celebrations', () => {
    const primary = cuePlaybackVolume('press-primary');
    const celebration = cuePlaybackVolume('friend-request-accepted');
    for (const cue of COMMON_OUTCOMES) {
      expect(cuePlaybackVolume(cue)).toBeGreaterThan(primary);
      expect(cuePlaybackVolume(cue)).toBeLessThan(celebration * 0.6);
    }
    for (const cue of CELEBRATIONS_AND_ALERTS) {
      expect(cuePlaybackVolume(cue)).toBeGreaterThanOrEqual(0.9);
    }
  });
});
