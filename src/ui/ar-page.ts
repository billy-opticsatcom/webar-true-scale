/** The 3D view, size controls and AR button shared by gallery models and visitors' own files. */
import type { ModelViewerElement } from '@google/model-viewer';
import {
  applyTestOverride, chooseArSettings, detectPlatform, dropSilentFallback, expectedMode, explainMissingAr, type ModelSource,
} from '../core/ar-support.ts';
import { formatDimensions, formatFootprint, scaleDimensions, type Dimensions } from '../core/dimensions.ts';
import {
  factorToPercent, parsePercent, percentToFactor, ratioToFactor, SCALE_PRESETS,
} from '../core/scale.ts';
import { text } from '../text/en.ts';
import type { ArHeight } from './ar-height.ts';
import { escapeHtml } from './html.ts';
import { loadModelViewer } from './model-viewer.ts';
import { capturesHtml, createShutter, shutterHtml } from './ar-shutter.ts';
import { siteHeader } from './site.ts';
import { connectThemeButton } from './theme.ts';

const t = text.model;
const SIDES = ['width', 'height', 'depth'] as const;

export interface ArPageOptions {
  source: ModelSource;
  /** Real size in metres, or null until a file is opened. */
  dimensions: Dimensions | null;
  defaultScale: number;
  /** Ready-made iPhone file, used at 100% only. */
  iosSrc?: string | undefined;
  showDetails: boolean;
  /** Extra attributes for <model-viewer>. */
  viewerAttributes: string;
  /** HTML shown over the 3D view, at the top of the panel, before the size controls and at the end. */
  overlay?: string;
  intro: string;
  controls?: string;
  ending?: string;
  qrBody: string;
}

export interface ArPage {
  viewer: ModelViewerElement;
  /** Resolves when the 3D view can load models. Never rejects. */
  ready: Promise<void>;
  setDimensions(dimensions: Dimensions | null): void;
  /** While the model is being rebuilt, AR would still open the previous one. */
  setUpdating(updating: boolean): void;
  showNotice(message: string): void;
}

export function createArPage(app: HTMLElement, options: ArPageOptions): ArPage {
  const { source, defaultScale, iosSrc } = options;
  const platform = detectPlatform(navigator);
  const linkedPercent = parsePercent(new URLSearchParams(location.search).get('scale'));
  let factor = linkedPercent === null ? defaultScale : percentToFactor(linkedPercent);
  let { dimensions } = options;

  app.className = 'model-page';
  app.innerHTML = `
    ${siteHeader(source === 'gallery' ? 'models' : 'view', source !== 'gallery')}
    <main id="content" tabindex="-1">
      <div class="stage">
        <model-viewer ${options.viewerAttributes} loading="eager" ar camera-controls touch-action="pan-y"
          shadow-intensity="0.8" shadow-softness="0.7" interaction-prompt="none" ar-placement="floor">
          <span slot="ar-button"></span>
          <label class="ar-height interactive">
            <span>${t.heightLabel}</span><output></output>
            <input type="range" min="0" max="2" step="0.05" value="0" />
          </label>
          ${shutterHtml}
        </model-viewer>
        ${options.overlay ?? ''}
      </div>
      <section class="panel">
        ${capturesHtml}
        ${options.intro}
        <dl class="dimensions" aria-live="polite" data-needs-model>
          ${SIDES.map((side) => `<div><dt>${t[side]}</dt><dd data-side="${side}"></dd></div>`).join('')}
        </dl>
        ${options.controls ?? ''}
        <fieldset data-needs-model>
          <legend>${t.scaleTitle}</legend>
          <div class="chips">
            ${SCALE_PRESETS.map(
              (n) => `<label><input type="radio" name="scale" value="${n}" /><span>${n === 1 ? t.trueSize : `1:${n}`}</span></label>`,
            ).join('')}
          </div>
          <label class="custom">${t.customLabel}
            <input type="text" inputmode="decimal" autocomplete="off" aria-describedby="scale-help" />
          </label>
          <p id="scale-help" class="hint"></p>
          <p class="hint">${t.pinchHint}</p>
          <p class="hint" data-hint="height" hidden></p>
          <p class="hint" data-hint="capture" hidden>${text.capture.beforeAr}</p>
        </fieldset>
        <div class="qr" hidden>
          <img alt="${t.qrAlt}" width="132" height="132" />
          <div><h2>${t.qrTitle}</h2><p>${options.qrBody}</p></div>
        </div>
        ${options.ending ?? ''}
        <details ${options.showDetails ? '' : 'hidden'}>
          <summary>${text.details.title}</summary>
          <dl>
            <div><dt>${text.details.viewer}</dt><dd data-detail="viewer"></dd></div>
            <div><dt>${text.details.iphoneFile}</dt><dd data-detail="usdz"></dd></div>
            <div><dt>${text.details.status}</dt><dd data-detail="status">${text.details.statusIdle}</dd></div>
            <div><dt>${text.details.browser}</dt><dd>${escapeHtml(navigator.userAgent)}</dd></div>
          </dl>
        </details>
        <div class="ar-bar">
          <p class="notice" role="status" hidden></p>
          <button type="button" hidden>${t.viewInSpace}</button>
        </div>
      </section>
    </main>`;
  connectThemeButton(app);

  const find = <T extends Element = HTMLElement>(selector: string) => app.querySelector<T>(selector)!;
  const viewer = find<ModelViewerElement>('model-viewer');
  const notice = find('.ar-bar .notice');
  const arButton = find<HTMLButtonElement>('.ar-bar button');
  const customInput = find<HTMLInputElement>('.custom input');
  const scaleHelp = find('#scale-help');
  const heightInput = find<HTMLInputElement>('.ar-height input');
  const heightHint = find('[data-hint="height"]');

  const shutter = createShutter(app);

  let webxrSupported = false;
  let arHeight: ArHeight | null = null;
  let viewerReady = false;
  let updating = false;
  let opening = false;
  /** Why AR could not start. model-viewer does not try again until the page is reloaded. */
  let arFailure: string | null = null;
  let refusal = '';
  let updateNumber = 0;

  function showNotice(message: string): void {
    notice.textContent = message;
    notice.hidden = message === '';
  }

  /** Browsers only open AR right after a tap, so the model has to be loaded before it. */
  function showButtonState(): void {
    arButton.disabled = updating || opening || !viewer.loaded;
    arButton.textContent = opening ? t.openingAr : viewer.loaded || updating ? t.viewInSpace : t.loadingModel;
  }

  /** model-viewer checks the device asynchronously and has no event for the answer. */
  async function waitForAr(timeoutMs = 3000): Promise<boolean> {
    const deadline = performance.now() + timeoutMs;
    while (!viewer.canActivateAR && performance.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    return viewer.canActivateAR;
  }

  function showSize(): void {
    for (const element of app.querySelectorAll<HTMLElement>('[data-needs-model]')) element.hidden = !dimensions;
    if (dimensions) {
      const size = scaleDimensions(dimensions, factor);
      const shown = formatDimensions(size);
      for (const side of SIDES) find(`[data-side="${side}"]`).textContent = `${shown[side]} ${shown.unit}`;
      scaleHelp.textContent = t.footprint(formatFootprint(size));
    }
    customInput.removeAttribute('aria-invalid');
    for (const input of app.querySelectorAll<HTMLInputElement>('[name="scale"]')) {
      input.checked = Math.abs(ratioToFactor(Number(input.value)) - factor) < 1e-9;
    }
    if (document.activeElement !== customInput) customInput.value = factorToPercent(factor);
  }

  /** Keeps the address in step, so a shared link or QR code opens at the same size. */
  function updateLink(): void {
    const url = new URL(location.href);
    if (Math.abs(factor - defaultScale) < 1e-9) url.searchParams.delete('scale');
    else url.searchParams.set('scale', factorToPercent(factor));
    history.replaceState(null, '', url);
  }

  async function updateAr(): Promise<void> {
    const current = ++updateNumber;
    const settings = chooseArSettings({ source, factor, iosSrc });
    const allowed = applyTestOverride(settings.modes, location.search, platform, webxrSupported);
    const forced = allowed.length < settings.modes.length;
    const modes = dropSilentFallback(allowed, webxrSupported);

    viewer.setAttribute('ar-modes', modes.join(' '));
    viewer.setAttribute('scale', `${factor} ${factor} ${factor}`);
    if (settings.iosSrc) viewer.setAttribute('ios-src', settings.iosSrc);
    else viewer.removeAttribute('ios-src');
    if (viewerReady) void viewer.updateFraming();

    const mode = expectedMode(modes, platform, webxrSupported);
    find('[data-detail="viewer"]').textContent =
      (mode ? text.details.viewers[mode] : text.details.none) + (forced ? ` (${text.details.forced})` : '');
    find('[data-detail="usdz"]').textContent = settings.iosSrc ? text.details.readyMade : text.details.generated;

    heightHint.textContent = mode ? t.heightHint[mode] : '';
    heightHint.hidden = heightHint.textContent === '';
    find('[data-hint="capture"]').hidden = mode !== 'webxr';

    if (!viewerReady) return;
    // A computer has no AR to wait for, so offer the phone link straight away.
    if (platform === 'desktop' && mode === null) return showQrCode(current);
    // Nothing to place yet, but say early if this phone will not be able to.
    if (!dimensions && mode !== null) {
      arButton.hidden = true;
      return showNotice('');
    }
    if (arFailure !== null) return showNotice(t.arFailed(arFailure));
    const available = mode !== null && (await waitForAr());
    if (current !== updateNumber) return;
    arButton.hidden = !available;
    showNotice(available ? '' : text.problems[explainMissingAr(navigator, allowed, source)]);
    showButtonState();
  }

  async function showQrCode(current: number): Promise<void> {
    const { toDataURL } = await import('qrcode');
    const image = await toDataURL(location.href, { margin: 2, width: 264 });
    if (current !== updateNumber) return;
    find<HTMLImageElement>('.qr img').src = image;
    find('.qr').hidden = false;
  }

  function setFactor(next: number): void {
    factor = next;
    showSize();
    updateLink();
    void updateAr();
  }

  for (const input of app.querySelectorAll<HTMLInputElement>('[name="scale"]')) {
    input.addEventListener('change', () => setFactor(ratioToFactor(Number(input.value))));
  }
  customInput.addEventListener('input', () => {
    const percent = parsePercent(customInput.value);
    if (percent !== null) return setFactor(percentToFactor(percent));
    customInput.setAttribute('aria-invalid', 'true');
    scaleHelp.textContent = t.customInvalid;
  });
  customInput.addEventListener('blur', showSize);

  function showHeight(): void {
    const shown = t.heightValue(heightInput.valueAsNumber);
    find('.ar-height output').textContent = shown;
    heightInput.setAttribute('aria-valuetext', shown);
  }

  heightInput.addEventListener('input', () => {
    arHeight?.set(heightInput.valueAsNumber);
    showHeight();
  });

  viewer.addEventListener('ar-status', (event) => {
    const { status } = (event as CustomEvent<{ status: string }>).detail;
    find('[data-detail="status"]').textContent = status;
    if (status === 'session-started' || status === 'not-presenting') {
      arHeight?.reset();
      heightInput.value = '0';
      showHeight();
    }
    if (status === 'not-presenting') shutter.finish();
  });
  viewer.addEventListener('load', showButtonState);
  viewer.addEventListener('error', () => {
    if (!viewer.loaded) arButton.hidden = true; // the page shows why
  });

  arButton.addEventListener('click', async () => {
    showNotice('');
    opening = true;
    refusal = '';
    showButtonState();
    try {
      // Must start directly inside the tap: browsers refuse to open AR otherwise.
      await viewer.activateAR();
      if (!viewer.canActivateAR) {
        arFailure = refusal;
        arButton.hidden = true;
        showNotice(t.arFailed(arFailure));
      }
    } catch (error) {
      console.error(error);
      showNotice(t.arFailed(error instanceof Error ? error.message : ''));
    } finally {
      opening = false;
      showButtonState();
    }
  });

  async function supportsWebXrAr(): Promise<boolean> {
    try {
      return (await navigator.xr?.isSessionSupported('immersive-ar')) ?? false;
    } catch {
      return false;
    }
  }

  async function start(): Promise<void> {
    showSize();
    void updateAr();
    const [supported, controls] = await Promise.all([
      supportsWebXrAr(),
      loadModelViewer({
        onAvailable: shutter.setAvailable,
        onRefused(error) { refusal = error instanceof Error ? `${error.name}: ${error.message}` : String(error); },
      }),
    ]);
    webxrSupported = supported;
    if (controls) {
      arHeight = controls.height;
      shutter.connect(controls.capture);
    }
    viewerReady = true;
    await updateAr();
  }

  return {
    viewer,
    ready: start().catch((error: unknown) => {
      console.error(error);
      showNotice(t.loadFailed);
    }),
    setDimensions(next) {
      dimensions = next;
      showSize();
      void updateAr();
    },
    setUpdating(next) {
      updating = next;
      showButtonState();
      find('.dimensions').setAttribute('aria-busy', String(updating));
    },
    showNotice,
  };
}
