import { formatDimensions, largest } from './core/dimensions.ts';
import { modelFolder, models, type Model } from './core/models.ts';
import { text } from './text/en.ts';
import { escapeHtml } from './ui/html.ts';
import { siteFooter, siteHeader } from './ui/site.ts';
import { connectThemeButton } from './ui/theme.ts';
import './styles/main.css';

const base = import.meta.env.BASE_URL;
const widest = Math.max(...models.map((model) => largest(model.dimensions)));

function card(model: Model, index: number): string {
  const size = formatDimensions(model.dimensions);
  const length = largest(model.dimensions);
  return `
    <li>
      <a class="card" href="${modelFolder(base, model.id)}">
        <img src="${modelFolder(base, model.id)}poster.webp" alt="${escapeHtml(model.alt)}"
          width="800" height="600" ${index > 1 ? 'loading="lazy"' : ''} />
        <span class="size-bar" style="--length: ${(length / widest) * 100}%; --meter: ${100 / length}%" aria-hidden="true"></span>
        <h3>${escapeHtml(model.title)}</h3>
        <p>${size.width} × ${size.height} × ${size.depth} ${size.unit}</p>
      </a>
    </li>`;
}

const cards = (group: Model['group']) =>
  `<ul class="cards">${models.filter((model) => model.group === group).map(card).join('')}</ul>`;

const app = document.querySelector<HTMLElement>('#app')!;
app.innerHTML = `
  ${siteHeader('models')}
  <main class="gallery" id="content" tabindex="-1">
    <h1>${text.gallery.title}</h1>
    <p class="intro">${text.gallery.intro}</p>
    <a class="own" href="${base}view/"><strong>${text.gallery.ownTitle}</strong><span>${text.gallery.ownBody}</span></a>
    <h2>${text.gallery.modelsTitle}</h2>
    <p class="scale-note">${text.gallery.scaleNote}</p>
    ${cards('models')}
    <h2>${text.gallery.calibrationTitle}</h2>
    <p class="intro">${text.gallery.calibrationIntro}</p>
    ${cards('calibration')}
  </main>
  ${siteFooter()}`;
connectThemeButton(app);
