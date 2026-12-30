/** Light or dark: follows the device until the visitor picks the other one with the button. */
import { text } from '../text/en.ts';

type Theme = 'light' | 'dark';

const KEY = 'theme';
const DEVICE_DARK = '(prefers-color-scheme: dark)';

/** Goes in the head of every page, so the right colours are there before anything is drawn. */
export const themeScript = `{
  let theme;
  try { theme = localStorage.getItem('${KEY}'); } catch {}
  if (theme !== 'light' && theme !== 'dark') theme = matchMedia('${DEVICE_DARK}').matches ? 'dark' : 'light';
  document.documentElement.dataset.theme = theme;
}`;

/** What to remember: nothing when the choice matches the device, so the site follows it again. */
export const choiceToSave = (chosen: Theme, device: Theme): Theme | null => (chosen === device ? null : chosen);

export const themeButtonHtml = `
  <button class="theme" type="button">
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
      <path class="moon" d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z" />
      <path class="sun" d="M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8" />
    </svg>
  </button>`;

/** Browsers can block storage. The button then still works, for the open page only. */
function readChoice(): Theme | null {
  try {
    const saved = localStorage.getItem(KEY);
    return saved === 'light' || saved === 'dark' ? saved : null;
  } catch {
    return null;
  }
}

function saveChoice(choice: Theme | null): void {
  try {
    if (choice) localStorage.setItem(KEY, choice);
    else localStorage.removeItem(KEY);
  } catch { /* see above */ }
}

export function connectThemeButton(app: HTMLElement): void {
  const button = app.querySelector<HTMLButtonElement>('.theme')!;
  const root = document.documentElement;
  const media = matchMedia(DEVICE_DARK);
  const device = (): Theme => (media.matches ? 'dark' : 'light');
  const opposite = (): Theme => (root.dataset.theme === 'dark' ? 'light' : 'dark');

  function show(theme: Theme): void {
    root.dataset.theme = theme;
    button.title = text.site.switchTheme[opposite()];
    button.setAttribute('aria-label', button.title);
  }
  const refresh = () => show(readChoice() ?? device());

  button.addEventListener('click', () => {
    const chosen = opposite();
    saveChoice(choiceToSave(chosen, device()));
    show(chosen);
  });
  media.addEventListener('change', refresh);
  // The choice may have changed in another tab, or on the page the visitor came back from.
  addEventListener('storage', refresh);
  addEventListener('pageshow', (event) => { if (event.persisted) refresh(); });
  refresh();
}
