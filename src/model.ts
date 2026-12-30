import { modelFolder, models } from './core/models.ts';
import { text } from './text/en.ts';
import { createArPage } from './ui/ar-page.ts';
import { escapeHtml } from './ui/html.ts';
import './styles/main.css';

const t = text.model;
const model = models.find(({ id }) => id === document.body.dataset.model)!;
const folder = modelFolder(import.meta.env.BASE_URL, model.id);
const query = new URLSearchParams(location.search);

const { viewer, showNotice } = createArPage(document.querySelector<HTMLElement>('#app')!, {
  source: 'gallery',
  dimensions: model.dimensions,
  defaultScale: model.defaultScale,
  // `?usdz=generated` makes the iPhone file in the page, to compare the size lock.
  iosSrc: model.usdz && query.get('usdz') !== 'generated' ? `${folder}model.usdz` : undefined,
  showDetails: model.group === 'calibration' || query.has('ar') || query.has('usdz'),
  viewerAttributes: `src="${folder}model.glb" poster="${folder}poster.webp" alt="${escapeHtml(model.alt)}"
    camera-orbit="${model.cameraOrbit ?? '35deg 68deg auto'}"`,
  intro: `<h1>${escapeHtml(model.title)}</h1><p class="intro">${escapeHtml(model.description)}</p>`,
  ending: `<p class="hint">${escapeHtml(t.madeWith(model.tool))}</p>`,
  qrBody: t.qrBody,
});

viewer.addEventListener('error', () => showNotice(t.loadFailed));

if (import.meta.env.DEV && query.has('capture')) {
  void import('./ui/capture.ts').then(({ capture }) => capture(viewer, model.id));
}
