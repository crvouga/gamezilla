import {
  SPACE_STORY_VIEWPOINT_GLOBAL,
  spaceStoryViewpoint,
  spaceStoryViewpointId,
} from '@pkgs/space-ui-client-ts/fixtures/space-story-viewpoint';
import { fn } from 'storybook/test';
import { createJSXDecorator } from 'storybook-solidjs-vite';
import { SpaceHomeScreenView } from './space-home-screen-view';
import { StorySpaceViewpoint } from './space-screen-chrome-story.example';
import { GAMES } from './spaces-story.example';

export const withSpaceScreenBehind = createJSXDecorator((Story, context) => {
  const viewpoint = spaceStoryViewpoint(
    spaceStoryViewpointId(
      context.parameters['spaceBehind'] ??
        context.globals[SPACE_STORY_VIEWPOINT_GLOBAL]
    )
  );
  return (
    <>
      <StorySpaceViewpoint viewpoint={viewpoint}>
        <SpaceHomeScreenView
          games={GAMES}
          can={viewpoint.can}
          onSelectGame={fn()}
        />
      </StorySpaceViewpoint>
      <Story />
    </>
  );
});
