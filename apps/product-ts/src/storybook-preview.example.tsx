import { registerUiAgentTools } from '@pkgs/ui-root-client-ts/render-application';
import { StoryProductShell } from './storybook-shell.example';

export const parameters = { productShell: StoryProductShell };

export const beforeAll = registerUiAgentTools;
