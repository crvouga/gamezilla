import type { AssistantAction } from '@pkgs/assistant-shared-ts/action';
import type { AssistantRenderer } from '@pkgs/assistant-shared-ts/renderer';

export function createNoopRenderer(): AssistantRenderer {
  return {
    render(action: AssistantAction): void {
      void action;
    },
  };
}
