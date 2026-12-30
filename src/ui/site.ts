/** Header and footer shared by every page. */
import { text } from '../text/en.ts';
import { themeButtonHtml } from './theme.ts';

const base = import.meta.env.BASE_URL;
const t = text.site;

const PAGES = { models: '', view: 'view/', guide: 'guide/', about: 'about/' };
export type PageName = keyof typeof PAGES;

/** The mark is a dimension line, as drawn on engineering drawings. */
const MARK = `
  <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
    <path d="M3 5v14M21 5v14M3 12h18M7 8.5 3.5 12 7 15.5M17 8.5l3.5 3.5-3.5 3.5" />
  </svg>`;

/** Call connectThemeButton once this is on the page. `current` is the open page. `exact` is false for pages below it, such as one model. */
export function siteHeader(current: PageName, exact = true): string {
  const links = Object.entries(PAGES).map(([name, path]) => {
    const mark = name === current ? `aria-current="${exact ? 'page' : 'true'}"` : '';
    return `<a href="${base}${path}" ${mark}>${t.nav[name as PageName]}</a>`;
  });
  return `
    <a class="skip" href="#content">${t.skip}</a>
    <header class="site">
      <a class="brand" href="${base}" aria-label="${t.home}">${MARK}<span>${text.siteName}</span></a>
      <nav aria-label="${t.navLabel}">${links.join('')}</nav>
      ${themeButtonHtml}
    </header>`;
}

export const siteFooter = (): string => `
  <footer class="footer">
    <p>${t.footer}</p>
    <nav aria-label="${t.contact}">
      <a href="${base}about/#contact">${t.contact}</a>
      <a href="${t.sourceUrl}">${t.source}</a>
    </nav>
  </footer>`;
