import { openFile, type OpenedFile } from './convert/open-file.ts';
import { buildGlb } from './convert/glb.ts';
import { sizeWarning, type Dimensions } from './core/dimensions.ts';
import { FileError, formatBytes, isHeavy } from './core/file-check.ts';
import { turn90, UPRIGHT, Z_UP, type Axis } from './core/orientation.ts';
import { METERS_PER_UNIT, toMeters, type Unit } from './core/units.ts';
import { text } from './text/en.ts';
import { createArPage } from './ui/ar-page.ts';
import './styles/main.css';

const t = text.own;

/**
 * A real file input lies invisibly over the button, so a tap lands on it directly.
 * On an iPhone, a script clicking a hidden input did not open the file chooser.
 * No `accept` filter: phones do not know .glb and .stl, and would grey the files out.
 */
const fileButton = (label: string, style = '') => `
  <label class="button file-button ${style}">
    <span>${label}</span><input type="file" data-idle-label="${label}" />
  </label>`;
const app = document.querySelector<HTMLElement>('#app')!;

const { viewer, ready, setDimensions, setUpdating } = createArPage(app, {
  source: 'local-file',
  dimensions: null,
  defaultScale: 1,
  showDetails: new URLSearchParams(location.search).has('ar'),
  viewerAttributes: 'camera-orbit="35deg 68deg auto"',
  overlay: `
    <div class="drop">
      <strong>${t.drop}</strong>
      ${fileButton(t.choose, 'primary')}
      <p>${t.formats}</p>
    </div>`,
  intro: `
    <h1>${t.title}</h1>
    <p class="intro" data-empty>${t.intro}</p>
    <p class="notice" data-file-error role="alert" hidden></p>
    <div class="file" data-needs-model>
      <strong data-file-name tabindex="-1"></strong>
      <span class="hint" data-file-summary></span>
      ${fileButton(t.chooseAnother)}
    </div>
    <p class="notice" data-heavy hidden>${t.heavy}</p>
    <p class="hint">${t.privacy}</p>
    <p class="hint" data-empty><a href="${import.meta.env.BASE_URL}samples/cube-100mm.stl" download>${t.sample}</a></p>
    <p class="hint"><a href="${import.meta.env.BASE_URL}guide/">${t.guide}</a></p>`,
  controls: `
    <p class="notice" data-size-warning role="status" hidden></p>
    <fieldset data-needs-model>
      <legend>${t.unitTitle}</legend>
      <div class="chips">
        ${Object.keys(METERS_PER_UNIT).map(
          (unit) => `<label><input type="radio" name="unit" value="${unit}" ${unit === 'mm' ? 'checked' : ''} /><span>${t.units[unit as Unit]}</span></label>`,
        ).join('')}
      </div>
      <p class="hint">${t.unitHint}</p>
      <p class="hint">${t.greyHint}</p>
    </fieldset>
    <p class="hint" data-glb-hint hidden>${t.glbHint}</p>
    <fieldset data-needs-model>
      <legend>${t.turnTitle}</legend>
      <div class="chips">
        ${Object.entries(t.turns).map(([axis, label]) => `<button type="button" data-turn="${axis}">${label}</button>`).join('')}
      </div>
      <p class="hint">${t.turnHint}</p>
    </fieldset>`,
  qrBody: t.qrBody,
});

const find = <T extends Element = HTMLElement>(selector: string) => app.querySelector<T>(selector)!;
const pickers = app.querySelectorAll<HTMLInputElement>('input[type="file"]');
const fileError = find('[data-file-error]');
const unitFieldset = find('[name="unit"]').closest('fieldset')!;

let file: OpenedFile | null = null;
let rotation = UPRIGHT;
let modelUrl = '';
/** Counts opened files, so a slow one cannot replace a newer choice. */
let openNumber = 0;
let rebuilding: Promise<void> | null = null;
let rebuildAgain = false;

const chosenUnit = (): Unit =>
  file?.format === 'glb' ? 'm' : (find<HTMLInputElement>('[name="unit"]:checked').value as Unit);

function showError(message: string): void {
  fileError.textContent = message;
  fileError.hidden = message === '';
}

function setBusy(name: string | null): void {
  for (const picker of pickers) {
    picker.disabled = name !== null;
    picker.previousElementSibling!.textContent = name !== null ? t.opening(name) : picker.dataset.idleLabel!;
  }
}

/** Loads a model and gives its size in metres, measured from the shape on screen. */
function loadIntoViewer(url: string): Promise<Dimensions> {
  return new Promise((resolve, reject) => {
    const done = new AbortController();
    viewer.addEventListener('load', () => {
      done.abort();
      // The AR size is applied on top of the real size, so leave it out here.
      const scale = Number(viewer.getAttribute('scale')!.split(' ')[0]);
      const { x, y, z } = viewer.getDimensions();
      resolve({ width: x / scale, height: y / scale, depth: z / scale });
    }, { signal: done.signal });
    viewer.addEventListener('error', (event) => {
      done.abort();
      reject(new FileError('broken', { cause: event }));
    }, { signal: done.signal });
    viewer.setAttribute('src', url);
  });
}

async function rebuild(): Promise<void> {
  do {
    rebuildAgain = false;
    const previous = modelUrl;
    modelUrl = URL.createObjectURL(buildGlb(file!.source, toMeters(1, chosenUnit()), rotation));
    let dimensions: Dimensions;
    try {
      dimensions = await loadIntoViewer(modelUrl);
    } finally {
      URL.revokeObjectURL(previous);
    }
    if (!Object.values(dimensions).every(Number.isFinite)) throw new FileError('broken');
    showModel(dimensions);
  } while (rebuildAgain);
}

/** Applies the chosen unit and rotation. Quick taps are combined instead of queueing up. */
function update(): Promise<void> {
  rebuildAgain = true;
  setUpdating(true);
  rebuilding ??= rebuild().finally(() => {
    rebuilding = null;
    setUpdating(false);
  });
  return rebuilding;
}

function showModel(dimensions: Dimensions | null): void {
  setDimensions(dimensions);
  find('.drop').hidden = dimensions !== null;
  viewer.inert = dimensions === null; // an empty 3D view is no use to keyboard users
  for (const element of app.querySelectorAll<HTMLElement>('[data-empty]')) element.hidden = dimensions !== null;
  const isGlb = file?.format === 'glb';
  unitFieldset.hidden = dimensions === null || isGlb;
  find('[data-glb-hint]').hidden = dimensions === null || !isGlb;

  const warning = dimensions && sizeWarning(dimensions);
  find('[data-size-warning]').hidden = !warning;
  find('[data-size-warning]').textContent = warning ? t.sizeWarning[warning] : '';
  find('[data-heavy]').hidden = !file || !isHeavy(file.size, file.source.triangles);
  if (!file) return;
  find('[data-file-name]').textContent = file.name;
  find('[data-file-summary]').textContent =
    t.summary(formatBytes(file.size), file.source.triangles.toLocaleString(document.documentElement.lang));
  viewer.setAttribute('alt', t.alt(file.name));
}

function clear(): void {
  file = null;
  viewer.removeAttribute('src');
  URL.revokeObjectURL(modelUrl);
  modelUrl = '';
  showModel(null);
}

function report(error: unknown): void {
  console.error(error);
  showError(t.problems[error instanceof FileError ? error.problem : 'broken']);
}

async function open(chosen: File): Promise<void> {
  const current = ++openNumber;
  showError('');
  setBusy(chosen.name);
  try {
    const opened = await openFile(chosen);
    await ready;
    await rebuilding?.catch(() => {});
    if (current !== openNumber) return;
    file = opened;
    rotation = opened.format === 'stl' ? Z_UP : UPRIGHT;
    await update().catch((error: unknown) => {
      clear();
      throw error;
    });
    // The button that was used is gone or disabled, so keep keyboard users in place.
    if (document.activeElement === document.body) find('[data-file-name]').focus({ preventScroll: true });
  } catch (error) {
    // A file that cannot be read leaves the model already on screen in place.
    if (current === openNumber) report(error);
  } finally {
    if (current === openNumber) setBusy(null);
  }
}

function change(): void {
  update().catch((error: unknown) => {
    clear();
    report(error);
  });
}

for (const picker of pickers) {
  picker.addEventListener('change', async () => {
    const chosen = picker.files?.[0];
    if (chosen) await open(chosen);
    picker.value = ''; // so choosing the same file again also works
  });
}

for (const input of app.querySelectorAll('[name="unit"]')) input.addEventListener('change', change);
for (const button of app.querySelectorAll<HTMLElement>('[data-turn]')) {
  button.addEventListener('click', () => {
    const axis = button.dataset.turn as Axis;
    rotation = turn90(rotation, axis, axis === 'z' ? -1 : 1);
    change();
  });
}

// The whole page accepts a file, so a near miss does not make the browser leave the page.
let dragDepth = 0;
const setDragging = (depth: number) => {
  dragDepth = depth;
  app.classList.toggle('dragging', depth > 0);
};
addEventListener('dragenter', () => setDragging(dragDepth + 1));
addEventListener('dragleave', () => setDragging(Math.max(0, dragDepth - 1)));
addEventListener('dragover', (event) => event.preventDefault());
addEventListener('drop', (event) => {
  event.preventDefault();
  setDragging(0);
  const dropped = event.dataTransfer?.files[0];
  if (dropped) void open(dropped);
});

viewer.inert = true;
void ready.then(async () => {
  const { ModelViewerElement } = await import('@google/model-viewer');
  // Each unit or rotation change is a new model; keeping old copies would fill a phone's memory.
  ModelViewerElement.modelCacheSize = 0;
});
