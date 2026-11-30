// @io-wall-ok

import type { HarnessEmulator } from '@libs/harness-ts/emulators';
import type {
  ProductHarnessEmulator,
  ProductHarnessEmulatorElement,
} from '@pkgs/harness-console-shared-ts/ports';

export const NOTIFICATIONS_EMULATOR_ID = 'notifications';
export const NOTIFICATIONS_EMULATOR_TITLE = 'Notifications';

const NOTIFYING_SERVICES = [
  'twilio',
  'resend',
  'fcm',
  'ses',
  'sns',
  'customerio',
  'mailosaur',
  'slack',
  'cognito',
] as const;

type NotifyingService = (typeof NOTIFYING_SERVICES)[number];

type NotifyingEmulator = {
  readonly fetch: (request: Request) => Promise<Response>;
  readonly service: NotifyingService;
};

export function notifyingEmulators(
  emulators: readonly HarnessEmulator[]
): Record<string, NotifyingEmulator> {
  const found: Record<string, NotifyingEmulator> = {};
  for (const emulator of emulators) {
    const service = NOTIFYING_SERVICES.find((each) => each === emulator.id);
    if (service !== undefined)
      found[emulator.id] = {
        fetch: (request) => emulator.fetch(request),
        service,
      };
  }
  return found;
}

export function openNotificationsEmulator(
  emulators: () => readonly HarnessEmulator[]
): ProductHarnessEmulatorElement & { readonly element: HTMLElement } {
  const element = document.createElement('div');
  element.style.width = '100%';
  element.style.height = '100%';
  let close: (() => void) | null = null;
  let disposed = false;
  const load = async (): Promise<void> => {
    const [{ createNotificationHarness }, { mountNotifications }] =
      await Promise.all([
        import('@crvouga/mockingbird-notifications'),
        import('@crvouga/mockingbird-notifications/ui'),
      ]);
    if (disposed) return;
    const harness = createNotificationHarness({
      services: notifyingEmulators(emulators()),
    });
    const ui = mountNotifications(element, {
      harness,
      title: NOTIFICATIONS_EMULATOR_TITLE,
    });
    close = () => {
      ui.destroy();
      harness.close();
    };
  };
  void load().catch((error: unknown) => {
    element.textContent = `The notification screens could not be loaded: ${
      error instanceof Error ? error.message : String(error)
    }`;
  });
  return {
    element,
    dispose: () => {
      disposed = true;
      close?.();
    },
  };
}

export function sessionEmulators(args: {
  readonly harness: { emulators(): readonly HarnessEmulator[] };
  readonly emulatorDashboardUrl: (emulator: string) => string | null;
  readonly openNotifications?: () => ProductHarnessEmulatorElement;
}): readonly ProductHarnessEmulator[] {
  const vendors = args.harness.emulators().map((emulator) => ({
    id: emulator.id,
    title: emulator.title,
    dashboardUrl: args.emulatorDashboardUrl(emulator.id),
  }));
  if (args.openNotifications === undefined) return vendors;
  return [
    ...vendors,
    {
      id: NOTIFICATIONS_EMULATOR_ID,
      title: NOTIFICATIONS_EMULATOR_TITLE,
      dashboardUrl: null,
      open: args.openNotifications,
    },
  ];
}
