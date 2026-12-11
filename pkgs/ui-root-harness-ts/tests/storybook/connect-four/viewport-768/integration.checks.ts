import { test } from '../../../../storybook/browser-test';
import { defineControls } from '../controls';
import { boardContext } from '../matrix';
import { defineReview } from '../review';

test.use(boardContext(768));

defineReview(768);
defineControls(768);
