import type { IncomingMessage, ServerResponse } from 'node:http';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';

type DevReportModule = {
  readonly BUG_REPORT_PATH: string;
  createDevReportDispatcher: (
    repoRoot: string
  ) => (request: IncomingMessage, response: ServerResponse) => Promise<void>;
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
    async configureServer(server) {
      const loaded: Record<string, unknown> = await server.ssrLoadModule(
        fileURLToPath(new URL('./vite-handler.ts', import.meta.url))
      );
      if (!isDevReportModule(loaded))
        throw new Error('Bug report backend did not load');
      const backend = loaded;
      const dispatch = backend.createDevReportDispatcher(options.repoRoot);
      server.middlewares.use((request, response, next) => {
        if (
          !(
            request.url?.split('?')[0] === backend.BUG_REPORT_PATH ||
            request.url?.startsWith(`${backend.BUG_REPORT_PATH}/`)
          )
        ) {
          next();
          return;
        }
        void dispatch(request, response).catch(() => {
          if (response.writableEnded) return;
          response.statusCode = 503;
          response.end('Could not save bug report');
        });
      });
    },
  };
}
