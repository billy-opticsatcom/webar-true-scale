import type { ModelViewerElement } from '@google/model-viewer';
import {
  applyTestOverride, chooseArSettings, detectPlatform, expectedMode, explainMissingAr,
} from './core/ar-support.ts';
import { formatDimensions } from './core/dimensions.ts';
import { text } from './text/en.ts';
import './styles/main.css';

const modelFolder = `${import.meta.env.BASE_URL}models/cube-1m/`;
/** Testing aid: `?usdz=generated` makes the iPhone file in the page, to compare the size lock. */
const generateUsdz = new URLSearchParams(location.search).get('usdz') === 'generated';
const settings = chooseArSettings({
  source: 'gallery',
  factor: 1,
  iosSrc: generateUsdz ? undefined : `${modelFolder}model.usdz`,
});
const modes = applyTestOverride(settings.modes, location.search);
const forced = modes.length < settings.modes.length;
const platform = detectPlatform(navigator);

document.title = text.pageTitle;
const app = document.querySelector<HTMLElement>('#app')!;
app.innerHTML = `
  <model-viewer
    src="${modelFolder}model.glb"
    ${settings.iosSrc ? `ios-src="${settings.iosSrc}"` : ''}
    alt="${text.modelAlt}"
    ar ar-modes="${modes.join(' ')}" ar-scale="fixed" ar-placement="floor"
    camera-controls touch-action="pan-y" camera-orbit="35deg 68deg auto"
    shadow-intensity="0.8" shadow-softness="0.7" interaction-prompt="none">
    <span slot="ar-button"></span>
  </model-viewer>
  <section class="panel">
    <h1>${text.title}</h1>
    <p class="intro">${text.intro}</p>
    <dl class="dimensions">
      ${(['width', 'height', 'depth'] as const)
        .map((side) => `<div><dt>${text[side]}</dt><dd data-side="${side}">–</dd></div>`)
        .join('')}
    </dl>
    <p class="notice" role="status" hidden></p>
    <div class="ar-bar" hidden><button type="button">${text.viewInSpace}</button></div>
    <div class="qr" hidden>
      <img alt="${text.qrAlt}" width="132" height="132" />
      <div><h2>${text.qrTitle}</h2><p>${text.qrBody}</p></div>
    </div>
    <details>
      <summary>${text.detailsTitle}</summary>
      <dl>
        <div><dt>${text.detailsViewer}</dt><dd data-detail="viewer"></dd></div>
        <div><dt>${text.detailsUsdz}</dt><dd>${settings.iosSrc ? text.usdzFile : text.usdzGenerated}</dd></div>
        <div><dt>${text.detailsStatus}</dt><dd data-detail="status">${text.statusIdle}</dd></div>
        <div><dt>${text.detailsBrowser}</dt><dd data-detail="browser"></dd></div>
      </dl>
    </details>
  </section>`;

const find = <T extends Element>(selector: string) => app.querySelector<T>(selector)!;
const viewer = find<ModelViewerElement>('model-viewer');
const notice = find<HTMLElement>('.notice');
const arBar = find<HTMLElement>('.ar-bar');
const arButton = find<HTMLButtonElement>('.ar-bar button');

function showNotice(message: string): void {
  notice.textContent = message;
  notice.hidden = message === '';
}

viewer.addEventListener('load', () => {
  const { x, y, z } = viewer.getDimensions();
  const shown = formatDimensions({ width: x, height: y, depth: z });
  for (const side of ['width', 'height', 'depth'] as const) {
    find(`[data-side="${side}"]`).textContent = `${shown[side]} ${shown.unit}`;
  }
});
viewer.addEventListener('error', () => showNotice(text.loadFailed));

viewer.addEventListener('ar-status', (event) => {
  const { status } = (event as CustomEvent<{ status: string }>).detail;
  find('[data-detail="status"]').textContent = status;
  if (status === 'failed') showNotice(text.arFailed);
});

arButton.addEventListener('click', async () => {
  showNotice('');
  arButton.disabled = true;
  arButton.textContent = text.openingAr;
  try {
    // Must start directly inside the tap: browsers refuse to open AR otherwise.
    await viewer.activateAR();
  } catch (error) {
    console.error(error);
    showNotice(text.arFailed);
  } finally {
    arButton.disabled = false;
    arButton.textContent = text.viewInSpace;
  }
});

async function supportsWebXrAr(): Promise<boolean> {
  try {
    return (await navigator.xr?.isSessionSupported('immersive-ar')) ?? false;
  } catch {
    return false;
  }
}

/** model-viewer checks the device asynchronously and has no event for the answer. */
async function waitForAr(timeoutMs = 3000): Promise<boolean> {
  const deadline = performance.now() + timeoutMs;
  while (!viewer.canActivateAR && performance.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return viewer.canActivateAR;
}

async function showQrCode(): Promise<void> {
  const { toDataURL } = await import('qrcode');
  find<HTMLImageElement>('.qr img').src = await toDataURL(location.href, { margin: 2, width: 264 });
  find<HTMLElement>('.qr').hidden = false;
}

async function start(): Promise<void> {
  const [webxr] = await Promise.all([supportsWebXrAr(), import('@google/model-viewer')]);
  const mode = expectedMode(modes, platform, webxr);
  find('[data-detail="viewer"]').textContent =
    (mode ? text.viewers[mode] : text.detailsNone) + (forced ? ` (${text.detailsForced})` : '');
  find('[data-detail="browser"]').textContent = navigator.userAgent;

  // A computer has no AR to wait for, so offer the phone link straight away.
  if (platform === 'desktop' && mode === null) return showQrCode();
  if (await waitForAr()) arBar.hidden = false;
  else showNotice(text.problems[explainMissingAr(navigator)]);
}

start().catch((error: unknown) => {
  console.error(error);
  showNotice(text.loadFailed);
});
