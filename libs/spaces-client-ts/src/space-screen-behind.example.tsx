import { fn } from 'storybook/test';
import { createJSXDecorator } from 'storybook-solidjs-vite';
import { SpaceHomeScreenView } from './space-home-screen-view';
import {
  StorySpaceFrame,
  storyViewerCan,
} from './space-screen-chrome-story.example';
import { GAMES } from './spaces-story.example';

export const withSpaceScreenBehind = createJSXDecorator((Story, context) => (
  <>
    <StorySpaceFrame>
      <SpaceHomeScreenView
        games={GAMES}
        can={storyViewerCan(context.parameters['spaceBehind'] === 'guest')}
        onSelectGame={fn()}
      />
    </StorySpaceFrame>
    <Story />
  </>
));
