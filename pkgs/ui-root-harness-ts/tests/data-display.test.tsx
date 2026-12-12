import { describe, expect, mock, test } from 'bun:test';
import { AVATAR_SIZES, Avatar } from '@pkgs/ui-root-client-ts/avatar';
import { AvatarGroup } from '@pkgs/ui-root-client-ts/avatar-group';
import { AvatarHero } from '@pkgs/ui-root-client-ts/avatar-hero';
import { Badge } from '@pkgs/ui-root-client-ts/badge';
import { AutomationArt } from '@pkgs/ui-root-client-ts/illustration';
import { List, ListItem } from '@pkgs/ui-root-client-ts/list';
import { MenuList } from '@pkgs/ui-root-client-ts/menu-list';
import { MenuRow } from '@pkgs/ui-root-client-ts/menu-row';
import { MenuSection } from '@pkgs/ui-root-client-ts/menu-section';
import { PaginationControls } from '@pkgs/ui-root-client-ts/pagination-controls';
import { useRelativeTimeLabel } from '@pkgs/ui-root-client-ts/relative-time';
import { SoundIndicator } from '@pkgs/ui-root-client-ts/sound-indicator';
import {
  SpeakingAvatar,
  type SpeakingAvatarSpeechArgs,
} from '@pkgs/ui-root-client-ts/speaking-avatar';
import { StatusDot } from '@pkgs/ui-root-client-ts/status-dot';
import { SurfaceStackProvider } from '@pkgs/ui-root-client-ts/surface-stack';
import { fireEvent, screen } from '@solidjs/testing-library';
import { type Accessor, createSignal, flush } from 'solid-js';
import { cssOf, renderUi } from './render';

function byComponent(name: string): HTMLElement {
  const el = document.querySelector(`[data-component="${name}"]`);
  if (!(el instanceof HTMLElement)) throw new Error(`missing ${name}`);
  return el;
}

describe('Badge', () => {
  test('renders the label and its semantic tone', () => {
    renderUi(() => <Badge label="Beta" intent="success" tone="solid" />);
    const root = byComponent('Badge');
    expect(root).toHaveTextContent('Beta');
    expect(root).toHaveAttribute('data-intent', 'success');
    expect(root).toHaveAttribute('data-tone', 'solid');
    expect(root.className).toContain('badge');
  });

  test('sm size uses tighter padding than md', () => {
    renderUi(() => (
      <>
        <Badge label="a" size="sm" dataSet={{ component: 'BadgeSm' }} />
        <Badge label="b" size="md" dataSet={{ component: 'BadgeMd' }} />
      </>
    ));
    expect(byComponent('BadgeSm')).toHaveAttribute('data-size', 'sm');
    expect(byComponent('BadgeMd')).toHaveAttribute('data-size', 'md');
  });
});

describe('StatusDot', () => {
  test('is decorative without a label and an img with one', () => {
    renderUi(() => (
      <>
        <StatusDot status="online" dataSet={{ component: 'DotA' }} />
        <StatusDot
          status="offline"
          label="Offline"
          size="lg"
          dataSet={{ component: 'DotB' }}
        />
      </>
    ));
    const a = byComponent('DotA');
    expect(a).toHaveAttribute('aria-hidden', 'true');
    expect(a).toHaveAttribute('data-status', 'online');
    const b = byComponent('DotB');
    expect(b).toHaveAttribute('role', 'img');
    expect(b).toHaveAttribute('aria-label', 'Offline');
    expect(cssOf(b)).toContain('width:12px');
    expect(b).toHaveAttribute('data-status', 'offline');
  });
});

describe('Avatar', () => {
  test('names the avatar by alt and draws the uri as its face', () => {
    renderUi(() => <Avatar uri="https://x/y.png" alt="Ada" size="md" />);
    const root = byComponent('Avatar');
    expect(screen.getByRole('img', { name: 'Ada' })).toBe(root);
    const img = root.querySelector('img');
    expect(img).toHaveAttribute('src', 'https://x/y.png');
    expect(img).toHaveAttribute('alt', '');
    expect(cssOf(root)).toContain('width:40px');
    expect(root.className).toMatch(/(^|\s)border(\s|$)/);
    expect(root.className).toContain('rounded-full');
  });

  test('named sizes resolve to their token diameter; ring is optional', () => {
    renderUi(() => (
      <>
        <Avatar size="lg" dataSet={{ component: 'AvLg' }} />
        <Avatar size="xs" ring={false} dataSet={{ component: 'AvBare' }} />
      </>
    ));
    expect(cssOf(byComponent('AvLg'))).toContain(`width:${AVATAR_SIZES.lg}px`);
    const bare = byComponent('AvBare');
    expect(cssOf(bare)).toContain(`width:${AVATAR_SIZES.xs}px`);
    expect(bare.className).not.toMatch(/(^|\s)border(\s|$)/);
  });

  test('untinted initials wear the default amber plate, never the blue', () => {
    renderUi(() => (
      <Avatar initials="AB" dataSet={{ component: 'AvDefault' }} />
    ));
    const plate = byComponent('AvDefault');
    expect(plate).toHaveAttribute('data-default-plate', 'true');
    expect(cssOf(plate)).toContain(
      'background-color:var(--ui-color-avatar-bottom)'
    );
  });

  test('falls back to initials and inlines svg markup', () => {
    renderUi(() => (
      <>
        <Avatar initials="AB" dataSet={{ component: 'AvInitials' }} />
        <Avatar
          svg="<svg viewBox='0 0 1 1'><rect/></svg>"
          dataSet={{ component: 'AvSvg' }}
        />
      </>
    ));
    expect(byComponent('AvInitials')).toHaveTextContent('AB');
    const img = byComponent('AvSvg').querySelector('img');
    expect(img?.getAttribute('src')).toMatch(/^data:image\/svg\+xml/);
    expect(decodeURIComponent(img?.getAttribute('src') ?? '')).toContain(
      '<rect/>'
    );
  });
});

describe('Avatar placeholder', () => {
  test('nobody yet is a filled head and shoulders on the default plate', () => {
    renderUi(() => (
      <>
        <Avatar size="lg" dataSet={{ component: 'AvNobody' }} />
        <Avatar initials="AB" dataSet={{ component: 'AvSomebody' }} />
      </>
    ));
    const nobody = byComponent('AvNobody');
    expect(nobody).toHaveAttribute('data-placeholder', 'true');
    expect(nobody).toHaveAttribute('data-default-plate', 'true');
    expect(cssOf(nobody)).toContain(
      'background-color:var(--ui-color-avatar-bottom)'
    );
    const glyph = nobody.querySelector('svg');
    expect(glyph?.getAttribute('aria-hidden')).toBe('true');
    expect(glyph?.getAttribute('viewBox')).toBe('0 0 40 40');
    expect(glyph?.getAttribute('stroke')).toBeNull();
    expect(glyph?.querySelector('circle')).not.toBeNull();
    expect(byComponent('AvSomebody')).not.toHaveAttribute('data-placeholder');
  });
});

describe('AvatarGroup', () => {
  test('caps visible avatars and renders the overflow pill', () => {
    renderUi(() => (
      <AvatarGroup maxVisible={2} size="xs">
        <Avatar initials="A" />
        <Avatar initials="B" />
        <Avatar initials="C" />
        <Avatar initials="D" />
      </AvatarGroup>
    ));
    const root = byComponent('AvatarGroup');
    expect(root.querySelectorAll('[data-component="Avatar"]')).toHaveLength(2);
    expect(root).toHaveTextContent('+2');
  });

  // regression: avatar-group-overflow-count-clipped
  test('the overflow pill grows to hold a long count instead of clipping it', () => {
    renderUi(() => (
      <AvatarGroup maxVisible={1} size="xs">
        <Avatar initials="A" />
        <Avatar initials="B" />
        <Avatar initials="C" />
      </AvatarGroup>
    ));
    const pill = byComponent('AvatarGroup').querySelector('p')?.parentElement;
    expect(pill?.style.minWidth).not.toBe('');
    expect(pill?.style.width).toBe('');
  });

  test('becomes a button when onClick is provided', () => {
    const onClick = mock();
    renderUi(() => (
      <AvatarGroup onClick={onClick} aria-label="Members">
        <Avatar initials="A" />
      </AvatarGroup>
    ));
    const button = screen.getByRole('button', { name: 'Members' });
    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});

describe('AvatarHero', () => {
  test('renders the corner action as a 44px button', () => {
    const onClick = mock();
    renderUi(() => (
      <AvatarHero
        size="xl"
        action={{
          onClick,
          icon: <span>✎</span>,
          label: 'Edit avatar',
        }}
      >
        <Avatar initials="Z" size="xl" />
      </AvatarHero>
    ));
    const button = screen.getByRole('button', { name: 'Edit avatar' });
    expect(button.style.minWidth).toBe('44px');
    expect(button.style.minHeight).toBe('44px');
    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});

describe('SoundIndicator', () => {
  test('exposes state via role=status and switches glyphs', () => {
    const [state, setState] = createSignal<'idle' | 'playing' | 'muted'>(
      'idle'
    );
    renderUi(() => <SoundIndicator state={state()} />);
    const status = screen.getByRole('status', { name: 'Sound on' });
    const idleLabel = status.getAttribute('aria-label');
    setState('muted');
    flush();
    expect(status.getAttribute('aria-label')).not.toBe(idleLabel);
    setState('playing');
    flush();
    expect(status.querySelector('svg')).not.toBeNull();
  });
});

describe('SpeakingAvatar', () => {
  test('renders message bubble and hides mute toggle without a speaker', () => {
    renderUi(() => <SpeakingAvatar message="Your move" />);
    const root = byComponent('SpeakingAvatar');
    expect(root).toHaveTextContent('Your move');
    expect(root.querySelector('button')).toBeNull();
    const head = root.querySelector('img');
    expect(head?.getAttribute('src')).toMatch(/^data:image\/webp;base64,/);
    expect(head).toHaveAttribute('width', '64');
  });

  test('the opponent and coach both use robot artwork', () => {
    renderUi(() => (
      <>
        <AutomationArt dataSet={{ testid: 'robot-reference' }} />
        <Avatar kind="bot" />
        <SpeakingAvatar message="Your move" />
      </>
    ));
    const bot = screen.getByRole('img', { name: 'Bot' });
    const mark = screen.getByTestId('robot-reference').getAttribute('src');
    expect(bot.querySelector('img')).toHaveAttribute('src', mark);
    expect(byComponent('SpeakingAvatar').querySelector('img')).toHaveAttribute(
      'src',
      mark
    );
  });

  test('with a speaker, the head opens coach settings where the coach is muted', () => {
    const speaker = mock((args: Accessor<SpeakingAvatarSpeechArgs>) => ({
      isLoading: () => false,
      isSpeaking: () => args().enabled,
    }));
    renderUi(() => (
      <SurfaceStackProvider>
        <SpeakingAvatar message="Hi" speaker={speaker} />
      </SurfaceStackProvider>
    ));
    expect(speaker).toHaveBeenCalledTimes(1);
    const root = byComponent('SpeakingAvatar');
    expect(root).toHaveAttribute('data-speaking', 'false');
    expect(screen.getByRole('status', { name: 'Sound on' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Coach settings' }));
    flush();
    const mute = screen.getByRole('switch', { name: 'Mute coach' });
    expect(mute).toHaveAttribute('aria-checked', 'false');
    fireEvent.click(mute);
    flush();
    expect(mute).toHaveAttribute('aria-checked', 'true');
    expect(root).toHaveAttribute('data-muted', 'true');
    expect(screen.getByRole('status', { name: 'Sound off' })).toBeTruthy();
  });
});

describe('useRelativeTimeLabel', () => {
  test('buckets hours and days', () => {
    const [at, setAt] = createSignal(new Date(0).toISOString());
    const { clock } = renderUi(() => {
      const label = useRelativeTimeLabel(at);
      return <span data-testid="l">{label()}</span>;
    });
    clock.set(3 * 3_600_000);
    expect(screen.getByTestId('l')).toHaveTextContent('3h ago');
    setAt(new Date(0).toISOString());
    flush();
    clock.set(2 * 86_400_000);
    expect(screen.getByTestId('l')).toHaveTextContent('2d ago');
  });
});

describe('List / ListItem', () => {
  test('renders a ul with li items and separators', () => {
    renderUi(() => (
      <List separator>
        <ListItem title="One" />
        <ListItem title="Two" subtitle="second" />
      </List>
    ));
    const list = screen.getByRole('list');
    expect(list.tagName).toBe('UL');
    expect(list.querySelectorAll('li')).toHaveLength(2);
    expect(list).toHaveTextContent('second');
  });

  test('interactive items are buttons and report selection', () => {
    const onClick = mock();
    renderUi(() => (
      <List>
        <ListItem title="Pick" onClick={onClick} selected />
      </List>
    ));
    const button = screen.getByRole('button', { name: /Pick/ });
    expect(button).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});

describe('MenuRow / MenuList / MenuSection', () => {
  test('settings rows are native buttons inside a group with a chevron', () => {
    const onClick = mock();
    renderUi(() => (
      <MenuSection title="Account" footer="Manage your account">
        <MenuRow title="Profile" onClick={onClick} />
        <MenuRow title="Static" value="v1" />
      </MenuSection>
    ));
    const menu = screen.getByRole('group');
    const item = screen.getByRole('button', { name: /Profile/ });
    expect(menu.contains(item)).toBe(true);
    expect(item.querySelector('svg')).not.toBeNull();
    const body = item.firstElementChild;
    if (!(body instanceof HTMLElement)) throw new Error('missing body');
    expect(body.className).toMatch(/\bmin-h-13\b/);
    expect(body.className).toMatch(/\bpl-4\b/);
    const column = body.querySelector('.panelRule');
    expect(column?.className).toMatch(/\bpr-4\b/);
    fireEvent.click(item);
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(screen.queryAllByRole('button')).toHaveLength(1);
    expect(menu).toHaveTextContent('v1');
    expect(screen.getByText('Manage your account')).toBeInTheDocument();
  });

  test('a selected choice row exposes aria-current and ends in a check', () => {
    renderUi(() => (
      <MenuList>
        <MenuRow title="Now" onClick={() => {}} selected hideChevron />
        <MenuRow title="Later" onClick={() => {}} hideChevron />
      </MenuList>
    ));
    const picked = screen.getByRole('button', { name: 'Now' });
    const other = screen.getByRole('button', { name: 'Later' });
    expect(picked).toHaveAttribute('aria-current', 'true');
    expect(picked.querySelectorAll('svg').length).toBe(1);
    expect(other).not.toHaveAttribute('aria-current');
    expect(other.querySelectorAll('svg').length).toBe(0);
  });
});

describe('PaginationControls', () => {
  test('page buttons carry aria-current and nav buttons clamp', () => {
    const onPageChange = mock();
    renderUi(() => (
      <PaginationControls
        pageIndex={0}
        pageCount={3}
        onPageChange={onPageChange}
      />
    ));
    const current = screen.getByRole('button', { current: 'page' });
    expect(current).toHaveTextContent('1');
    expect(cssOf(current)).toMatch(/min-width:44px/);
    expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(onPageChange).toHaveBeenCalledWith(1);
    fireEvent.click(screen.getByRole('button', { name: /3/ }));
    expect(onPageChange).toHaveBeenCalledWith(2);
  });

  // regression: pagination-controls-overflow-phone-width
  test('the strip wraps instead of running past the edge of a phone', () => {
    renderUi(() => (
      <PaginationControls
        pageIndex={5}
        pageCount={12}
        onPageChange={() => undefined}
      />
    ));
    expect(byComponent('PaginationControls').className).toContain('flex-wrap');
  });
});

// regression: ui-settings-list-command-menu-semantics
test('settings groups accept links, static details, and native actions', () => {
  const view = renderUi(() => (
    <MenuSection title="Preferences">
      <MenuRow title="Profile" href="#menu-row" />
      <MenuRow title="Version" value="v1" />
      <MenuRow title="Appearance" onClick={() => undefined} />
    </MenuSection>
  ));
  expect(
    view
      .getByRole('group')
      .contains(view.getByRole('link', { name: 'Profile' }))
  ).toBe(true);
  expect(view.getByRole('button', { name: 'Appearance' })).toBeInTheDocument();
  expect(view.queryByRole('menu')).toBeNull();
  expect(view.queryByRole('menuitem')).toBeNull();
  view.unmount();
});
