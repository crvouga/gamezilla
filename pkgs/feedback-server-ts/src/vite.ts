import type { IncomingMessage, ServerResponse } from 'node:http';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';

const BUG_REPORT_PATH = '/api/bug-reports';

type DevDispatcher = (
  request: IncomingMessage,
  response: ServerResponse
) => Promise<void>;

type DevReportModule = {
  readonly BUG_REPORT_PATH: string;
  createDevReportDispatcher: (repoRoot: string) => DevDispatcher;
};

function isDevReportModule(
  loaded: Record<string, unknown>
): loaded is DevReportModule {
  return (
    typeof loaded['BUG_REPORT_PATH'] === 'string' &&
    typeof loaded['createDevReportDispatcher'] === 'function'
  );
}

export function feedbackDevPlugin(options: {
  readonly repoRoot: string;
}): Plugin {
  return {
    name: 'bug-reports',
    apply: 'serve',
    configureServer(server) {
      let dispatcherPromise: Promise<DevDispatcher> | undefined;
      const loadDispatcher = (): Promise<DevDispatcher> => {
        dispatcherPromise ??= (async () => {
          const loaded: Record<string, unknown> = await server.ssrLoadModule(
            fileURLToPath(new URL('./vite-handler.ts', import.meta.url))
          );
          if (!isDevReportModule(loaded))
            throw new Error('Bug report backend did not load');
          return loaded.createDevReportDispatcher(options.repoRoot);
        })().catch((error: unknown) => {
          dispatcherPromise = undefined;
          throw error;
        });
        return dispatcherPromise;
      };
      server.middlewares.use((request, response, next) => {
        const pathname = request.url?.split('?')[0] ?? '';
        if (
          !(
            pathname === BUG_REPORT_PATH ||
            pathname.startsWith(`${BUG_REPORT_PATH}/`)
          )
        ) {
          next();
          return;
        }
        void loadDispatcher()
          .then((dispatch) => dispatch(request, response))
          .catch(() => {
            if (response.writableEnded) return;
            response.statusCode = 503;
            response.end('Could not save bug report');
          });
      });
    },
  };
}
