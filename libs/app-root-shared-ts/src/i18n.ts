import { messages } from './en-messages';
import { compileInlineMessage, i18n } from './i18n-boot';

i18n.loadAndActivate({ locale: 'en', messages });

export { compileInlineMessage, i18n };
