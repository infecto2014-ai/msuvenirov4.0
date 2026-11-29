import { infoNav, mainNav, serviceNav, type NavLink } from '@/data/site';
import { stubSlugs } from './stubs';

const unavailable = new Set(stubSlugs().map(slug => `/${slug}`));
export const isAvailableHref = (href: string) => !unavailable.has(href);
const available = (link: NavLink) => isAvailableHref(link.href);

export const catalogNav = serviceNav.map(group => ({
  ...group,
  links: group.links.filter(available),
}));

export const pageNav = mainNav
  .map(link => link.href === '/portfolio' ? { ...link, href: '/#portfolio' } : link)
  .filter(available);

export const footerNav = infoNav
  .map(link => link.href === '/faq' ? { ...link, href: '/#faq' } : link)
  .filter(available);
