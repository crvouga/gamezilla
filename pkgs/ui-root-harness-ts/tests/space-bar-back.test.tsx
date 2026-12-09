import { expect, mock, test } from 'bun:test';
import { SpaceShell } from '@pkgs/space-ui-client-ts/space-shell';
import { AppFrameChromeProvider } from '@pkgs/ui-root-client-ts/app-frame-chrome';
import { WifiOffIcon } from '@pkgs/ui-root-client-ts/icons';
import { StatusIconSlot } from '@pkgs/ui-root-client-ts/status-icon-slot';
import { fireEvent, within } from '@solidjs/testing-library';
import { renderUi } from './render';

const role = 'host' as const;

function mountBar(width: number, onBack: () => void) {
  return renderUi(
    () => (
      <AppFrameChromeProvider
        globalStatus={
          <StatusIconSlot shown={false} icon={WifiOffIcon} label="Offline" />
        }
        notifications={<button type="button">{'Notifications'}</button>}
      >
        <SpaceShell
          spaceName="Game night"
          title="Pick a game"
          role={role}
          onBack={onBack}
          onMembers={mock()}
          onSettings={mock()}
          onStop={mock()}
          onMinimize={mock()}
        >
          <p>{'Stage'}</p>
        </SpaceShell>
      </AppFrameChromeProvider>
    ),
    { width }
  );
}

function barParts(width: number, onBack: () => void) {
  const { container } = mountBar(width, onBack);
  const bar = within(within(container).getByRole('banner'));
  return {
    back: bar.getByRole('button', { name: 'Back to spaces' }),
    people: bar.getByRole('button', { name: 'People in this space' }),
    notifications: bar.getByRole('button', { name: 'Notifications' }),
    statusSlot: container.querySelector('[data-component="StatusIconSlot"]'),
  };
}

// regression: space-bar-back-button-gap
test.each([1440, 390])(
  'at %ipx wide the back control is the same kind of button as the bar tools',
  (width) => {
    const { back, people } = barParts(width, mock());
    expect(back.getAttribute('data-component')).toBe(
      people.getAttribute('data-component')
    );
    expect(back.getAttribute('data-variant')).toBe(
      people.getAttribute('data-variant')
    );
    expect(back.getAttribute('data-component')).not.toBe('BackIconButton');
    expect(back.querySelector('svg')).not.toBeNull();
  }
);

// regression: space-bar-back-button-gap
test.each([1440, 390])(
  'at %ipx wide the app status slot never sits between back and notifications',
  (width) => {
    const { back, notifications, statusSlot } = barParts(width, mock());
    if (statusSlot === null) throw new Error('the app status slot is missing');
    const after = Node.DOCUMENT_POSITION_FOLLOWING;
    expect(back.compareDocumentPosition(notifications) & after).toBe(after);
    expect(notifications.compareDocumentPosition(statusSlot) & after).toBe(
      after
    );
  }
);

test('pressing the back control goes back', () => {
  const onBack = mock();
  const { back } = barParts(1440, onBack);
  fireEvent.click(back);
  expect(onBack).toHaveBeenCalledTimes(1);
});
