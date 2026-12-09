import { setupI18n } from '@lingui/core';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import type { Clock, Timers } from '@pkgs/clock-shared-ts/types';
import { I18nProvider } from '@pkgs/lingui-solid-client-ts/runtime';
import {
  OVERLAY_PORTAL_Z_INDEX,
  OverlayPortalProvider,
} from '@pkgs/ui-root-client-ts/overlay-portal';
import { ResponsiveSurface } from '@pkgs/ui-root-client-ts/responsive-surface';
import { SurfaceStackProvider } from '@pkgs/ui-root-client-ts/surface-stack';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { ToastProvider, useToast } from '@pkgs/ui-root-client-ts/toaster';
import { render } from '@solidjs/web';
import { createEffect, createMemo, omit, Show } from 'solid-js';
import {
  BugReportFormView,
  type BugReportFormViewProps,
} from './bug-report-form';
import type { ContextMenuControl } from './context-menu';
import { BugReportContextMenu } from './context-menu-view';
import type { BugReportController } from './controller';
import { doneNotice, noticeText } from './copy';
import { useBugReportState } from './use-bug-reports';

export type BugReportSurfaceViewProps = BugReportFormViewProps & {
  /** Whether the bug report is open. */
  visible: boolean;
};

/**
 * The bug report as a person meets it: a sheet on a phone and a dialog on a
 * wider screen, titled and closable, holding `BugReportFormView`.
 */
export function BugReportSurfaceView(props: BugReportSurfaceViewProps) {
  const form = omit(props, 'visible');
  return (
    <ResponsiveSurface
      visible={props.visible}
      onClose={form.onClose}
      title="Report a bug"
      size="medium"
      stackId="bug-report"
      dataSet={{ testid: 'bug-report' }}
      closeDataSet={{ testid: 'bug-report-close' }}
    >
      <BugReportFormView {...form} />
    </ResponsiveSurface>
  );
}

function BugReportSurface(props: { controller: BugReportController }) {
  const state = useBugReportState(() => props.controller);
  const open = createMemo(() => state().open);
  const description = createMemo(() => state().description);
  const screenshots = createMemo(() => state().screenshots);
  const attachments = createMemo(() => state().attachments);
  const adding = createMemo(() => state().adding);
  const compressing = createMemo(() => state().compressing);
  const phase = createMemo(() => state().phase);
  const notice = createMemo(() => state().notice);
  const waiting = createMemo(() => state().waiting);
  const toast = useToast();
  // A finished send closes the bug report and says so in a toast.
  createEffect(
    () => (phase() === 'done' ? doneNotice(notice()) : null),
    (done) => {
      if (done === null) return;
      const options = { dataSet: { testid: 'bug-report-notice' } };
      if (done === 'sent') toast.success(noticeText(done), options);
      else toast.info(noticeText(done), options);
      props.controller.close();
    }
  );
  return (
    <BugReportSurfaceView
      visible={open()}
      description={description()}
      screenshots={screenshots()}
      attachments={attachments()}
      adding={adding()}
      compressing={compressing()}
      phase={phase()}
      notice={notice()}
      waiting={waiting()}
      onDescribe={props.controller.describe}
      onAddFiles={(files) => void props.controller.addFiles(files)}
      onRemoveScreenshot={props.controller.removeScreenshot}
      onRemoveAttachment={props.controller.removeAttachment}
      onSend={() => void props.controller.send()}
      onDiscard={() => void props.controller.discard()}
      onClose={props.controller.close}
    />
  );
}

export function renderBugReportSurface(
  host: HTMLElement,
  controller: BugReportController,
  ports: {
    readonly clock: Clock;
    readonly timers: Timers;
    readonly contextMenu?: ContextMenuControl | undefined;
  }
): () => void {
  const i18n = setupI18n({ locale: 'en', messages: { en: {} } });
  host.setAttribute('data-feedback-root', '');
  host.className = 'box fixed inset-0 pointer-events-none';
  host.style.setProperty('z-index', String(OVERLAY_PORTAL_Z_INDEX));
  return render(
    () => (
      <I18nProvider i18n={i18n}>
        <ClockProvider clock={ports.clock} timers={ports.timers}>
          <ThemeProvider transparent manageDocumentTheme={false}>
            <OverlayPortalProvider>
              <SurfaceStackProvider>
                <ToastProvider>
                  <BugReportSurface controller={controller} />
                  <Show when={ports.contextMenu}>
                    {(control) => <BugReportContextMenu control={control()} />}
                  </Show>
                </ToastProvider>
              </SurfaceStackProvider>
            </OverlayPortalProvider>
          </ThemeProvider>
        </ClockProvider>
      </I18nProvider>
    ),
    host
  );
}
