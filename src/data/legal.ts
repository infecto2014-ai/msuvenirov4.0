import { site } from './site';
import { releaseFacts } from './legal-config.mjs';

export const operator = {
  ...site.legal,
  email: site.email,
  privacyEmail: site.email,
  domain: new URL(site.url).hostname,
  ...releaseFacts(process.env),
};
