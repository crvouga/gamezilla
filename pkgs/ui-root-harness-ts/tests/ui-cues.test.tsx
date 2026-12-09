import { describe, expect, test } from 'bun:test';
import { BackIconButton } from '@pkgs/ui-root-client-ts/back-icon-button';
import { BottomTabBar } from '@pkgs/ui-root-client-ts/bottom-tab-bar';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { Checkbox } from '@pkgs/ui-root-client-ts/checkbox';
import { Chip } from '@pkgs/ui-root-client-ts/chip';
import { ChipGroup } from '@pkgs/ui-root-client-ts/chip-group';
import { CloseIconButton } from '@pkgs/ui-root-client-ts/close-icon-button';
import { Collapsible } from '@pkgs/ui-root-client-ts/collapsible';
import { ConfirmationModal } from '@pkgs/ui-root-client-ts/confirmation-modal';
import { DisclosureCard } from '@pkgs/ui-root-client-ts/disclosure-card';
import { FloatingActionButton } from '@pkgs/ui-root-client-ts/floating-action-button';
import { IconButton } from '@pkgs/ui-root-client-ts/icon-button';
import { HouseIcon, PlusIcon, SearchIcon } from '@pkgs/ui-root-client-ts/icons';
import { MainMenuItemRow } from '@pkgs/ui-root-client-ts/main-menu-item-row';
import { MenuRow } from '@pkgs/ui-root-client-ts/menu-row';
import { Notice } from '@pkgs/ui-root-client-ts/notice';
import { NumberStepper } from '@pkgs/ui-root-client-ts/number-stepper';
import { OverflowMenuButton } from '@pkgs/ui-root-client-ts/overflow-menu-button';
import { PaginationControls } from '@pkgs/ui-root-client-ts/pagination-controls';
import { Pressable } from '@pkgs/ui-root-client-ts/pressable';
import { Radio, RadioGroup } from '@pkgs/ui-root-client-ts/radio-group';
import { RangeControl } from '@pkgs/ui-root-client-ts/range-control';
import { SegmentedControl } from '@pkgs/ui-root-client-ts/segmented-control';
import { Select } from '@pkgs/ui-root-client-ts/select';
import { SurfaceStackProvider } from '@pkgs/ui-root-client-ts/surface-stack';
import { Switch } from '@pkgs/ui-root-client-ts/switch';
import { Tabs } from '@pkgs/ui-root-client-ts/tabs';
import type { UiCue } from '@pkgs/ui-root-client-ts/theme-context';
import { UiCueProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { ToastStack } from '@pkgs/ui-root-client-ts/toast-stack';
import { ToastProvider, useToast } from '@pkgs/ui-root-client-ts/toaster';
import { fireEvent, screen } from '@solidjs/testing-library';
import type { JSX } from '@solidjs/web';
import { flush, onSettled } from 'solid-js';
import { renderUi } from './render';

type Scenario = {
  readonly name: string;
  readonly ui: () => JSX.Element;
  readonly act: () => void;
  readonly cues: readonly UiCue[];
};

const noop = (): void => {};

/** A failure toast that offers Try again, as a mutation button raises it. */
function FailedToast(): JSX.Element {
  const toast = useToast();
  onSettled(() =>
    toast.error('Could not save', { cue: 'none', retry: { onClick: noop } })
  );
  return null;
}

function press(name: string | RegExp): () => void {
  return () => fireEvent.click(screen.getByRole('button', { name }));
}

const SCENARIOS: readonly Scenario[] = [
  {
    name: 'a primary button',
    ui: () => <Button title="Save" onClick={noop} />,
    act: press('Save'),
    cues: ['press-primary'],
  },
  {
    name: 'a neutral button',
    ui: () => <Button title="Later" intent="neutral" onClick={noop} />,
    act: press('Later'),
    cues: ['press-secondary'],
  },
  {
    name: 'a danger button',
    ui: () => <Button title="Delete" intent="danger" onClick={noop} />,
    act: press('Delete'),
    cues: ['press-destructive'],
  },
  {
    name: 'a quiet ghost button',
    ui: () => (
      <Button title="Skip" intent="neutral" variant="ghost" onClick={noop} />
    ),
    act: press('Skip'),
    cues: ['press'],
  },
  {
    name: 'a button that names its own cue',
    ui: () => <Button title="Join" cue="space-joined" onClick={noop} />,
    act: press('Join'),
    cues: ['space-joined'],
  },
  {
    name: 'a button that is silent on purpose',
    ui: () => <Button title="Quiet" cue="none" onClick={noop} />,
    act: press('Quiet'),
    cues: [],
  },
  {
    name: 'a locked button says what is missing',
    ui: () => <Button title="Publish" locked onClick={noop} />,
    act: press('Publish'),
    cues: ['warning'],
  },
  {
    name: 'a failed toast retries',
    ui: () => (
      <ToastProvider>
        <FailedToast />
      </ToastProvider>
    ),
    act: press('Try again'),
    cues: ['retry'],
  },
  {
    name: 'a disabled button',
    ui: () => <Button title="Off" disabled onClick={noop} />,
    act: press('Off'),
    cues: [],
  },
  {
    name: 'an icon button',
    ui: () => (
      <IconButton label="Add" onClick={noop}>
        <PlusIcon />
      </IconButton>
    ),
    act: press('Add'),
    cues: ['press-secondary'],
  },
  {
    name: 'a back button',
    ui: () => <BackIconButton onClick={noop} />,
    act: press('Back'),
    cues: ['back'],
  },
  {
    name: 'a close button leaves the sound to what closes',
    ui: () => <CloseIconButton onClick={noop} />,
    act: press('Close'),
    cues: [],
  },
  {
    name: 'a floating action button',
    ui: () => <FloatingActionButton aria-label="Add" onClick={noop} />,
    act: press('Add'),
    cues: ['press-primary'],
  },
  {
    name: 'a pressable card',
    ui: () => (
      <Pressable aria-label="Card" onPress={noop}>
        {'Card'}
      </Pressable>
    ),
    act: press('Card'),
    cues: ['press'],
  },
  {
    name: 'a menu row',
    ui: () => <MenuRow title="Profile" onClick={noop} />,
    act: press('Profile'),
    cues: ['press'],
  },
  {
    name: 'a closed disclosure menu row',
    ui: () => <MenuRow title="Details" expanded={false} onClick={noop} />,
    act: press('Details'),
    cues: ['expand'],
  },
  {
    name: 'an open disclosure menu row',
    ui: () => <MenuRow title="Details" expanded onClick={noop} />,
    act: press('Details'),
    cues: ['collapse'],
  },
  {
    name: 'a destructive menu row',
    ui: () => <MenuRow title="Leave" tone="destructive" onClick={noop} />,
    act: press('Leave'),
    cues: ['press-destructive'],
  },
  {
    name: 'a main menu item',
    ui: () => (
      <MainMenuItemRow item={{ key: 'games', title: 'Games', onClick: noop }} />
    ),
    act: press('Games'),
    cues: ['forward'],
  },
  {
    name: 'a bottom tab that is not current',
    ui: () => (
      <BottomTabBar
        aria-label="Main"
        items={[
          { id: 'home', label: 'Home', icon: HouseIcon, current: true },
          { id: 'find', label: 'Find', icon: SearchIcon, current: false },
        ]}
      />
    ),
    act: press('Find'),
    cues: ['tab'],
  },
  {
    name: 'the bottom tab already current',
    ui: () => (
      <BottomTabBar
        aria-label="Main"
        items={[
          { id: 'home', label: 'Home', icon: HouseIcon, current: true },
          { id: 'find', label: 'Find', icon: SearchIcon, current: false },
        ]}
      />
    ),
    act: press('Home'),
    cues: [],
  },
  {
    name: 'a tab',
    ui: () => (
      <Tabs
        aria-label="Profile"
        items={[
          { value: 'games', label: 'Games' },
          { value: 'friends', label: 'Friends' },
        ]}
      >
        {(value) => value}
      </Tabs>
    ),
    act: () => fireEvent.click(screen.getByRole('tab', { name: 'Friends' })),
    cues: ['tab'],
  },
  {
    name: 'a segmented control',
    ui: () => (
      <SegmentedControl
        aria-label="Mode"
        selected="one"
        onSelect={noop}
        segments={[
          { key: 'one', label: 'One' },
          { key: 'two', label: 'Two' },
        ]}
      />
    ),
    act: () => fireEvent.click(screen.getByRole('radio', { name: 'Two' })),
    cues: ['pick'],
  },
  {
    name: 'a chip',
    ui: () => <Chip label="Rated" onClick={noop} />,
    act: press('Rated'),
    cues: ['pick'],
  },
  {
    name: 'a single choice chip group',
    ui: () => (
      <ChipGroup
        aria-label="Game"
        selected="chess"
        onSelect={noop}
        options={[
          { key: 'chess', label: 'Chess' },
          { key: 'go', label: 'Go' },
        ]}
      />
    ),
    act: () => fireEvent.click(screen.getByRole('radio', { name: 'Go' })),
    cues: ['choose'],
  },
  {
    name: 'a switch turned on',
    ui: () => <Switch value={false} aria-label="Sounds" onValueChange={noop} />,
    act: () => fireEvent.click(screen.getByRole('switch', { name: 'Sounds' })),
    cues: ['toggle-on'],
  },
  {
    name: 'a switch turned off',
    ui: () => <Switch value aria-label="Sounds" onValueChange={noop} />,
    act: () => fireEvent.click(screen.getByRole('switch', { name: 'Sounds' })),
    cues: ['toggle-off'],
  },
  {
    name: 'a checkbox checked',
    ui: () => <Checkbox checked={false} aria-label="Agree" onToggle={noop} />,
    act: () => fireEvent.click(screen.getByRole('checkbox', { name: 'Agree' })),
    cues: ['check-on'],
  },
  {
    name: 'a checkbox cleared',
    ui: () => <Checkbox checked aria-label="Agree" onToggle={noop} />,
    act: () => fireEvent.click(screen.getByRole('checkbox', { name: 'Agree' })),
    cues: ['check-off'],
  },
  {
    name: 'a radio choice',
    ui: () => (
      <RadioGroup value="a" aria-label="Pick" onValueChange={noop}>
        <Radio value="a" label="Alpha" />
        <Radio value="b" label="Beta" />
      </RadioGroup>
    ),
    act: () => fireEvent.click(screen.getByRole('radio', { name: 'Beta' })),
    cues: ['choose'],
  },
  {
    name: 'a stepper increase',
    ui: () => (
      <NumberStepper
        label="Players"
        value={2}
        min={1}
        max={4}
        onChange={noop}
      />
    ),
    act: press('Increase Players'),
    cues: ['step-up'],
  },
  {
    name: 'a stepper decrease',
    ui: () => (
      <NumberStepper
        label="Players"
        value={3}
        min={1}
        max={4}
        onChange={noop}
      />
    ),
    act: press('Decrease Players'),
    cues: ['step-down'],
  },
  {
    name: 'a slider drag and release',
    ui: () => (
      <RangeControl label="Volume" min={0} max={10} value={3} onInput={noop} />
    ),
    act: () => {
      const slider = screen.getByRole('slider', { name: 'Volume' });
      fireEvent.input(slider, { target: { value: '5' } });
      fireEvent.change(slider);
    },
    cues: ['tick', 'commit'],
  },
  {
    name: 'a picker opening and choosing',
    ui: () => (
      <SurfaceStackProvider>
        <Select
          label="Fruit"
          value="apple"
          onValueChange={noop}
          options={[
            { value: 'apple', label: 'Apple' },
            { value: 'banana', label: 'Banana' },
          ]}
        />
      </SurfaceStackProvider>
    ),
    act: () => {
      fireEvent.click(screen.getByRole('button', { name: 'Fruit' }));
      fireEvent.click(screen.getByRole('option', { name: 'Banana' }));
    },
    cues: ['picker-open', 'picker-select'],
  },
  {
    name: 'a collapsible opening',
    ui: () => <Collapsible title="More">{'details'}</Collapsible>,
    act: press('More'),
    cues: ['expand'],
  },
  {
    name: 'a disclosure card opening then closing',
    ui: () => (
      <DisclosureCard title="Rules" toggleTestId="rules">
        {'details'}
      </DisclosureCard>
    ),
    act: () => {
      press('Rules')();
      press('Rules')();
    },
    cues: ['expand', 'collapse'],
  },
  {
    name: 'a page forward then back',
    ui: () => (
      <PaginationControls pageIndex={1} pageCount={3} onPageChange={noop} />
    ),
    act: () => {
      press('Next')();
      press('Previous')();
    },
    cues: ['page-forward', 'page-back'],
  },
  {
    name: 'a menu opening and an item picked',
    ui: () => (
      <SurfaceStackProvider>
        <OverflowMenuButton
          aria-label="More"
          actions={[{ id: 'a', label: 'Alpha', onClick: noop }]}
        />
      </SurfaceStackProvider>
    ),
    act: () => {
      press('More')();
      fireEvent.click(screen.getByRole('menuitem', { name: 'Alpha' }));
    },
    cues: ['menu-open', 'pick'],
  },
  {
    name: 'a menu action that names its own moment',
    ui: () => (
      <SurfaceStackProvider>
        <OverflowMenuButton
          aria-label="More"
          actions={[
            { id: 'a', label: 'Archive', onClick: noop, cue: 'archive' },
          ]}
        />
      </SurfaceStackProvider>
    ),
    act: () => {
      press('More')();
      fireEvent.click(screen.getByRole('menuitem', { name: 'Archive' }));
    },
    cues: ['menu-open', 'archive'],
  },
  {
    name: 'a confirmation opening, confirming and cancelling',
    ui: () => (
      <SurfaceStackProvider>
        <ConfirmationModal
          visible
          title="Leave?"
          message="Sure?"
          onConfirm={noop}
          onCancel={noop}
        />
      </SurfaceStackProvider>
    ),
    act: () => {
      press('Confirm')();
      press('Cancel')();
    },
    cues: ['modal-open', 'confirm', 'cancel'],
  },
  {
    name: 'an error notice inside a toast stack',
    ui: () => (
      <ToastStack>
        <Notice tone="error">{'It broke'}</Notice>
      </ToastStack>
    ),
    act: flush,
    cues: ['error'],
  },
  {
    name: 'a notice that is part of the page',
    ui: () => <Notice tone="error">{'It broke'}</Notice>,
    act: flush,
    cues: [],
  },
];

function recordingPort(): {
  readonly cues: UiCue[];
  readonly port: (cue: UiCue) => void;
} {
  const cues: UiCue[] = [];
  return { cues, port: (cue) => cues.push(cue) };
}

describe('the design system names what just happened', () => {
  for (const scenario of SCENARIOS) {
    test(`${scenario.name} plays ${scenario.cues.join(', ') || 'nothing'}`, () => {
      const heard = recordingPort();
      renderUi(() => (
        <UiCueProvider value={heard.port}>{scenario.ui()}</UiCueProvider>
      ));
      flush();
      scenario.act();
      flush();
      expect(heard.cues).toEqual([...scenario.cues]);
    });

    test(`${scenario.name} stays silent and working without a sound theme`, () => {
      renderUi(scenario.ui);
      flush();
      expect(() => {
        scenario.act();
        flush();
      }).not.toThrow();
    });
  }

  test('the scenarios cover pressing, choosing, adjusting, opening and notifying', () => {
    const covered = new Set(SCENARIOS.flatMap((scenario) => scenario.cues));
    for (const cue of [
      'press-primary',
      'tab',
      'toggle-on',
      'check-on',
      'step-up',
      'tick',
      'commit',
      'picker-select',
      'expand',
      'page-forward',
      'menu-open',
      'modal-open',
      'error',
    ] satisfies UiCue[])
      expect(covered.has(cue)).toBe(true);
  });
});
